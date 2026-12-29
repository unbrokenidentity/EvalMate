import type { BestMove, EvalInfo } from '../types/chess';
import { getVariantPositionInfo } from '../utils/chess960';

export interface CachedEval {
  evalInfo: EvalInfo;
  bestMove: BestMove | null;
  secondBestEval: EvalInfo | null;
  pv: string[];
  depth: number;
  hasMultiPv: boolean;
}

export class EvalCache {
  private map = new Map<string, CachedEval>();
  private limit: number;

  constructor(limit = 512) {
    this.limit = limit;
  }

  get(fen: string): CachedEval | undefined {
    return this.map.get(fen);
  }

  set(fen: string, value: CachedEval): void {
    if (this.map.has(fen)) {
      this.map.delete(fen);
    }
    this.map.set(fen, value);

    while (this.map.size > this.limit) {
      const oldestKey = this.map.keys().next().value;
      if (!oldestKey) break;
      this.map.delete(oldestKey);
    }
  }
}

export function getTerminalEval(fen: string): EvalInfo | null {
  const info = getVariantPositionInfo(fen);
  if (!info || !info.isGameOver) return null;
  if (info.inCheck) {
    return { type: 'mate', value: info.turn === 'w' ? -1 : 1 };
  }
  return { type: 'cp', value: 0 };
}
