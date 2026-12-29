import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_DIR = 'D:\\library\\Desktop\\help\\projects\\EvalMate\\dist-archive';
const PULL_URL = (
  process.argv.find((a) => a.startsWith('--pull-url='))?.slice(11) || ''
).replace(/\/+$/, '');
const LOCAL_DIR =
  process.argv.find((a) => a.startsWith('--dir='))?.slice(6) || DEFAULT_DIR;
const TOP_PAGES = Math.max(
  0,
  parseInt(process.argv.find((a) => a.startsWith('--top-pages='))?.slice(12) ?? '1', 10) || 0
);
const MAX_ROUNDS = Math.max(
  0,
  parseInt(process.argv.find((a) => a.startsWith('--max-rounds='))?.slice(13) ?? '0', 10) || 0
);

let LICHESS_TOKEN = (
  process.argv.find((a) => a.startsWith('--token='))?.slice(8) ||
  process.env.LICHESS_TOKEN ||
  process.env.LICHESS_API_TOKEN ||
  ''
).trim();

async function resolveLichessToken() {
  if (LICHESS_TOKEN) return LICHESS_TOKEN;
  for (const rel of ['.env', 'server/.env']) {
    try {
      const raw = await fs.readFile(path.join(process.cwd(), rel), 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const match = line.trim().match(/^(?:LICHESS_TOKEN|LICHESS_API_TOKEN)\s*=\s*(.+)$/);
        if (match) {
          const val = match[1].trim().replace(/^["']|["']$/g, '');
          if (val) return val;
        }
      }
    } catch {
    }
  }
  return '';
}

const USER_AGENT = 'EvalMate-ArchiveSync/1.0 (https://evalmate.app)';
const MIN_GAP_MS = 1400;
const CHECKPOINT_EVERY = 25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let lastLichessReqAt = 0;
async function lichessFetch(url, accept = 'application/json') {
  const headers = { Accept: accept, 'User-Agent': USER_AGENT };
  if (LICHESS_TOKEN) {
    headers.Authorization = `Bearer ${LICHESS_TOKEN}`;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const gap = Date.now() - lastLichessReqAt;
    if (gap < MIN_GAP_MS) {
      await sleep(MIN_GAP_MS - gap);
    }

    lastLichessReqAt = Date.now();
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(20_000),
      });

      if (res.status === 429) {
        const parsed = parseInt(res.headers.get('Retry-After') ?? '65', 10);
        const waitSec = Math.min(180, Math.max(65, Number.isNaN(parsed) ? 65 : parsed));
        console.warn(`[429] Rate limited on ${url} — waiting ${waitSec}s (attempt ${attempt + 1}/5)...`);
        await sleep(waitSec * 1000);
        continue;
      }

      if (res.status >= 500 && attempt < 4) {
        await sleep(5000 * (attempt + 1));
        continue;
      }

      return res;
    } catch (err) {
      if (attempt >= 4) throw err;
      await sleep(4000 * (attempt + 1));
    }
  }

  throw new Error(`Rate limited on ${url}`);
}

