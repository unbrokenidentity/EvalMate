import { Chess, type Square } from 'chess.js';
import type { Dests, Key } from '@lichess-org/chessground/types';

export interface PendingPremove {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export const MAX_PREMOVES = 50;

const FILES = 'abcdefgh';

function coordsOf(sq: string): { f: number; r: number } {
  return { f: FILES.indexOf(sq[0]), r: parseInt(sq[1], 10) - 1 };
}

function sqOf(f: number, r: number): Key | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Key;
}

export function normalizePremoveTarget(
  chess: Chess,
  from: string,
  to: string,
  playerColor: 'w' | 'b'
): string {
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== 'k' || piece.color !== playerColor) return to;

  const rank = playerColor === 'w' ? '1' : '8';
  const castling = chess.fen().split(' ')[2] ?? '';
  if (from === `e${rank}`) {
    if (to === `h${rank}` && castling.includes(playerColor === 'w' ? 'K' : 'k')) {
      return `g${rank}`;
    }
    if (to === `a${rank}` && castling.includes(playerColor === 'w' ? 'Q' : 'q')) {
      return `c${rank}`;
    }
  }
  return to;
}

export function isPremovePseudoLegal(
  game: Chess,
  from: string,
  rawTo: string,
  playerColor: 'w' | 'b'
): boolean {
  const to = normalizePremoveTarget(game, from, rawTo, playerColor);
  if (from === to) return false;

  const piece = game.get(from as Square);
  if (!piece || piece.color !== playerColor) return false;

  const target = game.get(to as Square);
  if (target && target.type === 'k') return false;

  const { f: ff, r: fr } = coordsOf(from);
  const { f: tf, r: tr } = coordsOf(to);
  if (ff < 0 || fr < 0 || tf < 0 || tr < 0) return false;

  const df = tf - ff;
  const dr = tr - fr;
  const adf = Math.abs(df);
  const adr = Math.abs(dr);

  if (piece.type === 'p') {
    const dir = playerColor === 'w' ? 1 : -1;
    if (df === 0 && dr === dir) return true;
    if (
      df === 0 &&
      dr === 2 * dir &&
      ((playerColor === 'w' && fr === 1) || (playerColor === 'b' && fr === 6))
    ) {
      return true;
    }
    return adf === 1 && dr === dir;
  }
  if (piece.type === 'n') return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
  if (piece.type === 'b') return adf === adr && adf > 0;
  if (piece.type === 'r') return (df === 0 || dr === 0) && adf + adr > 0;
  if (piece.type === 'q') return (adf === adr || df === 0 || dr === 0) && adf + adr > 0;
  if (piece.type === 'k') {
    if (adf <= 1 && adr <= 1) return true;
    const castling = game.fen().split(' ')[2] ?? '';
    if (playerColor === 'w' && from === 'e1') {
      return (to === 'g1' && castling.includes('K')) || (to === 'c1' && castling.includes('Q'));
    }
    if (playerColor === 'b' && from === 'e8') {
      return (to === 'g8' && castling.includes('k')) || (to === 'c8' && castling.includes('q'));
    }
  }
  return false;
}

export function toPremoveDests(chess: Chess, playerColor: 'w' | 'b'): Dests {
  const dests: Dests = new Map();
  const board = chess.board();
  const castling = chess.fen().split(' ')[2] ?? '';

  const kingSqs = new Set<string>();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k') kingSqs.add(p.square);
    }
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== playerColor) continue;

      const { f, r: rank } = coordsOf(p.square);
      const targets: Key[] = [];
      const add = (nf: number, nr: number) => {
        const k = sqOf(nf, nr);
        if (k && !kingSqs.has(k)) targets.push(k);
      };

      if (p.type === 'p') {
        const dir = playerColor === 'w' ? 1 : -1;
        add(f, rank + dir);
        if ((playerColor === 'w' && rank === 1) || (playerColor === 'b' && rank === 6)) {
          add(f, rank + 2 * dir);
        }
        add(f - 1, rank + dir);
        add(f + 1, rank + dir);
      } else if (p.type === 'n') {
        for (const [df, dr] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
          add(f + df, rank + dr);
        }
      } else if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
        const dirs: Array<[number, number]> = [];
        if (p.type === 'b' || p.type === 'q') dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
        if (p.type === 'r' || p.type === 'q') dirs.push([1,0],[-1,0],[0,1],[0,-1]);
        for (const [df, dr] of dirs) {
          for (let step = 1; step < 8; step++) {
            add(f + df * step, rank + dr * step);
          }
        }
      } else if (p.type === 'k') {
        for (let df = -1; df <= 1; df++) {
          for (let dr = -1; dr <= 1; dr++) {
            if (df !== 0 || dr !== 0) add(f + df, rank + dr);
          }
        }
        const homeRank = playerColor === 'w' ? '1' : '8';
        if (p.square === `e${homeRank}`) {
          if (castling.includes(playerColor === 'w' ? 'K' : 'k')) {
            if (!kingSqs.has(`g${homeRank}`)) targets.push(`g${homeRank}` as Key);
            if (!kingSqs.has(`h${homeRank}`)) targets.push(`h${homeRank}` as Key);
          }
          if (castling.includes(playerColor === 'w' ? 'Q' : 'q')) {
            if (!kingSqs.has(`c${homeRank}`)) targets.push(`c${homeRank}` as Key);
            if (!kingSqs.has(`a${homeRank}`)) targets.push(`a${homeRank}` as Key);
          }
        }
      }

      if (targets.length > 0) {
        dests.set(p.square as Key, targets);
      }
    }
  }

  return dests;
}

export function applyPremovesToFen(
  liveFen: string,
  premoves: PendingPremove[],
  playerColor: 'w' | 'b'
): string {
  if (premoves.length === 0) return liveFen;

  try {
    const sim = new Chess(liveFen);
    for (const pm of premoves) {
      const piece = sim.get(pm.from as Square);
      if (!piece || piece.color !== playerColor) break;

      const target = sim.get(pm.to as Square);
      if (target && target.type === 'k') break;

      sim.remove(pm.from as Square);
      const nextType = piece.type === 'p' ? (pm.promotion ?? 'q') : piece.type;
      const isPawnPromoRank =
        piece.type === 'p' &&
        ((playerColor === 'w' && pm.to[1] === '8') || (playerColor === 'b' && pm.to[1] === '1'));

      sim.put(
        { type: isPawnPromoRank ? nextType : piece.type, color: playerColor },
        pm.to as Square
      );

      if (piece.type === 'k') {
        const rank = playerColor === 'w' ? '1' : '8';
        if (pm.from === `e${rank}` && pm.to === `g${rank}`) {
          const rook = sim.get(`h${rank}` as Square);
          if (rook && rook.type === 'r' && rook.color === playerColor) {
            sim.remove(`h${rank}` as Square);
            sim.put({ type: 'r', color: playerColor }, `f${rank}` as Square);
          }
        } else if (pm.from === `e${rank}` && pm.to === `c${rank}`) {
          const rook = sim.get(`a${rank}` as Square);
          if (rook && rook.type === 'r' && rook.color === playerColor) {
            sim.remove(`a${rank}` as Square);
            sim.put({ type: 'r', color: playerColor }, `d${rank}` as Square);
          }
        }
      }
    }
    return sim.fen();
  } catch {
    return liveFen;
  }
}