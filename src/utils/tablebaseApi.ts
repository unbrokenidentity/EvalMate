import { Chess } from 'chess.js';
import type { EnginePvLine, EvalInfo } from '../types/chess';
import { normalizeScoreToWhite } from '../engine/uci';

export type TablebaseCategory =
  | 'win'
  | 'maybe-win'
  | 'cursed-win'
  | 'draw'
  | 'blessed-loss'
  | 'maybe-loss'
  | 'loss'
  | 'unknown';

export interface TablebaseMove {
  uci: string;
  san: string;
  category: TablebaseCategory;
  dtz: number | null;
  dtm: number | null;
  zeroing: boolean;
  checkmate: boolean;
  stalemate: boolean;
}

export interface TablebaseResult {
  category: TablebaseCategory;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  insufficientMaterial: boolean;
  moves: TablebaseMove[];
}

interface RawTablebaseMove {
  uci?: string;
  san?: string;
  category?: string;
  dtz?: number | null;
  dtm?: number | null;
  zeroing?: boolean;
  checkmate?: boolean;
  stalemate?: boolean;
}

interface RawTablebaseResponse {
  category?: string;
  dtz?: number | null;
  dtm?: number | null;
  checkmate?: boolean;
  stalemate?: boolean;
  insufficient_material?: boolean;
  moves?: RawTablebaseMove[];
}

const tbCache = new Map<string, TablebaseResult>();
const MAX_CACHE = 200;
let cooldownUntil = 0;

function normalizeCategory(raw?: string): TablebaseCategory {
  switch (raw) {
    case 'win':
    case 'syzygy-win':
      return 'win';
    case 'maybe-win':
      return 'maybe-win';
    case 'cursed-win':
      return 'cursed-win';
    case 'draw':
      return 'draw';
    case 'blessed-loss':
      return 'blessed-loss';
    case 'maybe-loss':
      return 'maybe-loss';
    case 'loss':
    case 'syzygy-loss':
      return 'loss';
    default:
      return 'unknown';
  }
}

/**
 * In Lichess Tablebase API, each move's category is evaluated from the OPPONENT's
 * side after that move is played. Inverting it gives the mover's perspective.
 */
export function invertTablebaseCategory(cat: TablebaseCategory): TablebaseCategory {
  switch (cat) {
    case 'win':
      return 'loss';
    case 'maybe-win':
      return 'maybe-loss';
    case 'cursed-win':
      return 'blessed-loss';
    case 'blessed-loss':
      return 'cursed-win';
    case 'maybe-loss':
      return 'maybe-win';
    case 'loss':
      return 'win';
    default:
      return cat;
  }
}

export async function fetchTablebaseData(
  fen: string,
  signal?: AbortSignal
): Promise<TablebaseResult | null> {
  const cached = tbCache.get(fen);
  if (cached) return cached;
  if (Date.now() < cooldownUntil) return null;

  try {
    const res = await fetch(
      `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`,
      {
        headers: { Accept: 'application/json' },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(4000)])
          : AbortSignal.timeout(4000),
      }
    );

    if (res.status === 429) {
      cooldownUntil = Date.now() + 60_000;
      return null;
    }
    if (!res.ok) return null;

    const data = (await res.json()) as RawTablebaseResponse;
    const moves: TablebaseMove[] = [];

    if (Array.isArray(data.moves)) {
      let sanFallbackChess: Chess | null = null;
      for (const raw of data.moves) {
        if (!raw.uci) continue;
        let san = raw.san ?? '';
        if (!san) {
          try {
            sanFallbackChess = sanFallbackChess ?? new Chess(fen);
            const mv = sanFallbackChess.move({
              from: raw.uci.slice(0, 2),
              to: raw.uci.slice(2, 4),
              promotion: (raw.uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
            });
            san = mv.san;
            sanFallbackChess.undo();
          } catch {
            san = raw.uci;
          }
        }
        moves.push({
          uci: raw.uci,
          san,
          category: normalizeCategory(raw.category),
          dtz: typeof raw.dtz === 'number' ? raw.dtz : null,
          dtm: typeof raw.dtm === 'number' ? raw.dtm : null,
          zeroing: Boolean(raw.zeroing),
          checkmate: Boolean(raw.checkmate),
          stalemate: Boolean(raw.stalemate),
        });
      }
    }

    const result: TablebaseResult = {
      category: normalizeCategory(data.category),
      dtz: typeof data.dtz === 'number' ? data.dtz : null,
      dtm: typeof data.dtm === 'number' ? data.dtm : null,
      checkmate: Boolean(data.checkmate),
      stalemate: Boolean(data.stalemate),
      insufficientMaterial: Boolean(data.insufficient_material),
      moves,
    };

    if (tbCache.size >= MAX_CACHE) {
      const oldest = tbCache.keys().next().value;
      if (oldest !== undefined) tbCache.delete(oldest);
    }
    tbCache.set(fen, result);
    return result;
  } catch {
    return null;
  }
}

function evalFromCategory(
  category: TablebaseCategory,
  dtz: number | null,
  dtm: number | null
): EvalInfo {
  if (typeof dtm === 'number' && dtm !== 0) {
    const matePlies = Math.max(1, Math.ceil(Math.abs(dtm) / 2));
    return { type: 'mate', value: dtm > 0 ? matePlies : -matePlies };
  }
  if (category === 'win' || category === 'maybe-win') return { type: 'cp', value: 300 };
  if (category === 'cursed-win') return { type: 'cp', value: 80 };
  if (category === 'blessed-loss') return { type: 'cp', value: -80 };
  if (category === 'loss' || category === 'maybe-loss') return { type: 'cp', value: -300 };
  if (typeof dtz === 'number' && dtz !== 0) {
    return { type: 'cp', value: dtz > 0 ? 100 : -100 };
  }
  return { type: 'cp', value: 0 };
}

export function tablebaseToPvLines(fen: string, data: TablebaseResult): EnginePvLine[] {
  if (data.moves.length > 0) {
    const lines: EnginePvLine[] = [];
    const limit = Math.min(5, data.moves.length);
    for (let i = 0; i < limit; i++) {
      const mv = data.moves[i];
      let evalInfo: EvalInfo;
      if (mv.checkmate) {
        evalInfo = { type: 'mate', value: 1 };
      } else if (mv.stalemate) {
        evalInfo = { type: 'cp', value: 0 };
      } else {
        const oppEval = evalFromCategory(mv.category, mv.dtz, mv.dtm);
        evalInfo = { ...oppEval, value: -oppEval.value };
      }
      lines.push({
        multipv: lines.length + 1,
        depth: 99,
        evalInfo: normalizeScoreToWhite(evalInfo, fen),
        pv: [mv.uci],
      });
    }
    if (lines.length > 0) return lines;
  }

  if (data.checkmate) {
    return [
      { multipv: 1, depth: 99, evalInfo: normalizeScoreToWhite({ type: 'mate', value: -1 }, fen), pv: [] },
    ];
  }
  if (data.stalemate || data.insufficientMaterial) {
    return [{ multipv: 1, depth: 99, evalInfo: { type: 'cp', value: 0 }, pv: [] }];
  }
  if (data.category !== 'unknown') {
    const evalInfo = evalFromCategory(data.category, data.dtz, data.dtm);
    return [{ multipv: 1, depth: 99, evalInfo: normalizeScoreToWhite(evalInfo, fen), pv: [] }];
  }
  return [];
}