async function readTextLocalOrPull(relPath) {
  const full = path.join(LOCAL_DIR, relPath);
  try {
    return await fs.readFile(full, 'utf8');
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  if (!PULL_URL) return null;

  const res = await fetch(`${PULL_URL}/${relPath}`, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to pull ${relPath} (${res.status})`);
  return await res.text();
}

async function readBundledFallbackTsv(playerId) {
  const bundledPath = path.join(process.cwd(), 'public', 'archive', 'players', `${playerId}.tsv`);
  try {
    return await fs.readFile(bundledPath, 'utf8');
  } catch {
    return null;
  }
}

async function writeLocalText(relPath, content) {
  const full = path.join(LOCAL_DIR, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
}

async function writeLocalBuffer(relPath, buffer) {
  const full = path.join(LOCAL_DIR, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
}

async function fileExistsLocal(relPath) {
  try {
    await fs.access(path.join(LOCAL_DIR, relPath));
    return true;
  } catch {
    return false;
  }
}

function inferImageExtension(contentType, imageUrl) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  const match = String(imageUrl || '').match(/\.(webp|png|jpe?g)(?:[?#]|$)/i);
  if (match) {
    const ext = match[1].toLowerCase();
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'webp';
}

async function downloadCoverImage(imageUrl, tourId) {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType && !contentType.toLowerCase().startsWith('image/')) return null;
    const ext = inferImageExtension(contentType, imageUrl);
    const relPath = `tournaments/covers/${tourId}.${ext}`;
    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength < 256) return null;
    await writeLocalBuffer(relPath, Buffer.from(arrBuf));
    return relPath;
  } catch {
    return null;
  }
}

async function pullAllMissingAssets(players, tournaments, alreadyLoadedIds) {
  if (!PULL_URL) return;
  const tasks = [];

  for (const p of players) {
    if (!p.bundled && !alreadyLoadedIds.has(p.id)) {
      tasks.push({ relPath: `players/${p.id}.tsv`, binary: false, optional: false });
    }
  }

  for (const t of tournaments) {
    if (t.cover && !t.cover.startsWith('http')) {
      tasks.push({ relPath: t.cover.replace(/^\/+/, ''), binary: true, optional: true });
    }
  }

  const CONCURRENCY = 12;

  async function worker() {
    while (tasks.length > 0) {
      const task = tasks.shift();
      if (await fileExistsLocal(task.relPath)) continue;

      const res = await fetch(`${PULL_URL}/${task.relPath}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404 && task.optional) continue;
      if (!res.ok) {
        throw new Error(`Failed to download ${task.relPath} (${res.status})`);
      }

      if (task.binary) {
        const arrBuf = await res.arrayBuffer();
        await writeLocalBuffer(task.relPath, Buffer.from(arrBuf));
      } else {
        const text = await res.text();
        await writeLocalText(task.relPath, text);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
}

function splitPgnGames(rawPgn) {
  const lines = rawPgn.replace(/^\uFEFF/, '').split(/\r?\n/);
  const games = [];
  let curHeaders = {};
  let curMoves = [];
  let seenMoves = false;

  const flush = () => {
    const movetext = curMoves.join(' ').trim();
    if (Object.keys(curHeaders).length > 0 && movetext) {
      games.push({ headers: curHeaders, movetext });
    }
    curHeaders = {};
    curMoves = [];
    seenMoves = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const hMatch = line.match(/^\[([A-Za-z0-9_]+)\s+"((?:[^\\"]|\\.)*)"\]$/);
    if (hMatch) {
      if (seenMoves) flush();
      curHeaders[hMatch[1]] = hMatch[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else {
      seenMoves = true;
      curMoves.push(line);
    }
  }
  flush();
  return games;
}

function cleanMovetext(rawMovetext) {
  let out = '';
  let inBrace = false;
  let parenDepth = 0;

  for (let i = 0; i < rawMovetext.length; i++) {
    const ch = rawMovetext[i];
    if (inBrace) {
      if (ch === '}') inBrace = false;
      continue;
    }
    if (ch === '{') {
      inBrace = true;
      continue;
    }
    if (ch === '(') {
      parenDepth += 1;
      continue;
    }
    if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1;
      continue;
    }
    if (parenDepth === 0) out += ch;
  }

  out = out
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.\.\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = [];
  let plyCount = 0;
  for (const rawTok of out.split(' ')) {
    if (!rawTok) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*|½-½)$/.test(rawTok)) continue;
    if (/^\d+\.+$/.test(rawTok)) {
      tokens.push(rawTok);
      continue;
    }
    const stripped = rawTok.replace(/^\d+\.+/, '');
    if (stripped) {
      if (stripped !== rawTok) {
        const num = rawTok.match(/^(\d+\.+)/)?.[1];
        if (num) tokens.push(num);
      }
      tokens.push(stripped);
      plyCount += 1;
    }
  }

  return { moves: tokens.join(' '), plyCount };
}

