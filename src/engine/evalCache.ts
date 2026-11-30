import { Chess } from 'chess.js';
import type { BestMove, EvalInfo } from '../types/chess';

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
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return { type: 'mate', value: chess.turn() === 'w' ? -1 : 1 };
  }
  if (chess.isStalemate() || chess.isDraw()) {
    return { type: 'cp', value: 0 };
  }
  return null;
}