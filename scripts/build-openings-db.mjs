import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Chess } from 'chess.js';

const ROOT_DIR = process.cwd();
const SEED_PATH = path.join(ROOT_DIR, 'scripts', 'openings-seed.json');
const CACHE_PATH = path.join(ROOT_DIR, 'scripts', '.cache', 'explorer-cache.json');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'openings-db');
const BOOK_DIR = path.join(ROOT_DIR, 'public', 'openings');

const LICHESS_TOKEN = process.env.LICHESS_TOKEN?.trim() || '';

const TRAP_KEYWORDS_RE =
  /\b(trap|blunder|blundered|punish|refute|accidentally|forgetting|overlooking|sneaky|smothered|hangs|premature)\b/i;

function parseArgs(argv) {
  const opts = {
    only: null,
    maxLines: null,
    depth: 10,
    opponentRatings: '1800,2000,2200,2500',
    trapRatings: '1200,1400,1600,1800',
    playerRatings: '2000,2200,2500',
    delayMs: 350,
    fresh: false,
    discover: false,
    syncFreq: false,
  };

  for (const arg of argv) {
    if (arg.startsWith('--only=')) {
      opts.only = new Set(arg.slice(7).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--max-lines=')) {
      opts.maxLines = Math.max(1, parseInt(arg.slice(12), 10) || 15);
    } else if (arg.startsWith('--depth=')) {
      opts.depth = Math.max(4, parseInt(arg.slice(8), 10) || 10);
    } else if (arg.startsWith('--delay=')) {
      opts.delayMs = Math.max(100, parseInt(arg.slice(8), 10) || 350);
    } else if (arg.startsWith('--ratings=')) {
      opts.opponentRatings = arg.slice(10).trim();
    } else if (arg.startsWith('--player-ratings=')) {
      opts.playerRatings = arg.slice(17).trim();
    } else if (arg === '--fresh') {
      opts.fresh = true;
      opts.discover = true;
    } else if (arg === '--discover') {
      opts.discover = true;
    } else if (arg === '--sync-freq') {
      opts.syncFreq = true;
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeFenKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

function hashMoves(sig) {
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 8);
}

function getLineSignature(steps) {
  return steps.map((s) => s.uci).join(' ');
}

function normalizeExplorerUci(chess, uci) {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length > 4 ? uci[4] : '';
  const piece = chess.get(from);
  if (piece && piece.type === 'k') {
    if (from === 'e1' && to === 'h1') return 'e1g1';
    if (from === 'e1' && to === 'a1') return 'e1c1';
    if (from === 'e8' && to === 'h8') return 'e8g8';
    if (from === 'e8' && to === 'a8') return 'e8c8';
  }
  return `${from}${to}${promo}`;
}

function parseUci(uci) {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

async function loadBookNames() {
  const map = new Map();
  const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
  for (const file of files) {
    try {
      const text = await fs.readFile(path.join(BOOK_DIR, file), 'utf8');
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const parts = line.split('\t');
        if (parts.length < 3) continue;
        if (i === 0 && parts[0].toLowerCase() === 'eco') continue;
        const name = parts[1].trim();
        const moves = parts[2]
          .replace(/\{[^}]*\}/g, ' ')
          .replace(/\d+\.+/g, ' ')
          .trim()
          .split(/\s+/)
          .filter(Boolean);
        const chess = new Chess();
        try {
          for (const san of moves) {
            chess.move(san);
          }
          const key = normalizeFenKey(chess.fen());
          if (!map.has(key)) {
            map.set(key, name);
          }
        } catch {
        }
      }
    } catch {
    }
  }
  return map;
}

async function loadCache() {
  try {
    const raw = await fs.readFile(CACHE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await fs.mkdir(path.dirname(CACHE_PATH), { recursive: true });
  await fs.writeFile(CACHE_PATH, JSON.stringify(cache), 'utf8');
}

async function loadExistingCourse(courseId) {
  try {
    const raw = await fs.readFile(path.join(OUT_DIR, `${courseId}.json`), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function syncIndexOrder(seeds, builtCoursesMap) {
  const indexPath = path.join(OUT_DIR, 'index.json');
  let existing = [];
  try {
    existing = JSON.parse(await fs.readFile(indexPath, 'utf8'));
    if (!Array.isArray(existing)) existing = [];
  } catch {
    existing = [];
  }

  const existingMap = new Map(existing.map((c) => [c.id, c]));
  for (const [id, meta] of builtCoursesMap.entries()) {
    existingMap.set(id, meta);
  }

  const ordered = [];
  const seen = new Set();
  for (const seed of seeds) {
    const entry = existingMap.get(seed.id);
    if (entry) {
      ordered.push(entry);
      seen.add(seed.id);
    }
  }
  for (const [id, entry] of existingMap.entries()) {
    if (!seen.has(id)) {
      ordered.push(entry);
    }
  }

  await fs.writeFile(indexPath, JSON.stringify(ordered, null, 2), 'utf8');
}

async function fetchExplorerEndpoint(cacheKey, url, cache, delayMs, stats) {
  if (cache[cacheKey]) {
    stats.cacheHits += 1;
    return cache[cacheKey];
  }

  const headers = { Accept: 'application/json' };
  if (LICHESS_TOKEN) {
    headers.Authorization = `Bearer ${LICHESS_TOKEN}`;
  }

  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(attempt === 0 ? delayMs : 1500 * attempt);
    let res;
    try {
      res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      lastError = err;
      continue;
    }

    if (res.status === 401 || res.status === 403) {
      throw new Error(
        'Lichess Explorer API requires LICHESS_TOKEN. Generate a free personal token at https://lichess.org/account/oauth/token and run with LICHESS_TOKEN=...'
      );
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`Explorer API HTTP ${res.status}`);
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new Error(`Explorer API error ${res.status}`);
    }

    const data = await res.json();
    stats.apiCalls += 1;
    cache[cacheKey] = {
      white: data.white ?? 0,
      draws: data.draws ?? 0,
      black: data.black ?? 0,
      moves: (data.moves ?? []).map((m) => ({
        uci: m.uci,
        san: m.san,
        white: m.white ?? 0,
        draws: m.draws ?? 0,
        black: m.black ?? 0,
      })),
    };
    return cache[cacheKey];
  }

  throw lastError ?? new Error('Explorer API failed');
}

async function fetchMasters(fen, cache, delayMs, stats) {
  const params = new URLSearchParams({
    fen,
    topGames: '0',
  });
  const url = `https://explorer.lichess.ovh/masters?${params.toString()}`;
  return fetchExplorerEndpoint(`masters|${fen}`, url, cache, delayMs, stats);
}

async function fetchLichessExplorer(fen, ratings, speeds, cache, delayMs, stats) {
  const params = new URLSearchParams({
    fen,
    variant: 'standard',
    speeds,
    ratings,
    topGames: '0',
    recentGames: '0',
  });
  const url = `https://explorer.lichess.ovh/lichess?${params.toString()}`;
  return fetchExplorerEndpoint(`${speeds}|${ratings}|${fen}`, url, cache, delayMs, stats);
}

function getMoveTotal(move) {
  return (move.white ?? 0) + (move.draws ?? 0) + (move.black ?? 0);
}

function getWinScore(move, side) {
  const total = getMoveTotal(move);
  if (total === 0) return 0.5;
  const wins = side === 'w' ? move.white : move.black;
  return (wins + 0.5 * move.draws) / total;
}

function getPosWinScore(data, side) {
  const total = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
  if (total === 0) return 0.5;
  const wins = side === 'w' ? data.white : data.black;
  return (wins + 0.5 * data.draws) / total;
}

function choosePlayerMoves(mastersData, fallbackData, side, relDepth) {
  const mastersTotal =
    (mastersData?.white ?? 0) + (mastersData?.draws ?? 0) + (mastersData?.black ?? 0);
  const source = mastersTotal >= 30 && mastersData?.moves?.length > 0 ? mastersData : fallbackData;
  if (!source || !source.moves || source.moves.length === 0) return [];

  const totalPos = (source.white ?? 0) + (source.draws ?? 0) + (source.black ?? 0);
  if (totalPos < 15) return [];

  const minTotal = source === mastersData ? 10 : 25;
  const candidates = source.moves
    .map((m) => ({
      ...m,
      total: getMoveTotal(m),
      share: getMoveTotal(m) / Math.max(1, totalPos),
      score: getWinScore(m, side),
    }))
    .filter((m) => m.total >= minTotal && m.share >= 0.08)
    .slice(0, 4);

  if (candidates.length === 0) {
    const first = source.moves[0];
    return first ? [{ move: first, alts: [] }] : [];
  }

  // Prioritize theoretical popularity over blitz trap winrate
  candidates.sort((a, b) => b.share * 0.72 + b.score * 0.28 - (a.share * 0.72 + a.score * 0.28));

  const picked = [];
  const primary = candidates[0];
  const alts = candidates
    .slice(1)
    .filter((m) => m.share >= 0.2 && primary.score - m.score <= 0.03)
    .map((m) => m.uci);
  picked.push({ move: primary, alts });

  // At early branch points, allow a second major player system (e.g. Winawer + Classical)
  if (relDepth <= 4 && candidates.length > 1) {
    const second = candidates[1];
    if (second.share >= 0.22 && primary.score - second.score <= 0.035) {
      picked.push({ move: second, alts: [primary.uci] });
    }
  }

  return picked;
}

function chooseOpponentBranches(mastersData, lichessData, playerSide, relDepth) {
  const out = new Map();

  const mastersTotal =
    (mastersData?.white ?? 0) + (mastersData?.draws ?? 0) + (mastersData?.black ?? 0);
  const lichessTotal =
    (lichessData?.white ?? 0) + (lichessData?.draws ?? 0) + (lichessData?.black ?? 0);
  const basePlayerWin =
    lichessTotal >= 30
      ? getPosWinScore(lichessData, playerSide)
      : mastersTotal >= 15
        ? getPosWinScore(mastersData, playerSide)
        : 0.5;

  const mastersShareByUci = new Map();
  if (mastersTotal >= 15 && mastersData?.moves) {
    for (const m of mastersData.moves) {
      mastersShareByUci.set(m.uci, {
        total: getMoveTotal(m),
        share: getMoveTotal(m) / Math.max(1, mastersTotal),
      });
    }
  }

  if (mastersTotal >= 25 && mastersData?.moves) {
    const maxMasters = relDepth <= 2 ? 4 : relDepth <= 5 ? 3 : 2;
    const minShare = relDepth <= 4 ? 0.06 : 0.12;
    const pickedMasters = mastersData.moves
      .map((m) => ({
        ...m,
        total: getMoveTotal(m),
        share: getMoveTotal(m) / Math.max(1, mastersTotal),
        playerScore: getWinScore(m, playerSide),
      }))
      .filter((m) => m.total >= 5 && m.share >= minShare)
      .slice(0, maxMasters);

    for (const m of pickedMasters) {
      const isTrap = m.share < 0.03 || m.playerScore - basePlayerWin >= 0.08;
      out.set(m.uci, {
        uci: m.uci,
        san: m.san,
        share: m.share,
        mastersShare: m.share,
        isTrap,
      });
    }
  }

  if (lichessTotal >= 40 && lichessData?.moves) {
    const maxLichess = relDepth <= 2 ? 4 : relDepth <= 5 ? 2 : 1;
    const minShare = relDepth <= 3 ? 0.06 : 0.12;
    const pickedLichess = lichessData.moves
      .map((m) => ({
        ...m,
        total: getMoveTotal(m),
        share: getMoveTotal(m) / Math.max(1, lichessTotal),
        playerScore: getWinScore(m, playerSide),
      }))
      .filter((m) => m.total >= 30 && m.share >= minShare)
      .slice(0, maxLichess);

    for (const m of pickedLichess) {
      if (out.has(m.uci)) continue;
      const masterInfo = mastersShareByUci.get(m.uci);
      const mastersShare = masterInfo?.share ?? 0;
      const isBlunderSpike = m.playerScore - basePlayerWin >= 0.07 || m.playerScore >= (playerSide === 'w' ? 0.6 : 0.57);
      const isTrap = isBlunderSpike || (mastersTotal >= 30 && mastersShare < 0.025);
      out.set(m.uci, {
        uci: m.uci,
        san: m.san,
        share: mastersShare > 0 ? mastersShare : m.share * 0.25,
        mastersShare,
        isTrap,
      });
    }
  }

  return Array.from(out.values());
}

function buildLineStepsFromUcis(seedSide, ucis) {
  const chess = new Chess();
  const steps = [];
  for (const rawUci of ucis) {
    const normUci = normalizeExplorerUci(chess, rawUci);
    const turn = chess.turn();
    const mv = chess.move(parseUci(normUci));
    steps.push({
      uci: normUci,
      san: mv.san,
      fenAfter: chess.fen(),
      actor: turn === seedSide ? 'player' : 'opponent',
    });
  }
  return steps;
}

function findMatchingPrefixIndex(sig, prefixes = []) {
  for (let i = 0; i < prefixes.length; i++) {
    const p = prefixes[i];
    if (sig === p || sig.startsWith(`${p} `)) {
      return i;
    }
  }
  return -1;
}

function isLikelyTrapByText(line) {
  if (line.idea && TRAP_KEYWORDS_RE.test(line.idea)) return true;
  for (const step of line.steps ?? []) {
    if (step.note && TRAP_KEYWORDS_RE.test(step.note)) return true;
  }
  return false;
}

function getFirstOpponentKey(line, rootMovesCount) {
  const steps = line.steps ?? [];
  const oppStep = steps.slice(rootMovesCount).find((s) => s.actor === 'opponent');
  return oppStep ? oppStep.uci : steps[rootMovesCount]?.uci ?? line.id;
}

async function computeMastersFirstForkPct(line, seed, cache, delayMs, stats) {
  const steps = line.steps ?? [];
  const rootLen = seed.rootMoves.length;
  const chess = new Chess();
  for (let i = 0; i < rootLen && i < steps.length; i++) {
    try {
      chess.move(parseUci(steps[i].uci));
    } catch {
      return null;
    }
  }

  let branchProb = 1;
  let oppForksCounted = 0;
  let minMastersShare = 1;

  for (let i = rootLen; i < steps.length && oppForksCounted < 2; i++) {
    const step = steps[i];
    const fenBefore = chess.fen();
    if (step.actor === 'opponent') {
      try {
        const masters = await fetchMasters(fenBefore, cache, delayMs, stats);
        const total = (masters.white ?? 0) + (masters.draws ?? 0) + (masters.black ?? 0);
        if (total >= 20) {
          const matched = masters.moves.find(
            (m) => normalizeExplorerUci(chess, m.uci) === step.uci
          );
          const share = matched ? getMoveTotal(matched) / total : 0;
          branchProb *= Math.max(0.01, share);
          if (oppForksCounted === 0) {
            minMastersShare = share;
          }
          oppForksCounted += 1;
        }
      } catch {
        break;
      }
    }
    try {
      chess.move(parseUci(step.uci));
    } catch {
      break;
    }
  }

  if (oppForksCounted === 0) return null;
  return {
    pct: Math.max(1, Math.min(60, Math.round(branchProb * 100))),
    firstShare: minMastersShare,
  };
}

function classifyAndGroupLines(lines, seed, mastersMetaById) {
  const rootLen = seed.rootMoves.length;
  const mainPool = [];
  const sidePool = [];
  const trapPool = [];

  for (const line of lines) {
    const sig = getLineSignature(line.steps ?? []);
    const trapIdx = findMatchingPrefixIndex(sig, seed.trapPrefixes);
    const mainIdx = findMatchingPrefixIndex(sig, seed.mainPrefixes);
    const sideIdx = findMatchingPrefixIndex(sig, seed.sidelinePrefixes);
    const canonicalMatch = (seed.canonicalLines ?? []).find(
      (c) => c.ucis.join(' ') === sig
    );
    const mastersMeta = mastersMetaById.get(line.id);

    let tier = 'sideline';
    let orderKey = 999;

    if (trapIdx >= 0) {
      tier = 'trap';
      orderKey = trapIdx;
    } else if (mainIdx >= 0) {
      tier = 'main';
      orderKey = mainIdx;
    } else if (sideIdx >= 0) {
      tier = 'sideline';
      orderKey = sideIdx;
    } else if (canonicalMatch) {
      tier = canonicalMatch.tier;
      orderKey = 500;
    } else if (line._discoveredTier) {
      tier = line._discoveredTier;
    } else if (isLikelyTrapByText(line)) {
      tier = 'trap';
    } else if (mastersMeta && mastersMeta.firstShare < 0.025) {
      tier = 'trap';
    } else if (mastersMeta && mastersMeta.firstShare >= 0.12) {
      tier = 'main';
    }

    const cleanLine = { ...line };
    delete cleanLine._discoveredTier;
    delete cleanLine._discoveredFreq;

    if (tier === 'main') {
      mainPool.push({ line: cleanLine, orderKey, mastersMeta });
    } else if (tier === 'trap') {
      trapPool.push({ line: cleanLine, orderKey, mastersMeta });
    } else {
      sidePool.push({ line: cleanLine, orderKey, mastersMeta });
    }
  }

  mainPool.sort((a, b) => {
    if (a.orderKey !== b.orderKey) return a.orderKey - b.orderKey;
    return (b.line.frequencyPct ?? 1) - (a.line.frequencyPct ?? 1);
  });

  // Cap main-lines to keep Quick Start: Essentials focused (5-7 distinct main lines)
  const MAX_MAIN = 7;
  const finalMain = [];
  const overflowToSide = [];
  const mainPerFirstOpp = new Map();

  for (const entry of mainPool) {
    const oppKey = getFirstOpponentKey(entry.line, rootLen);
    const countForOpp = mainPerFirstOpp.get(oppKey) ?? 0;
    const isSeedMain = entry.orderKey < 999;

    if (finalMain.length < MAX_MAIN && (isSeedMain || countForOpp < 2)) {
      finalMain.push(entry);
      mainPerFirstOpp.set(oppKey, countForOpp + 1);
    } else {
      overflowToSide.push(entry);
    }
  }

  const defaultMainFreqs = [30, 22, 18, 14, 11, 8, 6];
  const finalizedMain = finalMain.map((entry, idx) => {
    const l = { ...entry.line };
    if (entry.mastersMeta) {
      l.frequencyPct = entry.mastersMeta.pct;
    } else if ((l.frequencyPct ?? 1) <= 2) {
      l.frequencyPct = defaultMainFreqs[idx] ?? 5;
    }
    return l;
  });

  const combinedSide = [...overflowToSide, ...sidePool];
  combinedSide.sort((a, b) => {
    if (a.orderKey !== b.orderKey) return a.orderKey - b.orderKey;
    return (b.line.frequencyPct ?? 1) - (a.line.frequencyPct ?? 1);
  });
  const finalizedSide = combinedSide.map((entry) => {
    const l = { ...entry.line };
    if (entry.mastersMeta) {
      l.frequencyPct = Math.min(12, Math.max(1, entry.mastersMeta.pct));
    } else if ((l.frequencyPct ?? 1) > 8) {
      l.frequencyPct = 5;
    } else if ((l.frequencyPct ?? 1) <= 1) {
      l.frequencyPct = 3;
    }
    return l;
  });

  trapPool.sort((a, b) => {
    if (a.orderKey !== b.orderKey) return a.orderKey - b.orderKey;
    return (b.line.frequencyPct ?? 1) - (a.line.frequencyPct ?? 1);
  });
  const finalizedTraps = trapPool.map((entry) => ({
    ...entry.line,
    frequencyPct: Math.min(3, Math.max(1, entry.mastersMeta?.pct ?? entry.line.frequencyPct ?? 1)),
  }));

  const sections = [];
  if (finalizedMain.length > 0) {
    sections.push({
      id: 'main-lines',
      title: 'Main Lines',
      description: 'Most common responses you will face in real games.',
      lines: finalizedMain,
    });
  }
  if (finalizedSide.length > 0) {
    sections.push({
      id: 'sidelines',
      title: 'Popular Sidelines',
      description: 'Secondary systems and practical alternatives.',
      lines: finalizedSide,
    });
  }
  if (finalizedTraps.length > 0) {
    sections.push({
      id: 'rare-and-traps',
      title: 'Uncommon & Traps',
      description: 'Less frequent lines and tricky responses to be ready for.',
      lines: finalizedTraps,
    });
  }
  return sections;
}

async function discoverExtraLines(seed, opts, cache, stats) {
  const rootChess = new Chess();
  const prefixSteps = [];
  for (const uci of seed.rootMoves) {
    const turn = rootChess.turn();
    const mv = rootChess.move(parseUci(uci));
    prefixSteps.push({
      uci,
      san: mv.san,
      fenAfter: rootChess.fen(),
      actor: turn === seed.side ? 'player' : 'opponent',
    });
  }
  const previewFen = rootChess.fen();

  const frontier = [
    {
      fen: previewFen,
      steps: prefixSteps,
      relDepth: 0,
      branchFreq: 1,
      oppForks: 0,
      hasTrap: false,
      pathFens: [normalizeFenKey(previewFen)],
    },
  ];
  const collected = [];
  const seenLeafFens = new Set();
  const expandedFens = new Set();
  const targetCollect = Math.max(24, (opts.maxLines ?? seed.maxLines ?? 20) + 10);
  const minLineRelDepth = Math.min(4, opts.depth);

  while (frontier.length > 0 && collected.length < targetCollect) {
    frontier.sort((a, b) => b.branchFreq - a.branchFreq);
    const node = frontier.shift();
    if (!node) break;

    const chess = new Chess(node.fen);
    const fenKey = normalizeFenKey(node.fen);

    if (chess.isGameOver() || node.relDepth >= opts.depth) {
      if (node.steps.length > prefixSteps.length && !seenLeafFens.has(fenKey)) {
        seenLeafFens.add(fenKey);
        collected.push({
          steps: node.steps,
          branchFreq: node.branchFreq,
          hasTrap: node.hasTrap,
        });
      }
      continue;
    }

    if (expandedFens.has(fenKey)) continue;
    expandedFens.add(fenKey);

    const turn = chess.turn();
    if (turn === seed.side) {
      let mastersData = null;
      try {
        mastersData = await fetchMasters(node.fen, cache, opts.delayMs, stats);
      } catch {
      }
      const fallbackData = await fetchLichessExplorer(
        node.fen,
        opts.playerRatings,
        'rapid,classical',
        cache,
        opts.delayMs,
        stats
      );
      const picks = choosePlayerMoves(mastersData, fallbackData, seed.side, node.relDepth);
      if (picks.length === 0) {
        if (node.relDepth >= minLineRelDepth && !seenLeafFens.has(fenKey)) {
          seenLeafFens.add(fenKey);
          collected.push({
            steps: node.steps,
            branchFreq: node.branchFreq,
            hasTrap: node.hasTrap,
          });
        }
        continue;
      }

      for (const picked of picks) {
        const branchChess = new Chess(node.fen);
        const normUci = normalizeExplorerUci(branchChess, picked.move.uci);
        try {
          const mv = branchChess.move(parseUci(normUci));
          const nextFen = branchChess.fen();
          const nextFenKey = normalizeFenKey(nextFen);
          if (!node.pathFens.includes(nextFenKey)) {
            const altValidUcis = picked.alts.map((u) => normalizeExplorerUci(new Chess(node.fen), u));
            frontier.push({
              fen: nextFen,
              steps: [
                ...node.steps,
                {
                  uci: normUci,
                  san: mv.san,
                  fenAfter: nextFen,
                  actor: 'player',
                  ...(altValidUcis.length > 0 ? { altValidUcis } : {}),
                },
              ],
              relDepth: node.relDepth + 1,
              branchFreq: node.branchFreq,
              oppForks: node.oppForks,
              hasTrap: node.hasTrap,
              pathFens: [...node.pathFens, nextFenKey],
            });
          }
        } catch {
        }
      }
      continue;
    }

    let mastersData = null;
    try {
      mastersData = await fetchMasters(node.fen, cache, opts.delayMs, stats);
    } catch {
    }
    const lichessData = await fetchLichessExplorer(
      node.fen,
      node.relDepth <= 3 ? `${opts.trapRatings},${opts.opponentRatings}` : opts.opponentRatings,
      'blitz,rapid,classical',
      cache,
      opts.delayMs,
      stats
    );

    const replies = chooseOpponentBranches(mastersData, lichessData, seed.side, node.relDepth);
    if (replies.length === 0) {
      if (node.relDepth >= minLineRelDepth && !seenLeafFens.has(fenKey)) {
        seenLeafFens.add(fenKey);
        collected.push({
          steps: node.steps,
          branchFreq: node.branchFreq,
          hasTrap: node.hasTrap,
        });
      }
      continue;
    }

    for (const rep of replies) {
      const branchChess = new Chess(node.fen);
      const normUci = normalizeExplorerUci(branchChess, rep.uci);
      try {
        const mv = branchChess.move(parseUci(normUci));
        const nextFen = branchChess.fen();
        const nextFenKey = normalizeFenKey(nextFen);
        const nextOppForks = node.oppForks + 1;
        const nextFreq = node.oppForks < 2 ? node.branchFreq * rep.share : node.branchFreq;
        if (!node.pathFens.includes(nextFenKey)) {
          frontier.push({
            fen: nextFen,
            steps: [
              ...node.steps,
              {
                uci: normUci,
                san: mv.san,
                fenAfter: nextFen,
                actor: 'opponent',
              },
            ],
            relDepth: node.relDepth + 1,
            branchFreq: nextFreq,
            oppForks: nextOppForks,
            hasTrap: node.hasTrap || rep.isTrap,
            pathFens: [...node.pathFens, nextFenKey],
          });
        }
      } catch {
      }
    }
  }

  return collected;
}

async function buildCourse(seed, opts, cache, bookNames, stats) {
  const rootChess = new Chess();
  let lastMove;
  for (const uci of seed.rootMoves) {
    const mv = rootChess.move(parseUci(uci));
    lastMove = { from: mv.from, to: mv.to };
  }
  const previewFen = rootChess.fen();

  const existingCourse = opts.fresh ? null : await loadExistingCourse(seed.id);
  const mergedBySig = new Map();

  // 1. Preserve 100% of existing lines & their notes/quizzes/mistakeNotes
  if (existingCourse && Array.isArray(existingCourse.sections)) {
    for (const sec of existingCourse.sections) {
      for (const line of sec.lines ?? []) {
        const sig = getLineSignature(line.steps ?? []);
        if (sig && !mergedBySig.has(sig)) {
          mergedBySig.set(sig, line);
        }
      }
    }
  }

  // 2. Add any missing canonical main/sideline lines from openings-seed.json
  for (const can of seed.canonicalLines ?? []) {
    const steps = buildLineStepsFromUcis(seed.side, can.ucis);
    const sig = getLineSignature(steps);
    if (!sig) continue;

    if (!mergedBySig.has(sig)) {
      let matchedName = null;
      for (let i = steps.length - 1; i >= seed.rootMoves.length; i--) {
        const name = bookNames.get(normalizeFenKey(steps[i].fenAfter));
        if (name) {
          matchedName = name;
          break;
        }
      }
      mergedBySig.set(sig, {
        id: `${seed.id}-${hashMoves(sig)}`,
        title: matchedName || can.title,
        frequencyPct: can.frequencyPct ?? (can.tier === 'main' ? 16 : 4),
        steps,
      });
      stats.addedLines += 1;
    } else {
      const existing = mergedBySig.get(sig);
      if ((existing.frequencyPct ?? 1) <= 2 && can.frequencyPct) {
        existing.frequencyPct = can.frequencyPct;
      }
    }
  }

  // 3. Optional online Lichess Masters + Explorer discovery
  if (opts.discover) {
    const targetMaxLines = opts.maxLines ?? seed.maxLines ?? 20;
    const discovered = await discoverExtraLines(seed, opts, cache, stats);
    discovered.sort((a, b) => b.branchFreq - a.branchFreq);

    for (const item of discovered) {
      if (mergedBySig.size >= targetMaxLines) break;
      const sig = getLineSignature(item.steps);
      if (mergedBySig.has(sig)) continue;

      let matchedName = null;
      for (let i = item.steps.length - 1; i >= seed.rootMoves.length; i--) {
        const name = bookNames.get(normalizeFenKey(item.steps[i].fenAfter));
        if (name) {
          matchedName = name;
          break;
        }
      }

      const diverging = item.steps
        .slice(seed.rootMoves.length)
        .filter((s) => s.actor === 'opponent')
        .slice(0, 2)
        .map((s) => s.san)
        .join(' / ');

      const frequencyPct = Math.max(1, Math.min(50, Math.round(item.branchFreq * 100)));
      mergedBySig.set(sig, {
        id: `${seed.id}-${hashMoves(sig)}`,
        title: matchedName || (diverging ? `Line vs ${diverging}` : `Line ${mergedBySig.size + 1}`),
        frequencyPct,
        steps: item.steps,
        _discoveredTier: item.hasTrap ? 'trap' : item.branchFreq >= 0.12 ? 'main' : 'sideline',
      });
      stats.addedLines += 1;
    }
  }

  // 4. Optional Masters DB frequency sync for all lines
  const mastersMetaById = new Map();
  if (opts.syncFreq || opts.discover) {
    for (const line of mergedBySig.values()) {
      const meta = await computeMastersFirstForkPct(line, seed, cache, opts.delayMs, stats);
      if (meta) {
        mastersMetaById.set(line.id, meta);
      }
    }
  }

  const allLines = Array.from(mergedBySig.values());
  const sections = classifyAndGroupLines(allLines, seed, mastersMetaById);
  const totalLines = sections.reduce((acc, s) => acc + s.lines.length, 0);

  return {
    id: seed.id,
    title: seed.title,
    eco: seed.eco,
    side: seed.side,
    category: seed.category,
    description: seed.description,
    ...(existingCourse?.ideas ? { ideas: existingCourse.ideas } : {}),
    ...(existingCourse?.introSlides ? { introSlides: existingCourse.introSlides } : {}),
    rootMoves: seed.rootMoves,
    previewFen,
    previewLastMove: lastMove,
    linesCount: totalLines,
    sections,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const seedsRaw = await fs.readFile(SEED_PATH, 'utf8');
  const allSeeds = JSON.parse(seedsRaw);
  const seeds = opts.only ? allSeeds.filter((s) => opts.only.has(s.id)) : allSeeds;

  if ((opts.discover || opts.syncFreq) && !LICHESS_TOKEN) {
    process.stdout.write(
      'Note: LICHESS_TOKEN is not set. Will use local cache if available, or fall back if API returns 401.\n'
    );
  }

  const bookNames = await loadBookNames();
  const cache = await loadCache();
  await fs.mkdir(OUT_DIR, { recursive: true });

  const builtIndexEntries = new Map();
  let builtCount = 0;

  for (const seed of seeds) {
    const stats = { cacheHits: 0, apiCalls: 0, addedLines: 0 };
    process.stdout.write(`Building ${seed.id}... `);
    try {
      const course = await buildCourse(seed, opts, cache, bookNames, stats);
      if (stats.apiCalls > 0) {
        await saveCache(cache);
      }
      await fs.writeFile(
        path.join(OUT_DIR, `${course.id}.json`),
        JSON.stringify(course, null, 2),
        'utf8'
      );
      builtIndexEntries.set(course.id, {
        id: course.id,
        title: course.title,
        eco: course.eco,
        side: course.side,
        category: course.category,
        description: course.description,
        previewFen: course.previewFen,
        previewLastMove: course.previewLastMove,
        linesCount: course.linesCount,
      });
      builtCount += 1;
      const counts = course.sections.map((s) => `${s.id}:${s.lines.length}`).join(' ');
      process.stdout.write(
        `${course.linesCount} lines (+${stats.addedLines} new) [${counts}]\n`
      );
    } catch (err) {
      if (stats.apiCalls > 0) {
        await saveCache(cache);
      }
      process.stdout.write(`failed (${err.message || err})\n`);
    }
  }

  await syncIndexOrder(allSeeds, builtIndexEntries);
  process.stdout.write(`Done! Updated ${builtCount} opening courses in public/openings-db/\n`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});