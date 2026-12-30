import type { ChessPuzzle, PuzzleBucketId, PuzzleDifficultyId } from '../types/chess';
import { tr } from '../i18n/locales';

export const PUZZLE_DIFFICULTIES: Array<{ id: PuzzleDifficultyId; label: string; range: string }> = [
  { id: 'adaptive', label: 'Adaptive', range: 'Your rating' },
  { id: '0600', label: 'Beginner', range: '400–999' },
  { id: '1000', label: 'Casual', range: '1000–1399' },
  { id: '1400', label: 'Club', range: '1400–1799' },
  { id: '1800', label: 'Advanced', range: '1800–2199' },
  { id: '2200', label: 'Master', range: '2200+' },
];

export const PUZZLE_THEMES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All themes' },
  { id: 'mateIn1', label: 'Mate in 1' },
  { id: 'mateIn2', label: 'Mate in 2' },
  { id: 'mateIn3', label: 'Mate in 3' },
  { id: 'fork', label: 'Fork' },
  { id: 'pin', label: 'Pin' },
  { id: 'skewer', label: 'Skewer' },
  { id: 'discoveredAttack', label: 'Discovered attack' },
  { id: 'sacrifice', label: 'Sacrifice' },
  { id: 'deflection', label: 'Deflection' },
  { id: 'backRankMate', label: 'Back rank mate' },
  { id: 'endgame', label: 'Endgame' },
  { id: 'crushing', label: 'Crushing' },
];

const THEME_LABELS: Record<string, string> = {
  mate: 'Checkmate',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered attack',
  doubleCheck: 'Double check',
  sacrifice: 'Sacrifice',
  deflection: 'Deflection',
  attraction: 'Attraction',
  clearance: 'Clearance',
  interference: 'Interference',
  trappedPiece: 'Trapped piece',
  hangingPiece: 'Hanging piece',
  backRankMate: 'Back rank mate',
  smotheredMate: 'Smothered mate',
  endgame: 'Endgame',
  middlegame: 'Middlegame',
  opening: 'Opening',
  short: 'Short',
  long: 'Long',
  veryLong: 'Very long',
  oneMove: 'One move',
  crushing: 'Crushing',
  advantage: 'Advantage',
  equality: 'Equality',
  promotion: 'Promotion',
  underPromotion: 'Underpromotion',
  enPassant: 'En passant',
  castling: 'Castling',
  zugzwang: 'Zugzwang',
  quietMove: 'Quiet move',
  xRayAttack: 'X-Ray attack',
  kingsideAttack: 'Kingside attack',
  queensideAttack: 'Queenside attack',
};

const bucketCache = new Map<PuzzleBucketId, ChessPuzzle[]>();
const pendingLoads = new Map<PuzzleBucketId, Promise<ChessPuzzle[]>>();

export function ratingToBucket(rating: number): PuzzleBucketId {
  if (rating < 1000) return '0600';
  if (rating < 1400) return '1000';
  if (rating < 1800) return '1400';
  if (rating < 2200) return '1800';
  return '2200';
}

export function resolveBucket(difficulty: PuzzleDifficultyId, userRating: number): PuzzleBucketId {
  return difficulty === 'adaptive' ? ratingToBucket(userRating) : difficulty;
}

export function formatThemeLabel(theme: string): string {
  if (THEME_LABELS[theme]) return tr(THEME_LABELS[theme]);
  const fallback = theme.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
  return tr(fallback);
}

export async function loadPuzzleBucket(bucket: PuzzleBucketId): Promise<ChessPuzzle[]> {
  const cached = bucketCache.get(bucket);
  if (cached) return cached;

  const inflight = pendingLoads.get(bucket);
  if (inflight) return inflight;

  const promise = (async () => {
    const res = await fetch(`/puzzles/${bucket}.tsv`);
    if (!res.ok) {
      throw new Error(tr('Failed to load puzzle bucket {bucket}', { bucket }));
    }
    const text = await res.text();
    if (text.trimStart().startsWith('<')) {
      throw new Error(tr('Invalid puzzle data for bucket {bucket}', { bucket }));
    }

    const parsed: ChessPuzzle[] = [];
    const lines = text.split(/\r?\n/);

    for (const line of lines) {
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 5) continue;
      const id = parts[0].trim();
      const fen = parts[1].trim();
      const moves = parts[2].trim().split(/\s+/).filter(Boolean);
      const rating = parseInt(parts[3], 10);
      const themes = parts[4].trim().split(/\s+/).filter(Boolean);
      if (!id || !fen || moves.length < 2 || Number.isNaN(rating)) continue;
      parsed.push({ id, fen, moves, rating, themes });
    }

    bucketCache.set(bucket, parsed);
    return parsed;
  })();

  pendingLoads.set(bucket, promise);
  try {
    return await promise;
  } finally {
    pendingLoads.delete(bucket);
  }
}

export async function pickNextPuzzle(params: {
  difficulty: PuzzleDifficultyId;
  userRating: number;
  theme: string;
  excludeIds: string[];
}): Promise<ChessPuzzle | null> {
  const bucket = resolveBucket(params.difficulty, params.userRating);
  const all = await loadPuzzleBucket(bucket);
  if (all.length === 0) return null;

  const excluded = new Set(params.excludeIds);
  const themeFiltered =
    params.theme === 'all' ? all : all.filter((p) => p.themes.includes(params.theme));
  const basePool = themeFiltered.length > 0 ? themeFiltered : all;

  const freshPool = basePool.filter((p) => !excluded.has(p.id));
  const candidatePool = freshPool.length > 0 ? freshPool : basePool;

  if (params.difficulty === 'adaptive') {
    const tight = candidatePool.filter((p) => Math.abs(p.rating - params.userRating) <= 120);
    if (tight.length > 0) {
      return tight[Math.floor(Math.random() * tight.length)];
    }
    const wide = candidatePool.filter((p) => Math.abs(p.rating - params.userRating) <= 250);
    if (wide.length > 0) {
      return wide[Math.floor(Math.random() * wide.length)];
    }
  }

  return candidatePool[Math.floor(Math.random() * candidatePool.length)];
}

export function calculateNewPuzzleRating(
  playerRating: number,
  puzzleRating: number,
  solved: boolean
): number {
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400));
  const k = 28;
  const delta = Math.round(k * ((solved ? 1 : 0) - expected));
  const adjustedDelta = solved ? Math.max(4, delta) : Math.min(-4, delta);
  return Math.max(400, Math.min(3200, playerRating + adjustedDelta));
}