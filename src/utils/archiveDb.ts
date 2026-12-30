import { tr } from '../i18n/locales';
import type {
  ArchiveCacheStatus,
  ArchiveGameEntry,
  ArchiveIndexPayload,
  ArchiveOutcome,
  ArchivePlayerMeta,
  ArchiveTournamentMeta,
  ArchiveTournamentsIndexPayload,
} from '../types/archive';

const ARCHIVE_BASE_URL =
  (import.meta.env.VITE_ARCHIVE_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'https://evalmate-archive.nyclwas1.workers.dev';

const DB_NAME = 'evalmate-archive-db';
const DB_VERSION = 1;
const STORE_NAME = 'players';
const MAX_AUTO_CACHED_PLAYERS = 10;

interface StoredPlayerArchive {
  id: string;
  rawTsv: string;
  cachedAt: number;
  pinned: boolean;
  sizeBytes: number;
  gamesCount?: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let indexCache: ArchivePlayerMeta[] | null = null;
let tournamentsIndexCache: ArchiveTournamentMeta[] | null = null;
const parsedGamesMemoryCache = new Map<string, ArchiveGameEntry[]>();

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error(tr('IndexedDB is not available')));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error(tr('Failed to open Archive IndexedDB')));
    };
  });

  return dbPromise;
}