function normalizeName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildNameKeyVariations(fullName) {
  const norm = normalizeName(fullName);
  const parts = norm.split(' ').filter(Boolean);
  const keys = new Set();
  if (!norm) return keys;
  keys.add(norm);
  if (parts.length >= 2) {
    keys.add(`${parts[0]} ${parts[parts.length - 1]}`);
    keys.add(`${parts[parts.length - 1]} ${parts[0]}`);
    keys.add(parts.slice().sort().join(' '));
  }
  return keys;
}

function buildPlayerMatchers(players) {
  const byFideId = new Map();
  const byNameKey = new Map();

  for (const p of players) {
    if (p.fideId) byFideId.set(String(p.fideId).trim(), p);
    const names = [p.name?.en, ...(p.aliases || [])].filter(Boolean);
    for (const n of names) {
      if (!/[a-zA-Z]/.test(n)) continue;
      for (const key of buildNameKeyVariations(n)) {
        if (!byNameKey.has(key)) byNameKey.set(key, p);
        else if (byNameKey.get(key) && byNameKey.get(key).id !== p.id) {
          byNameKey.set(key, null);
        }
      }
    }
  }

  return (name, fideId) => {
    if (fideId && byFideId.has(String(fideId).trim())) {
      return byFideId.get(String(fideId).trim());
    }
    if (!name) return null;
    for (const key of buildNameKeyVariations(name)) {
      const hit = byNameKey.get(key);
      if (hit) return hit;
    }
    return null;
  };
}

function makeDedupKey(date, white, black, result, moves) {
  const wNorm = normalizeName(white).split(' ').sort().join('');
  const bNorm = normalizeName(black).split(' ').sort().join('');
  const firstMoves = moves
    .replace(/\s*(1-0|0-1|1\/2-1\/2|\*|½-½)\s*$/, '')
    .replace(/\d+\./g, '')
    .replace(/\s+/g, '')
    .slice(0, 48);
  return crypto
    .createHash('sha1')
    .update(`${date}|${wNorm}|${bNorm}|${result}|${firstMoves}`)
    .digest('hex')
    .slice(0, 14);
}

function sanitizeTsvCell(val) {
  return String(val ?? '').replace(/[\t\r\n]+/g, ' ').trim();
}

function parseTsvStats(rawTsv, player) {
  const lines = rawTsv.split(/\r?\n/).filter(Boolean);
  const dedupSet = new Set();
  let w = 0;
  let d = 0;
  let l = 0;
  let yearFrom = null;
  let yearTo = null;

  const targetNames = new Set(
    [player.name.en, ...(player.aliases || [])]
      .filter((x) => /[a-zA-Z]/.test(x))
      .flatMap((x) => Array.from(buildNameKeyVariations(x)))
  );

  const isPlayerName = (raw) => {
    for (const k of buildNameKeyVariations(raw)) {
      if (targetNames.has(k)) return true;
    }
    const surname = normalizeName(player.name.en).split(' ').pop();
    return Boolean(surname && surname.length >= 3 && normalizeName(raw).includes(surname));
  };

  for (const line of lines) {
    const cols = line.split('\t');
    if (cols.length < 12) continue;
    const [, white, black, , , result, date, , , , , moves] = cols;
    dedupSet.add(makeDedupKey(date, white, black, result, moves));

    const yMatch = date.match(/^(\d{4})/);
    if (yMatch) {
      const y = parseInt(yMatch[1], 10);
      if (y >= 1700 && y <= 2100) {
        yearFrom = yearFrom === null ? y : Math.min(yearFrom, y);
        yearTo = yearTo === null ? y : Math.max(yearTo, y);
      }
    }

    if (result === '1/2-1/2') {
      d += 1;
    } else if (result === '1-0' || result === '0-1') {
      const onWhite = isPlayerName(white) && !isPlayerName(black);
      const onBlack = isPlayerName(black) && !isPlayerName(white);
      if (onWhite) {
        if (result === '1-0') w += 1;
        else l += 1;
      } else if (onBlack) {
        if (result === '0-1') w += 1;
        else l += 1;
      }
    }
  }

  return { lines, dedupSet, w, d, l, yearFrom, yearTo };
}

