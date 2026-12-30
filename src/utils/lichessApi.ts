import type { GameResult, LinkedAccount, TimeClass, UserGameEntry } from '../types/profile';
import { tr } from '../i18n/locales';
import { getSavedLichessToken } from './explorerApi';
import type { RatingSeries } from './playerInsights';
import {
  countPlyFromPgn,
  extractPgnHeader,
  formatClockLabel,
  normalizePgnResult,
  normalizeTimeClass,
  normalizeUsername,
  resolvePlayerOutcome,
} from './profileNormalize';

export interface LichessStudySummary {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface ParsedLichessStudyInput {
  studyId: string;
  chapterId?: string;
}

const LICHESS_REQUEST_TIMEOUT_MS = 12_000;

function withRequestTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(LICHESS_REQUEST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

let requestChain: Promise<unknown> = Promise.resolve();

function enqueueLichessRequest<T>(task: () => Promise<T>): Promise<T> {
  const run = requestChain.then(task, task);
  requestChain = run.catch(() => undefined);
  return run;
}

export function parseLichessStudyInput(input: string): ParsedLichessStudyInput | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // match full url
  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?/i
  );
  if (urlMatch) {
    return {
      studyId: urlMatch[1],
      chapterId: urlMatch[2],
    };
  }

  // match raw 8 char study id
  if (/^[A-Za-z0-9]{8}$/.test(trimmed)) {
    return { studyId: trimmed };
  }

  return null;
}

export function getLichessStudyUrl(studyId: string, chapterId?: string): string {
  if (chapterId && !chapterId.startsWith('ch-')) {
    return `https://lichess.org/study/${studyId}/${chapterId}`;
  }
  return `https://lichess.org/study/${studyId}`;
}

export async function fetchLichessStudyPgn(
  studyId: string,
  signal?: AbortSignal
): Promise<string> {
  return enqueueLichessRequest(async () => {
    const params = new URLSearchParams({
      clocks: 'false',
      comments: 'true',
      variations: 'true',
      orientation: 'true',
    });

    const url = `https://lichess.org/api/study/${encodeURIComponent(studyId)}.pgn?${params.toString()}`;
    const res = await fetch(url, { signal: withRequestTimeout(signal) });

    if (res.status === 404) {
      throw new Error(tr('Study not found or it is private on Lichess.'));
    }
    if (res.status === 429) {
      throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
    }
    if (!res.ok) {
      throw new Error(tr('Lichess API error ({status}).', { status: res.status }));
    }

    const text = await res.text();
    if (!text.trim() || text.trimStart().startsWith('<')) {
      throw new Error(tr('Received empty or invalid PGN from Lichess.'));
    }
    return text;
  });
}

export async function fetchLichessStudiesByUser(
  username: string,
  signal?: AbortSignal
): Promise<LichessStudySummary[]> {
  const cleanUser = username.trim().replace(/^@/, '');
  if (!cleanUser) return [];

  return enqueueLichessRequest(async () => {
    const url = `https://lichess.org/api/study/by/${encodeURIComponent(cleanUser)}`;
    const res = await fetch(url, {
      signal: withRequestTimeout(signal),
      headers: { Accept: 'application/x-ndjson' },
    });

    if (res.status === 404) {
      throw new Error(tr('User "{user}" not found on Lichess.', { user: cleanUser }));
    }
    if (res.status === 429) {
      throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
    }
    if (!res.ok) {
      throw new Error(
        tr('Could not load studies for "{user}" ({status}).', {
          user: cleanUser,
          status: res.status,
        })
      );
    }

    const text = await res.text();
    const list: LichessStudySummary[] = [];

    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed) as Partial<LichessStudySummary>;
        if (typeof obj.id === 'string' && typeof obj.name === 'string') {
          list.push({
            id: obj.id,
            name: obj.name,
            createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
            updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
          });
        }
      } catch {
        // skip malformed ndjson line
      }
    }

    return list;
  });
}

