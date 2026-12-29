import type { GameResult, PlayerOutcome, TimeClass, UserGameEntry } from '../types/profile';
import { resolveOpeningMeta } from './profileFormat';

export interface SideInsight {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  avgAccuracy: number | null;
}

export interface TimeControlInsight {
  timeClass: TimeClass;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  latestElo: number | null;
}

export interface OpeningInsight {
  key: string;
  name: string;
  eco: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  sharePct: number;
  avgAccuracy: number | null;
}

export interface RatingPoint {
  uid: string;
  elo: number;
  playedAt: number;
  outcome: PlayerOutcome;
  opponent: string;
}

export interface RatingSeries {
  timeClass: TimeClass;
  points: RatingPoint[];
  current: number;
  peak: number;
  min: number;
  max: number;
  delta: number;
}

export interface GameLengthInsight {
  id: 'short' | 'medium' | 'long';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
}

export interface RecentFormItem {
  uid: string;
  outcome: PlayerOutcome;
  opponent: string;
  opening: string;
  playedAt: number;
  result: GameResult;
}

export interface PhaseAccuracySummary {
  opening: { accuracy: number | null; moves: number };
  middlegame: { accuracy: number | null; moves: number };
  endgame: { accuracy: number | null; moves: number };
  reviewedGames: number;
}

export interface PlayerInsights {
  totalGames: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  avgMoves: number;
  longestWinStreak: number;
  overallAccuracy: number | null;
  accuracyCount: number;
  white: SideInsight;
  black: SideInsight;
  byTimeControl: TimeControlInsight[];
  byLength: GameLengthInsight[];
  ratingSeriesByTimeClass: Partial<Record<TimeClass, RatingSeries>>;
  defaultRatingTimeClass: TimeClass | null;
  recentForm: RecentFormItem[];
  openingsAll: OpeningInsight[];
  openingsWhite: OpeningInsight[];
  openingsBlack: OpeningInsight[];
  favoriteWhite: OpeningInsight | null;
  favoriteBlack: OpeningInsight | null;
  bestWhite: OpeningInsight | null;
  bestBlack: OpeningInsight | null;
  worstWhite: OpeningInsight | null;
  worstBlack: OpeningInsight | null;
}

interface SideAccumulator {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  accSum: number;
  accCount: number;
}

interface OpeningAccumulator {
  key: string;
  name: string;
  ecoCounts: Map<string, number>;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  accSum: number;
  accCount: number;
}

const TIME_CLASS_ORDER: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'daily', 'other'];

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function makeSideAcc(): SideAccumulator {
  return { games: 0, wins: 0, draws: 0, losses: 0, accSum: 0, accCount: 0 };
}

function finalizeSide(acc: SideAccumulator): SideInsight {
  return {
    games: acc.games,
    wins: acc.wins,
    draws: acc.draws,
    losses: acc.losses,
    winRate: pct(acc.wins, acc.games),
    drawRate: pct(acc.draws, acc.games),
    lossRate: pct(acc.losses, acc.games),
    avgAccuracy: acc.accCount > 0 ? Math.round((acc.accSum / acc.accCount) * 10) / 10 : null,
  };
}

function extractBaseOpeningName(eco?: string, rawOpening?: string): { name: string; eco: string } | null {
  const meta = resolveOpeningMeta(eco, rawOpening);
  const full = meta.opening;
  if (!full && !meta.eco) return null;
  const base = full ? full.split(':')[0].split(',')[0].trim() : meta.eco;
  if (!base) return null;
  return { name: base, eco: meta.eco };
}

function recordOpening(
  map: Map<string, OpeningAccumulator>,
  name: string,
  eco: string,
  outcome: PlayerOutcome,
  accuracy: number | null
): void {
  const key = name.toLowerCase();
  let item = map.get(key);
  if (!item) {
    item = {
      key,
      name,
      ecoCounts: new Map(),
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      accSum: 0,
      accCount: 0,
    };
    map.set(key, item);
  }
  item.games += 1;
  if (outcome === 'win') item.wins += 1;
  else if (outcome === 'draw') item.draws += 1;
  else item.losses += 1;
  if (eco) {
    item.ecoCounts.set(eco, (item.ecoCounts.get(eco) ?? 0) + 1);
  }
  if (accuracy !== null) {
    item.accSum += accuracy;
    item.accCount += 1;
  }
}

function finalizeOpenings(map: Map<string, OpeningAccumulator>, totalForSide: number): OpeningInsight[] {
  const out: OpeningInsight[] = [];
  for (const acc of map.values()) {
    let bestEco = '';
    let bestEcoCount = -1;
    for (const [code, count] of acc.ecoCounts.entries()) {
      if (count > bestEcoCount) {
        bestEco = code;
        bestEcoCount = count;
      }
    }
    out.push({
      key: acc.key,
      name: acc.name,
      eco: bestEco,
      games: acc.games,
      wins: acc.wins,
      draws: acc.draws,
      losses: acc.losses,
      winRate: pct(acc.wins, acc.games),
      drawRate: pct(acc.draws, acc.games),
      lossRate: pct(acc.losses, acc.games),
      sharePct: pct(acc.games, totalForSide),
      avgAccuracy: acc.accCount > 0 ? Math.round((acc.accSum / acc.accCount) * 10) / 10 : null,
    });
  }
  out.sort((a, b) => b.games - a.games || b.winRate - a.winRate);
  return out;
}