async function getStoredPlayer(playerId: string): Promise<StoredPlayerArchive | null> {
  try {
    const db = await openDb();
    return await new Promise<StoredPlayerArchive | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(playerId);
      req.onsuccess = () => resolve((req.result as StoredPlayerArchive | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function getAllStoredPlayers(): Promise<StoredPlayerArchive[]> {
  try {
    const db = await openDb();
    return await new Promise<StoredPlayerArchive[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredPlayerArchive[] | undefined) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function putStoredPlayer(record: StoredPlayerArchive): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error(tr('Transaction aborted')));
    });

    // Evict oldest unpinned auto-cached entries
    const all = await getAllStoredPlayers();
    const autoCached = all
      .filter((item) => !item.pinned)
      .sort((a, b) => b.cachedAt - a.cachedAt);

    if (autoCached.length > MAX_AUTO_CACHED_PLAYERS) {
      const toDelete = autoCached.slice(MAX_AUTO_CACHED_PLAYERS);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const item of toDelete) {
          store.delete(item.id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  } catch {
    // Ignore quota or private-mode IndexedDB errors
  }
}

export async function getArchiveCacheStatus(): Promise<ArchiveCacheStatus> {
  const all = await getAllStoredPlayers();
  const cachedIds = new Set<string>();
  const pinnedIds = new Set<string>();
  for (const item of all) {
    cachedIds.add(item.id);
    if (item.pinned) pinnedIds.add(item.id);
  }
  return { cachedIds, pinnedIds };
}

export async function loadArchiveIndex(): Promise<ArchivePlayerMeta[]> {
  if (indexCache) return indexCache;

  try {
    const remoteRes = await fetch(`${ARCHIVE_BASE_URL}/players-index.json`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(5000),
    });
    if (remoteRes.ok) {
      const data = (await remoteRes.json()) as ArchiveIndexPayload;
      if (Array.isArray(data.players) && data.players.length > 0) {
        indexCache = data.players;
        return indexCache;
      }
    }
  } catch {
  }

  const res = await fetch('/archive/players-index.json');
  if (!res.ok) {
    throw new Error(
      tr('Failed to load archive index ({status}).', { status: res.status })
    );
  }
  const data = (await res.json()) as ArchiveIndexPayload;
  indexCache = Array.isArray(data.players) ? data.players : [];
  return indexCache;
}

export async function loadTournamentsIndex(): Promise<ArchiveTournamentMeta[]> {
  if (tournamentsIndexCache) return tournamentsIndexCache;

  try {
    const remoteRes = await fetch(`${ARCHIVE_BASE_URL}/tournaments-index.json`, {
      signal: AbortSignal.timeout(20_000),
    });
    if (remoteRes.ok) {
      const data = (await remoteRes.json()) as ArchiveTournamentsIndexPayload;
      if (Array.isArray(data.tournaments) && data.tournaments.length > 0) {
        tournamentsIndexCache = data.tournaments;
        return tournamentsIndexCache;
      }
    }
  } catch {
  }

  try {
    const localRes = await fetch('/archive/tournaments-index.json');
    if (localRes.ok) {
      const data = (await localRes.json()) as ArchiveTournamentsIndexPayload;
      if (Array.isArray(data.tournaments) && data.tournaments.length > 0) {
        tournamentsIndexCache = data.tournaments;
        return tournamentsIndexCache;
      }
    }
  } catch {
  }

  return [];
}

export function getTournamentCoverUrl(cover?: string): string | null {
  if (!cover) return null;
  if (/^https?:\/\//i.test(cover)) return cover;
  return `${ARCHIVE_BASE_URL}/${cover.replace(/^\/+/, '')}`;
}

export function matchesTournamentGame(
  game: ArchiveGameEntry,
  tournament: ArchiveTournamentMeta
): boolean {
  if (tournament.roundIds && tournament.roundIds.length > 0) {
    for (const roundId of tournament.roundIds) {
      if (game.id.startsWith(`lb_${roundId}_`)) {
        return true;
      }
    }
  }

  const gameEvent = game.event.trim().toLowerCase();
  if (!gameEvent) return false;
  const matchesName = tournament.eventNames.some(
    (name) => name.trim().toLowerCase() === gameEvent
  );
  if (!matchesName) return false;

  if (tournament.year !== null && game.year !== null) {
    const fromYear = tournament.dateFrom?.match(/^(\d{4})/)?.[1];
    const toYear = tournament.dateTo?.match(/^(\d{4})/)?.[1];
    const minY = fromYear ? Math.min(tournament.year, parseInt(fromYear, 10)) : tournament.year;
    const maxY = toYear ? Math.max(tournament.year, parseInt(toYear, 10)) : tournament.year;
    return game.year >= minY && game.year <= maxY;
  }
  return true;
}

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

function normalizeName(value: string): string {
  const decomposed = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  let out = '';
  for (const ch of decomposed) {
    const latin = CYRILLIC_TO_LATIN[ch];
    if (latin !== undefined) out += latin;
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function phoneticTokenKey(token: string, jAsKh: boolean): string {
  let s = token;
  if (jAsKh) s = s.replace(/j/g, 'kh');
  s = s
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'k')
    .replace(/ch/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/w/g, 'v');
  if (!jAsKh) s = s.replace(/j/g, 'i');
  s = s.replace(/ie/g, 'e').replace(/h/g, '');
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

function tokenKeys(token: string): string[] {
  return Array.from(
    new Set([token, phoneticTokenKey(token, false), phoneticTokenKey(token, true)])
  ).filter(Boolean);
}

const playerNameTokensCache = new WeakMap<ArchivePlayerMeta, string[][]>();

function getPlayerNameTokens(player: ArchivePlayerMeta): string[][] {
  const cached = playerNameTokensCache.get(player);
  if (cached) return cached;

  const rawNames: string[] = [];
  for (const value of Object.values(player.name ?? {})) {
    if (typeof value === 'string' && value.trim()) rawNames.push(value);
  }
  if (Array.isArray(player.aliases)) {
    for (const alias of player.aliases) {
      if (typeof alias === 'string' && alias.trim()) rawNames.push(alias);
    }
  }
  if (player.id) rawNames.push(player.id);

  const entries = rawNames
    .map((name) => normalizeName(name).split(' ').filter((token) => token.length >= 2))
    .filter((tokens) => tokens.length > 0);

  playerNameTokensCache.set(player, entries);
  return entries;
}

function detectPlayerSide(
  white: string,
  black: string,
  player: ArchivePlayerMeta
): 'w' | 'b' | null {
  const candidates = getPlayerNameTokens(player);
  if (candidates.length === 0) return null;

  const scoreSide = (rawSide: string): number => {
    const sideTokens = normalizeName(rawSide)
      .split(' ')
      .filter((token) => token.length >= 2);
    if (sideTokens.length === 0) return 0;
    const sideKeys = sideTokens.map(tokenKeys);

    let bestScore = 0;
    for (const candidate of candidates) {
      let matched = 0;
      let firstMatched = false;
      let surnameMatched = false;

      for (let i = 0; i < candidate.length; i++) {
        const keys = tokenKeys(candidate[i]);
        const found = sideKeys.some((sideKey) => keys.some((key) => sideKey.includes(key)));
        if (!found) continue;
        matched += 1;
        if (i === 0) firstMatched = true;
        if (i > 0 || candidate.length === 1) surnameMatched = true;
      }

      if (matched === 0) continue;
      let score = matched * 2;
      if (firstMatched) score += 1;
      if (surnameMatched && candidate.length > 1) {
        const initial = candidate[0][0];
        if (sideTokens.some((token) => token[0] === initial)) score += 1;
      }
      if (score > bestScore) bestScore = score;
    }
    return bestScore;
  };

  const sw = scoreSide(white);
  const sb = scoreSide(black);
  if (sw > sb && sw > 0) return 'w';
  if (sb > sw && sb > 0) return 'b';
  return null;
}

function resolveOutcome(result: string, side: 'w' | 'b' | null): ArchiveOutcome | null {
  if (result === '1/2-1/2') return 'draw';
  if (!side) return null;
  if (result === '1-0') return side === 'w' ? 'win' : 'loss';
  if (result === '0-1') return side === 'b' ? 'win' : 'loss';
  return null;
}

export function parsePlayerTsv(rawTsv: string, player: ArchivePlayerMeta): ArchiveGameEntry[] {
  const lines = rawTsv.split(/\r?\n/);
  const games: ArchiveGameEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split('\t');
    if (cols.length < 12) continue;

    const [
      id,
      white,
      black,
      whiteElo,
      blackElo,
      result,
      date,
      event,
      eco,
      opening,
      plyCountStr,
      moves,
    ] = cols;

    const yearMatch = date.match(/^(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    const plyCount = parseInt(plyCountStr, 10) || 0;
    const playerSide = detectPlayerSide(white, black, player);
    const playerOutcome = resolveOutcome(result, playerSide);

    games.push({
      id,
      white,
      black,
      whiteElo,
      blackElo,
      result,
      date,
      year: year && !Number.isNaN(year) ? year : null,
      event,
      eco,
      opening,
      plyCount,
      moves,
      playerSide,
      playerOutcome,
    });
  }

  return games;
}

async function fetchRawPlayerTsv(
  player: ArchivePlayerMeta,
  signal?: AbortSignal
): Promise<{ rawTsv: string; fromRemote: boolean; preservePinned: boolean }> {
  if (player.bundled) {
    const res = await fetch(`/archive/players/${encodeURIComponent(player.id)}.tsv`, { signal });
    if (!res.ok) {
      throw new Error(
        tr('Failed to load bundled archive ({status}).', { status: res.status })
      );
    }
    const text = await res.text();
    if (text.trimStart().startsWith('<')) {
      throw new Error(tr('Invalid archive file'));
    }
    return { rawTsv: text, fromRemote: false, preservePinned: false };
  }

  const stored = await getStoredPlayer(player.id);
  const isStale =
    stored !== null &&
    stored.gamesCount !== undefined &&
    stored.gamesCount < player.gamesCount;
  if (stored && !isStale) {
    return { rawTsv: stored.rawTsv, fromRemote: false, preservePinned: stored.pinned };
  }

  try {
    const res = await fetch(
      `${ARCHIVE_BASE_URL}/players/${encodeURIComponent(player.id)}.tsv?v=${player.gamesCount}`,
      { signal }
    );
    if (!res.ok) {
      throw new Error(
        tr('Failed to fetch player games ({status}).', { status: res.status })
      );
    }
    const text = await res.text();
    if (text.trimStart().startsWith('<')) {
      throw new Error(tr('Invalid remote archive response'));
    }
    return { rawTsv: text, fromRemote: true, preservePinned: Boolean(stored?.pinned) };
  } catch (err) {
    if (stored) {
      return { rawTsv: stored.rawTsv, fromRemote: false, preservePinned: stored.pinned };
    }
    throw err;
  }
}

export async function loadPlayerGames(
  player: ArchivePlayerMeta,
  signal?: AbortSignal
): Promise<ArchiveGameEntry[]> {
  const mem = parsedGamesMemoryCache.get(player.id);
  if (mem) return mem;

  const { rawTsv, fromRemote, preservePinned } = await fetchRawPlayerTsv(player, signal);
  const parsed = parsePlayerTsv(rawTsv, player);
  parsedGamesMemoryCache.set(player.id, parsed);

  if (fromRemote) {
    await putStoredPlayer({
      id: player.id,
      rawTsv,
      cachedAt: Date.now(),
      pinned: preservePinned,
      sizeBytes: new Blob([rawTsv]).size,
      gamesCount: player.gamesCount,
    });
  }

  return parsed;
}

export async function downloadPlayerOffline(player: ArchivePlayerMeta): Promise<void> {
  if (player.bundled) return;

  const { rawTsv } = await fetchRawPlayerTsv(player);
  const parsed = parsePlayerTsv(rawTsv, player);
  parsedGamesMemoryCache.set(player.id, parsed);

  await putStoredPlayer({
    id: player.id,
    rawTsv,
    cachedAt: Date.now(),
    pinned: true,
    sizeBytes: new Blob([rawTsv]).size,
    gamesCount: player.gamesCount,
  });
}

export async function removePlayerOffline(playerId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(playerId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

function escapeHeader(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function buildArchiveGamePgn(game: ArchiveGameEntry): string {
  const headers: Array<[string, string]> = [
    ['Event', game.event || '?'],
    ['Date', game.date || '????.??.??'],
    ['White', game.white || 'White'],
    ['Black', game.black || 'Black'],
    ['Result', game.result || '*'],
  ];

  if (game.whiteElo) headers.push(['WhiteElo', game.whiteElo]);
  if (game.blackElo) headers.push(['BlackElo', game.blackElo]);
  if (game.eco) headers.push(['ECO', game.eco]);
  if (game.opening) headers.push(['Opening', game.opening]);

  const headerBlock = headers.map(([k, v]) => `[${k} "${escapeHeader(v)}"]`).join('\n');
  const trimmedMoves = game.moves.trim();
  const hasResultEnd = /(?:1-0|0-1|1\/2-1\/2|\*)\s*$/.test(trimmedMoves);
  const moveBody = hasResultEnd ? trimmedMoves : `${trimmedMoves} ${game.result || '*'}`;

  return `${headerBlock}\n\n${moveBody}\n`;
}