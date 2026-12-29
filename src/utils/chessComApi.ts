import { tr } from '../i18n/locales';
import type {
  AccountRatings,
  GameResult,
  LinkedAccount,
  TimeClass,
  UserGameEntry,
} from '../types/profile';
import { openingFromEcoUrl } from './profileFormat';
import {
  countPlyFromPgn,
  extractPgnHeader,
  extractPgnResult,
  formatChessComTimeControl,
  isValidUsername,
  normalizeTimeClass,
  normalizeUsername,
  resolvePlayerOutcome,
} from './profileNormalize';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://localhost:4000';
const PROXY_BASE = `${API_BASE}/api/chesscom`;
const DIRECT_BASE = 'https://api.chess.com/pub';

export interface ChessComProfileResponse {
  avatar?: string;
  player_id?: number;
  username?: string;
  name?: string;
  title?: string;
  url?: string;
}

export interface ChessComStatsResponse {
  chess_bullet?: { last?: { rating?: number } };
  chess_blitz?: { last?: { rating?: number } };
  chess_rapid?: { last?: { rating?: number } };
  chess_daily?: { last?: { rating?: number } };
}

export interface ChessComMonthlyArchiveResponse {
  games?: ChessComGameJson[];
}

export interface ChessComArchivesResponse {
  archives?: string[];
}

export interface ChessComGameJson {
  url?: string;
  uuid?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  accuracies?: { white?: number; black?: number };
  white?: {
    rating?: number;
    result?: string;
    username?: string;
    accuracy?: number;
  };
  black?: {
    rating?: number;
    result?: string;
    username?: string;
    accuracy?: number;
  };
}

export interface ChessComArchiveMonth {
  year: number;
  month: number;
}

export interface ChessComGamesPage {
  games: UserGameEntry[];
  nextArchive: ChessComArchiveMonth | null;
}

function parseErrorCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const code = (payload as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function chessComUsername(rawUsername: string): string {
  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username)) {
    throw new Error(tr('Invalid Chess.com username.'));
  }
  return username;
}