function pickBestOpening(list: OpeningInsight[]): OpeningInsight | null {
  if (list.length === 0) return null;
  const minSample = list.some((item) => item.games >= 3) ? 3 : list.some((item) => item.games >= 2) ? 2 : 1;
  const pool = list.filter((item) => item.games >= minSample);
  const sorted = [...pool].sort(
    (a, b) => b.winRate - a.winRate || b.games - a.games || (b.avgAccuracy ?? 0) - (a.avgAccuracy ?? 0)
  );
  return sorted[0] ?? null;
}

function pickWorstOpening(list: OpeningInsight[]): OpeningInsight | null {
  if (list.length < 2) return null;
  const minSample = list.some((item) => item.games >= 2) ? 2 : 1;
  const pool = list.filter((item) => item.games >= minSample);
  if (pool.length < 2) return null;
  const sorted = [...pool].sort((a, b) => a.winRate - b.winRate || b.games - a.games);
  return sorted[0] ?? null;
}

export function computePlayerInsights(games: UserGameEntry[]): PlayerInsights {
  const sortedAsc = [...games].sort((a, b) => a.playedAt - b.playedAt);

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let totalMovesSum = 0;
  let movesCount = 0;
  let accSum = 0;
  let accCount = 0;
  let curStreak = 0;
  let longestWinStreak = 0;

  const whiteAcc = makeSideAcc();
  const blackAcc = makeSideAcc();
  const openingsAllMap = new Map<string, OpeningAccumulator>();
  const openingsWhiteMap = new Map<string, OpeningAccumulator>();
  const openingsBlackMap = new Map<string, OpeningAccumulator>();

  const tcMap = new Map<
    TimeClass,
    { games: number; wins: number; draws: number; losses: number; latestElo: number | null; latestAt: number }
  >();
  const ratingMap = new Map<TimeClass, RatingPoint[]>();
  const lengthMap: Record<'short' | 'medium' | 'long', { games: number; wins: number; draws: number; losses: number }> = {
    short: { games: 0, wins: 0, draws: 0, losses: 0 },
    medium: { games: 0, wins: 0, draws: 0, losses: 0 },
    long: { games: 0, wins: 0, draws: 0, losses: 0 },
  };

  for (const g of sortedAsc) {
    if (g.playerOutcome === 'win') {
      wins += 1;
      curStreak += 1;
      if (curStreak > longestWinStreak) longestWinStreak = curStreak;
    } else {
      curStreak = 0;
      if (g.playerOutcome === 'draw') draws += 1;
      else losses += 1;
    }

    const rawAcc =
      g.accuracySource === 'evalmate'
        ? g.playerSide === 'w'
          ? g.platformAccuracy?.white
          : g.platformAccuracy?.black
        : undefined;
    const playerAcc = typeof rawAcc === 'number' && Number.isFinite(rawAcc) ? rawAcc : null;
    if (playerAcc !== null) {
      accSum += playerAcc;
      accCount += 1;
    }

    const sideAcc = g.playerSide === 'w' ? whiteAcc : blackAcc;
    sideAcc.games += 1;
    if (g.playerOutcome === 'win') sideAcc.wins += 1;
    else if (g.playerOutcome === 'draw') sideAcc.draws += 1;
    else sideAcc.losses += 1;
    if (playerAcc !== null) {
      sideAcc.accSum += playerAcc;
      sideAcc.accCount += 1;
    }

    const moves = g.plyCount > 0 ? Math.ceil(g.plyCount / 2) : 0;
    if (moves > 0) {
      totalMovesSum += moves;
      movesCount += 1;
      const bucket = moves <= 20 ? 'short' : moves <= 40 ? 'medium' : 'long';
      const lenEntry = lengthMap[bucket];
      lenEntry.games += 1;
      if (g.playerOutcome === 'win') lenEntry.wins += 1;
      else if (g.playerOutcome === 'draw') lenEntry.draws += 1;
      else lenEntry.losses += 1;
    }

    const rawElo = g.playerSide === 'w' ? g.whiteElo : g.blackElo;
    const elo = rawElo ? parseInt(rawElo, 10) : NaN;
    const validElo = Number.isFinite(elo) && elo > 100 && elo < 4000 ? elo : null;

    let tcEntry = tcMap.get(g.timeClass);
    if (!tcEntry) {
      tcEntry = { games: 0, wins: 0, draws: 0, losses: 0, latestElo: null, latestAt: -1 };
      tcMap.set(g.timeClass, tcEntry);
    }
    tcEntry.games += 1;
    if (g.playerOutcome === 'win') tcEntry.wins += 1;
    else if (g.playerOutcome === 'draw') tcEntry.draws += 1;
    else tcEntry.losses += 1;
    if (validElo !== null && g.playedAt >= tcEntry.latestAt) {
      tcEntry.latestElo = validElo;
      tcEntry.latestAt = g.playedAt;
    }

    if (validElo !== null && g.playedAt > 0) {
      const oppName = g.playerSide === 'w' ? g.black : g.white;
      const list = ratingMap.get(g.timeClass) ?? [];
      list.push({
        uid: g.uid,
        elo: validElo,
        playedAt: g.playedAt,
        outcome: g.playerOutcome,
        opponent: oppName,
      });
      ratingMap.set(g.timeClass, list);
    }

    const openingMeta = extractBaseOpeningName(g.eco, g.opening);
    if (openingMeta) {
      recordOpening(openingsAllMap, openingMeta.name, openingMeta.eco, g.playerOutcome, playerAcc);
      if (g.playerSide === 'w') {
        recordOpening(openingsWhiteMap, openingMeta.name, openingMeta.eco, g.playerOutcome, playerAcc);
      } else {
        recordOpening(openingsBlackMap, openingMeta.name, openingMeta.eco, g.playerOutcome, playerAcc);
      }
    }
  }

  const totalGames = games.length;
  const byTimeControl: TimeControlInsight[] = Array.from(tcMap.entries())
    .map(([timeClass, entry]) => ({
      timeClass,
      games: entry.games,
      wins: entry.wins,
      draws: entry.draws,
      losses: entry.losses,
      winRate: pct(entry.wins, entry.games),
      latestElo: entry.latestElo,
    }))
    .sort((a, b) => b.games - a.games);

  const byLength: GameLengthInsight[] = (['short', 'medium', 'long'] as const).map((id) => {
    const item = lengthMap[id];
    return {
      id,
      games: item.games,
      wins: item.wins,
      draws: item.draws,
      losses: item.losses,
      winRate: pct(item.wins, item.games),
    };
  });

  const ratingSeriesByTimeClass: Partial<Record<TimeClass, RatingSeries>> = {};
  let defaultRatingTimeClass: TimeClass | null = null;
  let bestSeriesLen = 0;

  for (const tc of TIME_CLASS_ORDER) {
    const pts = ratingMap.get(tc);
    if (!pts || pts.length < 2) continue;
    let min = Infinity;
    let max = -Infinity;
    for (const p of pts) {
      if (p.elo < min) min = p.elo;
      if (p.elo > max) max = p.elo;
    }
    const first = pts[0].elo;
    const last = pts[pts.length - 1].elo;
    ratingSeriesByTimeClass[tc] = {
      timeClass: tc,
      points: pts,
      current: last,
      peak: max,
      min,
      max,
      delta: last - first,
    };
    if (pts.length > bestSeriesLen) {
      bestSeriesLen = pts.length;
      defaultRatingTimeClass = tc;
    }
  }

  const recentForm: RecentFormItem[] = sortedAsc.slice(-12).map((g) => {
    const meta = resolveOpeningMeta(g.eco, g.opening);
    return {
      uid: g.uid,
      outcome: g.playerOutcome,
      opponent: g.playerSide === 'w' ? g.black : g.white,
      opening: meta.opening || meta.eco || '',
      playedAt: g.playedAt,
      result: g.result,
    };
  });

  const openingsAll = finalizeOpenings(openingsAllMap, totalGames);
  const openingsWhite = finalizeOpenings(openingsWhiteMap, whiteAcc.games);
  const openingsBlack = finalizeOpenings(openingsBlackMap, blackAcc.games);

  return {
    totalGames,
    wins,
    draws,
    losses,
    winRate: pct(wins, totalGames),
    drawRate: pct(draws, totalGames),
    lossRate: pct(losses, totalGames),
    avgMoves: movesCount > 0 ? Math.round(totalMovesSum / movesCount) : 0,
    longestWinStreak,
    overallAccuracy: accCount > 0 ? Math.round((accSum / accCount) * 10) / 10 : null,
    accuracyCount: accCount,
    white: finalizeSide(whiteAcc),
    black: finalizeSide(blackAcc),
    byTimeControl,
    byLength,
    ratingSeriesByTimeClass,
    defaultRatingTimeClass,
    recentForm,
    openingsAll,
    openingsWhite,
    openingsBlack,
    favoriteWhite: openingsWhite[0] ?? null,
    favoriteBlack: openingsBlack[0] ?? null,
    bestWhite: pickBestOpening(openingsWhite),
    bestBlack: pickBestOpening(openingsBlack),
    worstWhite: pickWorstOpening(openingsWhite),
    worstBlack: pickWorstOpening(openingsBlack),
  };
}