interface LichessPerf {
  rating?: number;
}

interface LichessUserResponse {
  id?: string;
  username?: string;
  title?: string;
  perfs?: Record<string, LichessPerf | undefined>;
  profile?: { bio?: string };
  count?: { all?: number };
}

interface LichessGameUser {
  name?: string;
  id?: string;
}

interface LichessGamePlayer {
  user?: LichessGameUser;
  rating?: number;
  aiLevel?: number;
}

interface LichessGameJson {
  id?: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  status?: string;
  winner?: 'white' | 'black';
  variant?: string;
  players?: {
    white?: LichessGamePlayer;
    black?: LichessGamePlayer;
  };
  opening?: {
    eco?: string;
    name?: string;
  };
  moves?: string;
  pgn?: string;
  clock?: {
    initial?: number;
    increment?: number;
    daysPerTurn?: number;
  };
  lastFen?: string;
}

function perfRating(perfs: LichessUserResponse['perfs'], key: string): number | undefined {
  const rating = perfs?.[key]?.rating;
  return typeof rating === 'number' && rating > 0 ? Math.round(rating) : undefined;
}

function lichessPlayerName(player: LichessGamePlayer | undefined): string {
  if (player?.user?.name) return player.user.name;
  if (typeof player?.aiLevel === 'number') {
    return tr('Stockfish level {level}', { level: player.aiLevel });
  }
  return tr('Anonymous');
}

