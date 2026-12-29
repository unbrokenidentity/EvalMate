import { Chess } from 'chess.js';

export function safeChess(fen?: string | null): Chess {
  if (fen) {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }
  return new Chess();
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function countFenPieces(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}