async function fetchChessComJson(
  path: string,
  username: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<unknown> {
  let proxyResponse: Response | null = null;
  const proxyUrl = forceRefresh
    ? `${PROXY_BASE}${path}${path.includes('?') ? '&' : '?'}refresh=1`
    : `${PROXY_BASE}${path}`;

  try {
    proxyResponse = await fetch(proxyUrl, {
      signal,
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    proxyResponse = null;
  }

  if (proxyResponse) {
    if (proxyResponse.ok) {
      try {
        return await proxyResponse.json();
      } catch {
        proxyResponse = null;
      }
    } else {
      let proxyCode: string | undefined;
      try {
        proxyCode = parseErrorCode(await proxyResponse.clone().json());
      } catch {
        proxyCode = undefined;
      }

      if (proxyCode === 'not_found') {
        throw new Error(tr('User "{user}" not found on Chess.com.', { user: username }));
      }
      if (proxyCode === 'rate_limit' || proxyResponse.status === 429) {
        throw new Error(tr('Chess.com rate limit reached. Wait a minute and try again.'));
      }
      if (proxyResponse.status === 400) {
        throw new Error(tr('Invalid Chess.com username.'));
      }
    }
  }

  let directResponse: Response;
  try {
    directResponse = await fetch(`${DIRECT_BASE}${path}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error(tr('Could not reach Chess.com. Check your connection and try again.'));
  }

  if (directResponse.status === 404) {
    throw new Error(tr('User "{user}" not found on Chess.com.', { user: username }));
  }
  if (directResponse.status === 429) {
    throw new Error(tr('Chess.com rate limit reached. Wait a minute and try again.'));
  }
  if (!directResponse.ok) {
    throw new Error(
      tr('Could not load data from Chess.com ({status}).', { status: directResponse.status })
    );
  }

  try {
    return await directResponse.json();
  } catch {
    throw new Error(
      tr('Could not load data from Chess.com ({status}).', { status: directResponse.status })
    );
  }
}

function ratingFromStats(
  stats: ChessComStatsResponse,
  key: keyof ChessComStatsResponse
): number | undefined {
  const value = stats[key]?.last?.rating;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : undefined;
}

export async function fetchChessComProfile(
  rawUsername: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<LinkedAccount> {
  const username = chessComUsername(rawUsername);
  const encoded = encodeURIComponent(username);
  const [profile, stats] = await Promise.all([
    fetchChessComJson(
      `/player/${encoded}`,
      username,
      signal,
      forceRefresh
    ) as Promise<ChessComProfileResponse>,
    fetchChessComJson(
      `/player/${encoded}/stats`,
      username,
      signal,
      forceRefresh
    ) as Promise<ChessComStatsResponse>,
  ]);

  const resolvedName = profile.username?.trim() || username;
  const displayName = profile.name?.trim() || resolvedName;
  const now = Date.now();
  const ratings: AccountRatings = {
    bullet: ratingFromStats(stats, 'chess_bullet'),
    blitz: ratingFromStats(stats, 'chess_blitz'),
    rapid: ratingFromStats(stats, 'chess_rapid'),
    daily: ratingFromStats(stats, 'chess_daily'),
  };

  return {
    platform: 'chesscom',
    username: resolvedName,
    displayName,
    avatarUrl: profile.avatar?.trim() || undefined,
    title: profile.title?.trim() || undefined,
    profileUrl: profile.url?.trim() || `https://www.chess.com/member/${encodeURIComponent(resolvedName)}`,
    ratings,
    linkedAt: now,
    lastSyncedAt: now,
  };
}

export interface ChessComPublicProfile {
  username: string;
  name?: string;
  title?: string;
  avatar?: string;
  country?: string;
  location?: string;
  followers?: number;
  joined?: number;
  lastOnline?: number;
  status?: string;
  isStreamer?: boolean;
  twitchUrl?: string;
  fide?: number;
  ratings: AccountRatings;
  tactics?: number;
  record?: { win: number; loss: number; draw: number };
  url: string;
}

interface ChessComStatsWithRecord extends ChessComStatsResponse {
  chess_bullet?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
  chess_blitz?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
  chess_rapid?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
  chess_daily?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
  tactics?: { highest?: { rating?: number }; last?: { rating?: number } };
  fide?: number;
}

export async function fetchChessComPublicProfile(
  rawUsername: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<ChessComPublicProfile | null> {
  try {
    const username = chessComUsername(rawUsername);
    const encoded = encodeURIComponent(username);

    const [profile, stats] = await Promise.all([
      fetchChessComJson(`/player/${encoded}`, username, signal, forceRefresh) as Promise<
        ChessComPublicProfile & {
          followers?: number;
          follower_count?: number;
          joined?: number;
          last_online?: number;
          twitch_url?: string;
        }
      >,
      (
        fetchChessComJson(
          `/player/${encoded}/stats`,
          username,
          signal,
          forceRefresh
        ) as Promise<ChessComStatsWithRecord>
      ).catch(() => null),
    ]);

    const ratings: AccountRatings = stats
      ? {
          bullet: ratingFromStats(stats, 'chess_bullet'),
          blitz: ratingFromStats(stats, 'chess_blitz'),
          rapid: ratingFromStats(stats, 'chess_rapid'),
          daily: ratingFromStats(stats, 'chess_daily'),
        }
      : {};

    let record: { win: number; loss: number; draw: number } | undefined;
    if (stats) {
      let win = 0;
      let loss = 0;
      let draw = 0;
      for (const key of ['chess_bullet', 'chess_blitz', 'chess_rapid', 'chess_daily'] as const) {
        const rec = stats[key]?.record;
        if (rec) {
          win += rec.win ?? 0;
          loss += rec.loss ?? 0;
          draw += rec.draw ?? 0;
        }
      }
      if (win + loss + draw > 0) {
        record = { win, loss, draw };
      }
    }

    const countryUrl = profile.country;
    const countryCode = countryUrl?.includes('/')
      ? countryUrl.split('/').filter(Boolean).pop()
      : countryUrl;

    return {
      username: profile.username ?? username,
      name: profile.name,
      title: profile.title,
      avatar: profile.avatar,
      country: countryCode,
      location: profile.location,
      followers: profile.followers ?? profile.follower_count,
      joined: profile.joined,
      lastOnline: profile.last_online,
      status: profile.status,
      isStreamer: profile.isStreamer,
      twitchUrl: profile.twitch_url,
      fide: typeof profile.fide === 'number' && profile.fide > 0 ? profile.fide : stats?.fide,
      ratings,
      tactics: stats?.tactics?.highest?.rating ?? stats?.tactics?.last?.rating,
      record,
      url: profile.url ?? `https://www.chess.com/member/${encodeURIComponent(username)}`,
    };
  } catch {
    return null;
  }
}

function resolveChessComResult(raw: ChessComGameJson, pgn: string): GameResult | null {
  const whiteResult = raw.white?.result?.trim().toLowerCase();
  const blackResult = raw.black?.result?.trim().toLowerCase();
  if (whiteResult === 'win') return '1-0';
  if (blackResult === 'win') return '0-1';
  if (whiteResult || blackResult) {
    const drawResults = new Set([
      'agreed',
      'repetition',
      'stalemate',
      'insufficient',
      '50move',
      'timevsneed',
      'abandoned',
    ]);
    if (
      (whiteResult && drawResults.has(whiteResult)) ||
      (blackResult && drawResults.has(blackResult))
    ) {
      return '1/2-1/2';
    }
  }
  const pgnResult = extractPgnResult(pgn);
  return pgnResult === '*' ? null : pgnResult;
}

function chessComGameId(raw: ChessComGameJson): string {
  const urlId = raw.url?.match(/(\d+)\/?$/)?.[1];
  if (urlId) return urlId;
  if (raw.uuid?.trim()) return raw.uuid.trim();
  if (typeof raw.end_time === 'number') return String(raw.end_time);
  return '';
}

function normalizeChessComGame(
  raw: ChessComGameJson,
  accountUsername: string
): UserGameEntry | null {
  if (raw.rules && raw.rules !== 'chess') return null;
  const pgn = typeof raw.pgn === 'string' ? raw.pgn.trim() : '';
  if (!pgn) return null;
  if (!raw.white?.username || !raw.black?.username) return null;

  const result = resolveChessComResult(raw, pgn);
  if (!result) return null;

  const id = chessComGameId(raw);
  if (!id) return null;

  const white = raw.white.username.trim();
  const black = raw.black.username.trim();
  const username = accountUsername.toLowerCase();
  const whiteName = white.toLowerCase();
  const blackName = black.toLowerCase();
  const playerSide: 'w' | 'b' = blackName === username && whiteName !== username ? 'b' : 'w';

  const rawEco = raw.eco?.trim();
  const pgnEco = extractPgnHeader(pgn, 'ECO');
  const eco =
    rawEco && /^[A-E]\d{2}$/i.test(rawEco)
      ? rawEco.toUpperCase()
      : pgnEco && /^[A-E]\d{2}$/i.test(pgnEco)
        ? pgnEco.toUpperCase()
        : undefined;

  const opening =
    extractPgnHeader(pgn, 'Opening') ||
    openingFromEcoUrl(extractPgnHeader(pgn, 'ECOUrl')) ||
    (rawEco?.startsWith('http') ? openingFromEcoUrl(rawEco) : undefined);

  const whiteRating = raw.white.rating;
  const blackRating = raw.black.rating;
  const whiteAccuracy =
    typeof raw.accuracies?.white === 'number'
      ? raw.accuracies.white
      : typeof raw.white.accuracy === 'number'
        ? raw.white.accuracy
        : undefined;
  const blackAccuracy =
    typeof raw.accuracies?.black === 'number'
      ? raw.accuracies.black
      : typeof raw.black.accuracy === 'number'
        ? raw.black.accuracy
        : undefined;

  const timeClass: TimeClass = normalizeTimeClass(raw.time_class);

  return {
    uid: `chesscom:${id}`,
    platform: 'chesscom',
    id,
    url: raw.url?.trim() || `https://www.chess.com/game/live/${encodeURIComponent(id)}`,
    playedAt: typeof raw.end_time === 'number' ? raw.end_time * 1000 : 0,
    timeClass,
    timeControl: formatChessComTimeControl(raw.time_control),
    white,
    black,
    whiteElo:
      typeof whiteRating === 'number' && whiteRating > 0 ? String(Math.round(whiteRating)) : undefined,
    blackElo:
      typeof blackRating === 'number' && blackRating > 0 ? String(Math.round(blackRating)) : undefined,
    result,
    playerSide,
    playerOutcome: resolvePlayerOutcome(result, playerSide),
    eco,
    opening,
    pgn,
    plyCount: countPlyFromPgn(pgn),
    platformAccuracy:
      whiteAccuracy !== undefined || blackAccuracy !== undefined
        ? { white: whiteAccuracy, black: blackAccuracy }
        : undefined,
    accuracySource:
      whiteAccuracy !== undefined || blackAccuracy !== undefined ? 'platform' : undefined,
  };
}

export function parseArchiveMonth(url: string): ChessComArchiveMonth | null {
  const match = url.match(/\/games\/(\d{4})\/(\d{2})\/?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  return { year, month };
}

function compareArchiveMonths(a: ChessComArchiveMonth, b: ChessComArchiveMonth): number {
  return a.year !== b.year ? a.year - b.year : a.month - b.month;
}

function findStartArchiveIndex(
  archives: ChessComArchiveMonth[],
  startArchive?: ChessComArchiveMonth
): number {
  if (archives.length === 0) return -1;
  if (!startArchive) return archives.length - 1;
  for (let i = archives.length - 1; i >= 0; i -= 1) {
    if (compareArchiveMonths(archives[i], startArchive) <= 0) return i;
  }
  return -1;
}

export interface ChessComGamesPageOptions {
  limit?: number;
  startArchive?: ChessComArchiveMonth;
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

export async function fetchChessComGamesPage(
  rawUsername: string,
  options: ChessComGamesPageOptions = {}
): Promise<ChessComGamesPage> {
  const username = chessComUsername(rawUsername);
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 30)));
  const encoded = encodeURIComponent(username);
  const { startArchive, signal, forceRefresh = false } = options;

  const archivesPayload = (await fetchChessComJson(
    `/player/${encoded}/games/archives`,
    username,
    signal,
    forceRefresh
  )) as ChessComArchivesResponse;
  const archives = (Array.isArray(archivesPayload.archives) ? archivesPayload.archives : [])
    .map(parseArchiveMonth)
    .filter((item): item is ChessComArchiveMonth => item !== null);
  if (archives.length === 0) return { games: [], nextArchive: null };

  const startIndex = findStartArchiveIndex(archives, startArchive);
  if (startIndex < 0) return { games: [], nextArchive: null };

  const games: UserGameEntry[] = [];
  let loadedIndex = startIndex;

  for (let i = startIndex; i >= 0; i -= 1) {
    const month = archives[i];
    const monthKey = `${month.year}/${String(month.month).padStart(2, '0')}`;
    const payload = (await fetchChessComJson(
      `/player/${encoded}/games/${monthKey}`,
      username,
      signal,
      forceRefresh
    )) as ChessComMonthlyArchiveResponse;
    const rawGames = Array.isArray(payload.games) ? payload.games : [];
    const normalized = rawGames
      .map((raw) => normalizeChessComGame(raw, username))
      .filter((item): item is UserGameEntry => item !== null)
      .sort((a, b) => b.playedAt - a.playedAt);
    games.push(...normalized);
    loadedIndex = i;
    if (games.length >= limit) break;
  }

  const nextArchive = loadedIndex > 0 ? archives[loadedIndex - 1] : null;
  return { games, nextArchive };
}

export interface ChessComHeadToHeadPage {
  games: UserGameEntry[];
  nextArchive: ChessComArchiveMonth | null;
  scannedArchives: number;
}

export async function fetchChessComGamesVsOpponent(
  rawUsername: string,
  rawOpponent: string,
  options: {
    startArchive?: ChessComArchiveMonth;
    maxArchives?: number;
    signal?: AbortSignal;
    forceRefresh?: boolean;
  } = {}
): Promise<ChessComHeadToHeadPage> {
  const username = chessComUsername(rawUsername);
  const opponent = normalizeUsername(rawOpponent).toLowerCase();
  const maxArchives = Math.max(1, Math.min(24, options.maxArchives ?? 12));
  const encoded = encodeURIComponent(username);
  const { startArchive, signal, forceRefresh = false } = options;

  const archivesPayload = (await fetchChessComJson(
    `/player/${encoded}/games/archives`,
    username,
    signal,
    forceRefresh
  )) as ChessComArchivesResponse;

  const archives = (Array.isArray(archivesPayload.archives) ? archivesPayload.archives : [])
    .map(parseArchiveMonth)
    .filter((item): item is ChessComArchiveMonth => item !== null);

  if (archives.length === 0) {
    return { games: [], nextArchive: null, scannedArchives: 0 };
  }

  const startIndex = findStartArchiveIndex(archives, startArchive);
  if (startIndex < 0) {
    return { games: [], nextArchive: null, scannedArchives: 0 };
  }

  const matches: UserGameEntry[] = [];
  let scannedArchives = 0;
  let loadedIndex = startIndex;

  for (let i = startIndex; i >= 0 && scannedArchives < maxArchives; i -= 1) {
    const month = archives[i];
    const monthKey = `${month.year}/${String(month.month).padStart(2, '0')}`;
    const payload = (await fetchChessComJson(
      `/player/${encoded}/games/${monthKey}`,
      username,
      signal,
      forceRefresh
    )) as ChessComMonthlyArchiveResponse;
    const rawGames = Array.isArray(payload.games) ? payload.games : [];
    const normalized = rawGames
      .map((raw) => normalizeChessComGame(raw, username))
      .filter((item): item is UserGameEntry => {
        if (!item) return false;
        const oppName = item.playerSide === 'w' ? item.black : item.white;
        return oppName.toLowerCase() === opponent;
      })
      .sort((a, b) => b.playedAt - a.playedAt);

    matches.push(...normalized);
    scannedArchives += 1;
    loadedIndex = i;
  }

  const nextArchive = loadedIndex > 0 ? archives[loadedIndex - 1] : null;
  return { games: matches, nextArchive, scannedArchives };
}