function lichessEraDate(ms?: number): string {
  if (!ms) return '????.??.??';
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

function buildLichessFallbackPgn(params: {
  raw: LichessGameJson;
  white: string;
  black: string;
  result: GameResult;
}): string {
  const { raw, white, black, result } = params;
  const headers: Array<[string, string]> = [
    ['Event', 'Lichess game'],
    ['Site', `https://lichess.org/${raw.id ?? ''}`],
    ['Date', lichessEraDate(raw.lastMoveAt ?? raw.createdAt)],
    ['White', white],
    ['Black', black],
    ['Result', result],
  ];
  if (raw.opening?.eco) headers.push(['ECO', raw.opening.eco]);
  if (raw.opening?.name) headers.push(['Opening', raw.opening.name]);
  const headerBlock = headers
    .map(([key, value]) => `[${key} "${value.replace(/"/g, '\\"')}"]`)
    .join('\n');
  const moves = raw.moves?.trim() ?? '';
  return `${headerBlock}\n\n${moves ? `${moves} ${result}` : result}\n`;
}

function resolveLichessResult(raw: LichessGameJson, pgn: string): GameResult | null {
  if (raw.status === 'aborted' || raw.status === 'noStart' || raw.status === 'started') return null;
  if (raw.winner === 'white') return '1-0';
  if (raw.winner === 'black') return '0-1';
  if (
    raw.status === 'draw' ||
    raw.status === 'stalemate' ||
    raw.status === 'threefoldRepetition' ||
    raw.status === 'fiftyMoveRule' ||
    raw.status === 'insufficientMaterial'
  ) {
    return '1/2-1/2';
  }
  return normalizePgnResult(extractPgnHeader(pgn, 'Result'));
}

function normalizeLichessTimeControl(raw: LichessGameJson): string {
  const clock = raw.clock;
  if (!clock) return '';
  if (typeof clock.daysPerTurn === 'number' && clock.daysPerTurn > 0) {
    return `${clock.daysPerTurn}d`;
  }
  if (typeof clock.initial !== 'number') return '';
  return formatClockLabel(clock.initial, clock.increment ?? 0);
}

function normalizeLichessGame(raw: LichessGameJson, accountUsername: string): UserGameEntry | null {
  if (!raw.id) return null;
  if (raw.variant && raw.variant !== 'standard') return null;

  const whitePlayer = raw.players?.white;
  const blackPlayer = raw.players?.black;
  const white = lichessPlayerName(whitePlayer);
  const black = lichessPlayerName(blackPlayer);

  const draftPgn = raw.pgn?.trim() || '';
  const draftResult = resolveLichessResult(raw, draftPgn);
  if (!draftResult || draftResult === '*') return null;

  const pgn = draftPgn || buildLichessFallbackPgn({ raw, white, black, result: draftResult });
  if ([...pgn.matchAll(new RegExp(draftResult === '1/2-1/2' ? '1/2-1/2' : draftResult, 'g'))].length === 0) {
    return null;
  }

  const username = accountUsername.toLowerCase();
  const whiteId = (whitePlayer?.user?.id ?? whitePlayer?.user?.name ?? white).toLowerCase();
  const blackId = (blackPlayer?.user?.id ?? blackPlayer?.user?.name ?? black).toLowerCase();
  const playerSide: 'w' | 'b' = blackId === username && whiteId !== username ? 'b' : 'w';

  const playedAt = raw.lastMoveAt ?? raw.createdAt ?? 0;
  const eco = raw.opening?.eco?.trim() || extractPgnHeader(pgn, 'ECO');
  const opening = raw.opening?.name?.trim() || extractPgnHeader(pgn, 'Opening');
  const timeClass: TimeClass = normalizeTimeClass(raw.speed);
  const plyCount = raw.moves
    ? raw.moves.trim().split(/\s+/).filter(Boolean).length
    : countPlyFromPgn(pgn);

  return {
    uid: `lichess:${raw.id}`,
    platform: 'lichess',
    id: raw.id,
    url: `https://lichess.org/${raw.id}`,
    playedAt,
    timeClass,
    timeControl: normalizeLichessTimeControl(raw),
    white,
    black,
    whiteElo:
      typeof whitePlayer?.rating === 'number' && whitePlayer.rating > 0
        ? String(Math.round(whitePlayer.rating))
        : undefined,
    blackElo:
      typeof blackPlayer?.rating === 'number' && blackPlayer.rating > 0
        ? String(Math.round(blackPlayer.rating))
        : undefined,
    result: draftResult,
    playerSide,
    playerOutcome: resolvePlayerOutcome(draftResult, playerSide),
    eco,
    opening,
    pgn,
    plyCount,
    finalFen: raw.lastFen?.trim() || undefined,
  };
}

export interface LichessAutocompleteResult {
  username: string;
  title?: string;
  online: boolean;
  patrons?: boolean;
}

interface LichessAutocompleteResponse {
  result: LichessAutocompleteResult[];
}

export async function fetchLichessPlayerAutocomplete(
  term: string,
  signal?: AbortSignal
): Promise<LichessAutocompleteResult[]> {
  if (!term || term.length < 2) return [];
  return enqueueLichessRequest(async () => {
    const url = `https://lichess.org/api/player/autocomplete?term=${encodeURIComponent(term)}&object=true`;
    const res = await fetch(url, { signal: withRequestTimeout(signal) });

    if (res.status === 429) {
      throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
    }
    if (!res.ok) {
      throw new Error(tr('Lichess API error ({status}).', { status: res.status }));
    }

    const data = (await res.json()) as LichessAutocompleteResponse | string[];
    const results: LichessAutocompleteResult[] = Array.isArray(data)
      ? data.map((username) => ({ username, online: false }))
      : (data.result ?? []).map((r) => ({
          username: r.username,
          title: r.title,
          online: Boolean(r.online),
          patrons: r.patrons,
        }));
    return results;
  });
}

export interface LichessFullProfile {
  username: string;
  id: string;
  title?: string;
  bio?: string;
  firstName?: string;
  lastName?: string;
  location?: string;
  country?: string;
  fideRating?: number;
  online: boolean;
  createdAt: number;
  seenAt: number;
  perfs: Record<string, { rating?: number; prog?: number; games?: number }>;
  links?: string[];
  count?: { all: number; win: number; loss: number; draw: number };
}

export async function fetchLichessFullProfile(
  rawUsername: string,
  signal?: AbortSignal
): Promise<LichessFullProfile> {
  const username = normalizeUsername(rawUsername);
  const url = `https://lichess.org/api/user/${encodeURIComponent(username)}?profile=true`;
  const res = await fetch(url, { signal: withRequestTimeout(signal) });

  if (res.status === 404) {
    throw new Error(tr('User "{user}" not found on Lichess.', { user: username }));
  }
  if (res.status === 429) {
    throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
  }
  if (!res.ok) {
    throw new Error(tr('Could not load Lichess profile ({status}).', { status: res.status }));
  }

  const data = (await res.json()) as LichessFullProfile & {
    profile?: LichessFullProfile;
  };

  const profile = data.profile ?? data;
  const resolvedName = data.username?.trim() || data.id?.trim() || username;

  return {
    username: resolvedName,
    id: data.id ?? resolvedName,
    title: data.title?.trim() || undefined,
    bio: profile.bio?.trim() || undefined,
    firstName: profile.firstName?.trim() || undefined,
    lastName: profile.lastName?.trim() || undefined,
    location: profile.location?.trim() || undefined,
    country: profile.country?.trim() || undefined,
    fideRating: typeof profile.fideRating === 'number' ? profile.fideRating : undefined,
    online: Boolean(data.online),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
    seenAt: typeof data.seenAt === 'number' ? data.seenAt : 0,
    perfs: data.perfs ?? {},
    links: data.links,
    count: data.count,
  };
}

export async function fetchLichessUserProfile(
  rawUsername: string,
  signal?: AbortSignal
): Promise<LinkedAccount> {
  const username = normalizeUsername(rawUsername);
  const url = `https://lichess.org/api/user/${encodeURIComponent(username)}`;
  const res = await fetch(url, { signal: withRequestTimeout(signal) });

  if (res.status === 404) {
    throw new Error(tr('User "{user}" not found on Lichess.', { user: username }));
  }
  if (res.status === 429) {
    throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
  }
  if (!res.ok) {
    throw new Error(tr('Could not load Lichess profile ({status}).', { status: res.status }));
  }

  const data = (await res.json()) as LichessUserResponse;
  const resolvedName = data.username?.trim() || data.id?.trim() || username;
  const now = Date.now();

  return {
    platform: 'lichess',
    username: resolvedName,
    displayName: resolvedName,
    title: data.title?.trim() || undefined,
    bio: data.profile?.bio?.trim() || undefined,
    profileUrl: `https://lichess.org/@/${encodeURIComponent(resolvedName)}`,
    ratings: {
      bullet: perfRating(data.perfs, 'bullet'),
      blitz: perfRating(data.perfs, 'blitz'),
      rapid: perfRating(data.perfs, 'rapid'),
      classical: perfRating(data.perfs, 'classical'),
      daily: perfRating(data.perfs, 'correspondence'),
    },
    totalGames: typeof data.count?.all === 'number' ? data.count.all : undefined,
    linkedAt: now,
    lastSyncedAt: now,
  };
}

export interface LichessGamesOptions {
  max?: number;
  until?: number;
  since?: number;
  vs?: string;
  signal?: AbortSignal;
  onBatch?: (games: UserGameEntry[]) => void;
}

export async function fetchLichessUserGames(
  rawUsername: string,
  options: LichessGamesOptions = {}
): Promise<UserGameEntry[]> {
  const username = normalizeUsername(rawUsername);
  const max = Math.min(500, Math.max(1, Math.floor(options.max ?? 30)));
  const { until, since, vs, signal, onBatch } = options;

  const params = new URLSearchParams({
    max: String(max),
    moves: 'true',
    opening: 'true',
    clocks: 'false',
    evals: 'false',
    pgnInJson: 'false',
    lastFen: 'true',
  });
  if (typeof until === 'number' && Number.isFinite(until)) {
    params.set('until', String(Math.max(0, Math.floor(until))));
  }
  if (typeof since === 'number' && Number.isFinite(since)) {
    params.set('since', String(Math.max(0, Math.floor(since))));
  }

  const cleanVs = vs?.trim();
  if (cleanVs) {
    params.set('vs', normalizeUsername(cleanVs));
  }

  const token = getSavedLichessToken();
  const headers: Record<string, string> = { Accept: 'application/x-ndjson' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(
    username
  )}?${params.toString()}`;
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000),
    headers,
  });

  if (res.status === 404) {
    throw new Error(tr('User "{user}" not found on Lichess.', { user: username }));
  }
  if (res.status === 429) {
    throw new Error(tr('Lichess rate limit reached. Wait a few seconds and try again.'));
  }
  if (!res.ok) {
    throw new Error(tr('Could not load Lichess games ({status}).', { status: res.status }));
  }

  const games: UserGameEntry[] = [];
  const parseLine = (line: string): UserGameEntry | null => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('<')) {
      throw new Error(tr('Received invalid data from Lichess.'));
    }
    try {
      const raw = JSON.parse(trimmed) as LichessGameJson;
      return normalizeLichessGame(raw, username);
    } catch {
      return null;
    }
  };

  if (!res.body) {
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      const entry = parseLine(line);
      if (entry) games.push(entry);
    }
    if (games.length > 0) onBatch?.(games);
    return games;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let pendingBatch: UserGameEntry[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = buffer.slice(0, nlIdx);
      buffer = buffer.slice(nlIdx + 1);
      const entry = parseLine(line);
      if (entry) {
        games.push(entry);
        pendingBatch.push(entry);
      }
      nlIdx = buffer.indexOf('\n');
    }
    if (pendingBatch.length >= 5) {
      onBatch?.(pendingBatch);
      pendingBatch = [];
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    const entry = parseLine(buffer);
    if (entry) {
      games.push(entry);
      pendingBatch.push(entry);
    }
  }
  if (pendingBatch.length > 0) {
    onBatch?.(pendingBatch);
  }

  return games;
}

const PERF_NAME_TO_TIMECLASS: Record<string, TimeClass> = {
  Bullet: 'bullet',
  Blitz: 'blitz',
  Rapid: 'rapid',
  Classical: 'classical',
  Correspondence: 'daily',
};

export async function fetchLichessRatingHistory(
  rawUsername: string,
  signal?: AbortSignal
): Promise<Partial<Record<TimeClass, RatingSeries>>> {
  const username = normalizeUsername(rawUsername);
  const res = await fetch(
    `https://lichess.org/api/user/${encodeURIComponent(username)}/rating-history`,
    { signal: withRequestTimeout(signal) }
  );
  if (!res.ok) return {};

  const list = (await res.json()) as Array<{
    name?: string;
    points?: Array<[number, number, number, number]>;
  }>;
  if (!Array.isArray(list)) return {};

  const out: Partial<Record<TimeClass, RatingSeries>> = {};
  for (const item of list) {
    const tc = item.name ? PERF_NAME_TO_TIMECLASS[item.name] : undefined;
    if (!tc || !Array.isArray(item.points) || item.points.length < 2) continue;

    const rawPoints = item.points;
    const step = rawPoints.length > 160 ? Math.ceil(rawPoints.length / 160) : 1;
    const sampled = rawPoints.filter(
      (_, idx) => idx === 0 || idx === rawPoints.length - 1 || idx % step === 0
    );

    let min = Infinity;
    let max = -Infinity;
    const points = sampled.map(([y, m, d, elo], idx) => {
      if (elo < min) min = elo;
      if (elo > max) max = elo;
      return {
        uid: `rh-${tc}-${idx}`,
        elo,
        playedAt: Date.UTC(y, m, d),
        outcome: 'draw' as const,
        opponent: '',
      };
    });

    out[tc] = {
      timeClass: tc,
      points,
      current: points[points.length - 1].elo,
      peak: max,
      min,
      max,
      delta: points[points.length - 1].elo - points[0].elo,
    };
  }
  return out;
}