function formatMsToPgnDate(ms) {
  if (!ms || !Number.isFinite(ms)) return undefined;
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return undefined;
  return dt.toISOString().slice(0, 10).replace(/-/g, '.');
}

function parsePgnDateMs(dateStr) {
  if (!dateStr) return null;
  const m = String(dateStr).match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = Math.max(1, Math.min(12, parseInt(m[2], 10) || 1));
  const d = Math.max(1, Math.min(31, parseInt(m[3], 10) || 1));
  return Date.UTC(y, mo - 1, d);
}

function computeTournamentScore(t, nowMs = Date.now()) {
  const DAY = 86_400_000;
  const startMs = parsePgnDateMs(t.dateFrom);
  const endMs = parsePgnDateMs(t.dateTo) ?? startMs;
  const fallbackMs = t.year ? Date.UTC(t.year, 5, 15) : Date.UTC(1950, 0, 1);

  let ageDays;
  if (startMs !== null && startMs > nowMs + 3 * DAY) {
    ageDays = 180;
  } else if (
    endMs !== null &&
    endMs >= nowMs - 2 * DAY &&
    (startMs === null || startMs <= nowMs + 2 * DAY)
  ) {
    ageDays = 0;
  } else {
    const refMs = Math.min(nowMs, endMs ?? startMs ?? fallbackMs);
    ageDays = Math.max(0, (nowMs - refMs) / DAY);
  }

  let recencyScore;
  if (ageDays <= 14) {
    recencyScore = 130 - ageDays * 1.5;
  } else if (ageDays <= 60) {
    recencyScore = 109 - (ageDays - 14) * 0.65;
  } else if (ageDays <= 365) {
    recencyScore = 79 - (ageDays - 60) * 0.14;
  } else {
    recencyScore = 36 / (1 + (ageDays - 365) / 1825);
  }

  const tier = Number(t.tier || 1);
  const playersCount = Array.isArray(t.players) ? t.players.length : 0;
  const gamesCount = Number(t.gamesCount || 0);

  const popularityScore =
    tier * 14 +
    Math.min(48, playersCount * 4.5) +
    Math.min(28, Math.log2(1 + gamesCount) * 4) +
    (t.cover ? 6 : 0) +
    (t.source === 'broadcast' ? 8 : 0);

  return recencyScore + popularityScore;
}

function sortTournamentsList(list) {
  const nowMs = Date.now();
  return [...list].sort((a, b) => computeTournamentScore(b, nowMs) - computeTournamentScore(a, nowMs));
}

async function fetchCandidateBroadcasts() {
  const toursMap = new Map();

  const res = await lichessFetch(
    'https://lichess.org/api/broadcast?nb=100',
    'application/x-ndjson'
  );
  if (res.ok) {
    const ndjson = await res.text();
    for (const line of ndjson.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const item = JSON.parse(trimmed);
        if (item?.tour?.id && Array.isArray(item.rounds)) {
          toursMap.set(item.tour.id, item);
        }
      } catch {
      }
    }
  }

  for (let p = 1; p <= TOP_PAGES; p++) {
    let json = null;
    try {
      const topRes = await lichessFetch(`https://lichess.org/api/broadcast/top?page=${p}`);
      if (!topRes.ok) {
        console.warn(`broadcast/top?page=${p} returned HTTP ${topRes.status}`);
        break;
      }
      json = await topRes.json();
    } catch (err) {
      console.warn(`Failed to fetch broadcast/top?page=${p}: ${err.message}`);
      break;
    }

    const list = [
      ...(Array.isArray(json.active) ? json.active : []),
      ...(Array.isArray(json.past?.currentPageResults) ? json.past.currentPageResults : []),
    ];

    for (const entry of list) {
      const tourId = entry?.tour?.id;
      if (!tourId || toursMap.has(tourId)) continue;

      if (Array.isArray(entry.rounds) && entry.rounds.length > 0) {
        toursMap.set(tourId, entry);
        continue;
      }

      try {
        const tourRes = await lichessFetch(
          `https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}`
        );
        if (!tourRes.ok) {
          console.warn(`broadcast/${tourId} returned HTTP ${tourRes.status}`);
        }
        if (tourRes.ok) {
          const full = await tourRes.json();
          if (full?.tour?.id && Array.isArray(full.rounds)) {
            toursMap.set(full.tour.id, full);
          }
        }
      } catch (err) {
        console.warn(`Skipping tournament ${tourId}: ${err.message}`);
      }
    }
  }

  return Array.from(toursMap.values());
}

async function main() {
  LICHESS_TOKEN = await resolveLichessToken();
  console.log(`Lichess token: ${LICHESS_TOKEN ? 'loaded' : 'MISSING'}`);
  const rawIndex = await readTextLocalOrPull('players-index.json');
  if (!rawIndex) throw new Error('players-index.json not found');
  const indexData = JSON.parse(rawIndex);

  const rawState = await readTextLocalOrPull('sync-state.json');
  const syncState = rawState ? JSON.parse(rawState) : { processedRounds: {} };
  if (!syncState.processedRounds) syncState.processedRounds = {};
  if (!syncState.roundToTour) syncState.roundToTour = {};

  const rawTournaments = await readTextLocalOrPull('tournaments-index.json');
  const tournamentsData = rawTournaments
    ? JSON.parse(rawTournaments)
    : { version: 1, generatedAt: new Date().toISOString(), tournaments: [] };
  if (!Array.isArray(tournamentsData.tournaments)) tournamentsData.tournaments = [];

  const tournamentsById = new Map();
  for (const t of tournamentsData.tournaments) {
    if (t?.id) tournamentsById.set(t.id, t);
  }

  const matchPlayer = buildPlayerMatchers(indexData.players);
  const broadcasts = await fetchCandidateBroadcasts();
  console.log(`Found Lichess Broadcasts tournaments: ${broadcasts.length}`);

  const now = Date.now();
  const pendingRounds = [];

  for (const b of broadcasts) {
    for (const round of b.rounds || []) {
      if (!round?.id) continue;
      const started = (round.startsAt && round.startsAt <= now) || round.ongoing || round.finished;
      if (!started) continue;

      const prev = syncState.processedRounds[round.id];
      if (prev?.finished) continue;
      if (prev && !round.finished && now - (prev.syncedAt || 0) < 2 * 60 * 60 * 1000) continue;

      pendingRounds.push({ tour: b.tour, round });
    }
  }

  const roundsToRun = MAX_ROUNDS > 0 ? pendingRounds.slice(0, MAX_ROUNDS) : pendingRounds;
  console.log(
    `Rounds to process: ${roundsToRun.length}${
      MAX_ROUNDS > 0 && pendingRounds.length > MAX_ROUNDS
        ? ` (total pending: ${pendingRounds.length})`
        : ''
    }`
  );

  const playerCache = new Map();
  const dirtyPlayers = new Set();
  const flushedDirtyPlayers = new Set();
  const fetchedTourInfoIds = new Set();
  let stateChanged = false;
  let tournamentsDirty = false;
  let totalAddedGames = 0;
  let roundsOk = 0;
  let roundsHttpFail = 0;
  let gamesWithResult = 0;
  let gamesMatchedPlayer = 0;
  let gamesDuped = 0;

  async function getPlayerState(player) {
    if (playerCache.has(player.id)) return playerCache.get(player.id);
    const relPath = `players/${player.id}.tsv`;
    let rawTsv = await readTextLocalOrPull(relPath);
    if (rawTsv === null && player.bundled) {
      rawTsv = await readBundledFallbackTsv(player.id);
    }
    const parsed = parseTsvStats(rawTsv || '', player);
    const state = { player, relPath, ...parsed };
    playerCache.set(player.id, state);
    return state;
  }

  async function ensureBroadcastTournamentEntry(tour, roundId, eventName, gameDate) {
    let entry = tournamentsById.get(tour.id);
    const dateFrom = formatMsToPgnDate(tour.dates?.[0]) || gameDate;
    const dateTo = formatMsToPgnDate(tour.dates?.[1]);
    const yearMatch = dateFrom?.match(/^(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

    if (!entry) {
      entry = {
        id: tour.id,
        name: tour.name || eventName,
        year,
        dateFrom,
        dateTo,
        location: tour.info?.location || undefined,
        tc: tour.info?.tc || tour.info?.fideTC || undefined,
        tier: typeof tour.tier === 'number' ? tour.tier : 3,
        source: 'broadcast',
        roundIds: [roundId],
        eventNames: eventName ? [eventName] : [],
        gamesCount: 0,
        players: [],
      };
      tournamentsById.set(tour.id, entry);
    } else {
      if (!Array.isArray(entry.roundIds)) entry.roundIds = [];
      if (!entry.roundIds.includes(roundId)) entry.roundIds.push(roundId);
      if (!Array.isArray(entry.eventNames)) entry.eventNames = [];
      if (eventName && !entry.eventNames.includes(eventName)) entry.eventNames.push(eventName);
      if (!entry.dateFrom && dateFrom) entry.dateFrom = dateFrom;
      if (!entry.dateTo && dateTo) entry.dateTo = dateTo;
      if (!entry.location && tour.info?.location) entry.location = tour.info.location;
      if (!entry.tc && (tour.info?.tc || tour.info?.fideTC)) {
        entry.tc = tour.info.tc || tour.info.fideTC;
      }
    }

    if (!entry.cover && !fetchedTourInfoIds.has(tour.id)) {
      fetchedTourInfoIds.add(tour.id);
      let imageUrl = tour.image || tour.info?.image || null;
      if (!imageUrl) {
        try {
          const fullRes = await lichessFetch(
            `https://lichess.org/api/broadcast/${encodeURIComponent(tour.id)}`
          );
          if (fullRes.ok) {
            const fullJson = await fullRes.json();
            imageUrl = fullJson?.tour?.image || fullJson?.tour?.info?.image || null;
            if (!entry.location && fullJson?.tour?.info?.location) {
              entry.location = fullJson.tour.info.location;
            }
            if (!entry.tc && (fullJson?.tour?.info?.tc || fullJson?.tour?.info?.fideTC)) {
              entry.tc = fullJson.tour.info.tc || fullJson.tour.info.fideTC;
            }
            if (!entry.dateFrom && fullJson?.tour?.dates?.[0]) {
              entry.dateFrom = formatMsToPgnDate(fullJson.tour.dates[0]);
            }
            if (!entry.dateTo && fullJson?.tour?.dates?.[1]) {
              entry.dateTo = formatMsToPgnDate(fullJson.tour.dates[1]);
            }
          }
        } catch {
        }
      }
      if (imageUrl) {
        const savedCover = await downloadCoverImage(imageUrl, tour.id);
        if (savedCover) {
          entry.cover = savedCover;
        }
      }
    }

    tournamentsDirty = true;
    return entry;
  }

  async function flushProgress({ pullMissing = false } = {}) {
    const anyDirty = dirtyPlayers.size > 0;
    const listToSave = sortTournamentsList(Array.from(tournamentsById.values()));

    if (pullMissing && (anyDirty || tournamentsDirty || stateChanged)) {
      await pullAllMissingAssets(indexData.players, listToSave, dirtyPlayers);
    }

    if (anyDirty) {
      for (const playerId of dirtyPlayers) {
        const pState = playerCache.get(playerId);
        const nextTsv = `${pState.lines.join('\n')}\n`;
        await writeLocalText(pState.relPath, nextTsv);

        const p = pState.player;
        p.gamesCount = pState.lines.length;
        p.stats = { w: pState.w, d: pState.d, l: pState.l };
        if (pState.yearFrom !== null) p.yearFrom = pState.yearFrom;
        if (pState.yearTo !== null) p.yearTo = pState.yearTo;
        p.tsvBytes = Buffer.byteLength(nextTsv, 'utf8');
        p.bundled = false;
        flushedDirtyPlayers.add(playerId);
      }
      dirtyPlayers.clear();

      indexData.generatedAt = new Date().toISOString();
      await writeLocalText('players-index.json', JSON.stringify(indexData));
    } else if (pullMissing && (tournamentsDirty || stateChanged)) {
      await writeLocalText('players-index.json', JSON.stringify(indexData));
    }

    if (tournamentsDirty || (pullMissing && (anyDirty || stateChanged))) {
      tournamentsData.generatedAt = new Date().toISOString();
      tournamentsData.tournaments = listToSave;
      await writeLocalText('tournaments-index.json', JSON.stringify(tournamentsData));
    }

    if (anyDirty || tournamentsDirty || stateChanged || !PULL_URL) {
      await writeLocalText('sync-state.json', JSON.stringify(syncState, null, 2));
    }

    if (anyDirty || tournamentsDirty || (pullMissing && stateChanged)) {
      await writeLocalText(
        '_headers',
        '/*\n  Access-Control-Allow-Origin: *\n\n/players-index.json\n  Cache-Control: public, max-age=120\n\n/tournaments-index.json\n  Cache-Control: public, max-age=120\n\n/sync-state.json\n  Cache-Control: no-store\n'
      );
    }
  }

  let interrupted = false;
  const onSigint = () => {
    if (interrupted) process.exit(1);
    interrupted = true;
    console.warn('\nInterrupted (Ctrl+C): saving progress before exit...');
  };
  process.on('SIGINT', onSigint);

  try {
    for (let rIdx = 0; rIdx < roundsToRun.length; rIdx++) {
      if (interrupted) break;

      const { tour, round } = roundsToRun[rIdx];
      const pgnUrl = `https://lichess.org/api/broadcast/round/${encodeURIComponent(round.id)}.pgn?clocks=false&comments=false`;
      let rawPgn = '';
      try {
        const res = await lichessFetch(pgnUrl, 'application/x-chess-pgn');
        if (!res.ok) {
          roundsHttpFail += 1;
          if (roundsHttpFail <= 3) {
            console.warn(`Round ${round.id} returned HTTP ${res.status}`);
          }
          continue;
        }
        roundsOk += 1;
        rawPgn = await res.text();
      } catch (err) {
        console.warn(`Skipping round ${round.id}: ${err.message}`);
        continue;
      }

      const games = splitPgnGames(rawPgn);
      let roundMatched = 0;

      for (let idx = 0; idx < games.length; idx++) {
        const { headers, movetext } = games[idx];
        const variant = (headers.Variant || 'Standard').toLowerCase();
        if (variant !== 'standard') continue;

        const result = (headers.Result || '*').trim();
        if (result !== '1-0' && result !== '0-1' && result !== '1/2-1/2') continue;
        gamesWithResult += 1;

        const { moves, plyCount } = cleanMovetext(movetext);
        if (plyCount < 4 || !moves) continue;

        const white = headers.White || '';
        const black = headers.Black || '';
        const whitePlayer = matchPlayer(white, headers.WhiteFideId);
        const blackPlayer = matchPlayer(black, headers.BlackFideId);
        if (!whitePlayer && !blackPlayer) continue;
        gamesMatchedPlayer += 1;

        const date =
          headers.Date && headers.Date !== '????.??.??'
            ? headers.Date
            : headers.UTCDate || new Date().toISOString().slice(0, 10).replace(/-/g, '.');
        const event = headers.Event && headers.Event !== '?' ? headers.Event : tour.name;
        const whiteElo = headers.WhiteElo && /^\d+$/.test(headers.WhiteElo) ? headers.WhiteElo : '';
        const blackElo = headers.BlackElo && /^\d+$/.test(headers.BlackElo) ? headers.BlackElo : '';
        const eco = headers.ECO && headers.ECO !== '?' ? headers.ECO : '';
        const opening = headers.Opening && headers.Opening !== '?' ? headers.Opening : '';

        const dedupKey = makeDedupKey(date, white, black, result, moves);
        const gameId = `lb_${round.id}_${idx + 1}`;
        const row = [
          gameId,
          white,
          black,
          whiteElo,
          blackElo,
          result,
          date,
          event,
          eco,
          opening,
          String(plyCount),
          `${moves} ${result}`,
        ]
          .map(sanitizeTsvCell)
          .join('\t');

        const targets = new Map();
        if (whitePlayer) targets.set(whitePlayer.id, { player: whitePlayer, side: 'w' });
        if (blackPlayer) targets.set(blackPlayer.id, { player: blackPlayer, side: 'b' });

        let addedToAnyPlayer = false;
        const addedSides = [];

        for (const { player, side } of targets.values()) {
          const pState = await getPlayerState(player);
          if (pState.dedupSet.has(dedupKey)) {
            gamesDuped += 1;
            continue;
          }

          pState.dedupSet.add(dedupKey);
          pState.lines.push(row);
          dirtyPlayers.add(player.id);
          roundMatched += 1;
          totalAddedGames += 1;
          addedToAnyPlayer = true;
          addedSides.push({ playerId: player.id, side });

          const yMatch = date.match(/^(\d{4})/);
          if (yMatch) {
            const y = parseInt(yMatch[1], 10);
            pState.yearFrom = pState.yearFrom === null ? y : Math.min(pState.yearFrom, y);
            pState.yearTo = pState.yearTo === null ? y : Math.max(pState.yearTo, y);
          }

          if (result === '1/2-1/2') pState.d += 1;
          else if ((side === 'w' && result === '1-0') || (side === 'b' && result === '0-1')) pState.w += 1;
          else pState.l += 1;
        }

        if (addedToAnyPlayer) {
          const tEntry = await ensureBroadcastTournamentEntry(tour, round.id, event, date);
          tEntry.gamesCount += 1;
          for (const item of addedSides) {
            let tp = tEntry.players.find((p) => p.id === item.playerId);
            if (!tp) {
              tp = { id: item.playerId, gamesCount: 0, w: 0, d: 0, l: 0 };
              tEntry.players.push(tp);
            }
            tp.gamesCount += 1;
            if (result === '1/2-1/2') tp.d += 1;
            else if ((item.side === 'w' && result === '1-0') || (item.side === 'b' && result === '0-1')) {
              tp.w += 1;
            } else {
              tp.l += 1;
            }
          }
          tEntry.players.sort((a, b) => b.gamesCount - a.gamesCount);
        }
      }

      const prevRound = syncState.processedRounds[round.id];
      const nextFinished = Boolean(round.finished);
      if (!prevRound || (!prevRound.finished && nextFinished)) {
        stateChanged = true;
      }

      syncState.processedRounds[round.id] = {
        finished: nextFinished,
        syncedAt: Date.now(),
        gamesInRound: games.length,
      };
      syncState.roundToTour[round.id] = tour.id;

      if (roundMatched > 0) {
        console.log(`+ ${tour.name} / ${round.name}: added player entries -> ${roundMatched}`);
      }

      if ((rIdx + 1) % CHECKPOINT_EVERY === 0) {
        console.log(`Progress: ${rIdx + 1}/${roundsToRun.length} rounds...`);
        if (!PULL_URL) {
          await flushProgress({ pullMissing: false });
        }
      }
    }
  } finally {
    process.off('SIGINT', onSigint);
  }

  const hasChanges =
    flushedDirtyPlayers.size > 0 || dirtyPlayers.size > 0 || tournamentsDirty || stateChanged;
  await flushProgress({ pullMissing: Boolean(PULL_URL) && hasChanges });

  if (process.env.GITHUB_OUTPUT) {
    await fs.appendFile(
      process.env.GITHUB_OUTPUT,
      `changed=${hasChanges ? 'true' : 'false'}\n`
    );
  }

  console.log(
    `\nDone. Updated players: ${flushedDirtyPlayers.size}, added games: ${totalAddedGames}`
  );
  console.log(
    `Rounds ok: ${roundsOk}, httpFail: ${roundsHttpFail}, finishedGames: ${gamesWithResult}, matchedPlayerGames: ${gamesMatchedPlayer}, dupes: ${gamesDuped}`
  );
  if (interrupted) {
    process.exit(130);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});