import { Chess, type Move, type Square } from 'chess.js';
import { createVariantPosition, type PromotionPiece, VariantChess } from './chess960';
import { makeSquare, parseSquare } from 'chessops/util';
import type { Chess as ChessOps } from 'chessops/chess';
import type { BestMove, BotPreset, BotStyle, EvalInfo } from '../types/chess';

export interface CandidateMove {
  depth: number;
  evalInfo: EvalInfo;
  move: BestMove;
}

const INNER_CENTER = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set([
  'c3', 'd3', 'e3', 'f3',
  'c4', 'f4', 'c5', 'f5',
  'c6', 'd6', 'e6', 'f6',
]);

function sqToCoords(sq: string): { file: number; rank: number } {
  return {
    file: 'abcdefgh'.indexOf(sq[0]),
    rank: parseInt(sq[1], 10) - 1,
  };
}

function findKingSquare(chess: Chess, color: 'w' | 'b'): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) return p.square;
    }
  }
  return null;
}

function findKingSquareVariant(pos: ChessOps, color: 'white' | 'black'): string | null {
  const files = 'abcdefgh';
  for (let f = 0; f < 8; f++) {
    for (let r = 1; r <= 8; r++) {
      const sq = parseSquare(files[f] + String(r));
      if (sq === undefined) continue;
      const p = pos.board.get(sq);
      if (p && p.role === 'king' && p.color === color) return makeSquare(sq);
    }
  }
  return null;
}

function variantGameContext(fen: string): {
  turn: 'w' | 'b';
  ownKingSq: string | null;
  enemyKingSq: string | null;
  legalCount: number;
  moveNumber: number;
} | null {
  try {
    const pos = createVariantPosition(fen);
    const turn = pos.turn === 'white' ? 'w' : 'b';
    const opp: 'w' | 'b' = turn === 'w' ? 'b' : 'w';
    const ownKingSq = findKingSquareVariant(pos, turn === 'w' ? 'white' : 'black');
    const enemyKingSq = findKingSquareVariant(pos, opp === 'w' ? 'white' : 'black');
    let legalCount = 0;
    for (const [, targets] of pos.allDests()) legalCount += targets.size();
    const moveNumber = parseInt(fen.split(' ')[5] ?? '1', 10) || 1;
    return { turn, ownKingSq, enemyKingSq, legalCount, moveNumber };
  } catch {
    return null;
  }
}

function evalToBotCp(evalInfo: EvalInfo): number {
  if (evalInfo.type === 'mate') {
    return evalInfo.value > 0
      ? 10000 - evalInfo.value * 100
      : -10000 + Math.abs(evalInfo.value) * 100;
  }
  return evalInfo.value;
}

function scoreMoveByStyle(
  chessBefore: Chess,
  legalMove: Move,
  style: BotStyle,
  ownKingSq: string | null,
  enemyKingSq: string | null
): number {
  const after = new Chess(chessBefore.fen());
  after.move(legalMove);

  const color = chessBefore.turn();
  const forwardSign = color === 'w' ? 1 : -1;
  const fromCoords = sqToCoords(legalMove.from);
  const toCoords = sqToCoords(legalMove.to);
  const rankAdvance = (toCoords.rank - fromCoords.rank) * forwardSign;

  const isCheck = after.inCheck();
  const isCapture = Boolean(legalMove.captured);
  const isPromotion = Boolean(legalMove.promotion);
  const isCastling = legalMove.flags.includes('k') || legalMove.flags.includes('q');
  const isQueenTrade = legalMove.piece === 'q' && legalMove.captured === 'q';
  const backRank = color === 'w' ? 0 : 7;
  const developsMinor =
    (legalMove.piece === 'n' || legalMove.piece === 'b') &&
    fromCoords.rank === backRank &&
    toCoords.rank !== backRank &&
    chessBefore.moveNumber() <= 12;

  let closerToEnemyKing = false;
  let nearEnemyKing = false;
  if (enemyKingSq) {
    const ek = sqToCoords(enemyKingSq);
    const distBefore = Math.max(Math.abs(fromCoords.file - ek.file), Math.abs(fromCoords.rank - ek.rank));
    const distAfter = Math.max(Math.abs(toCoords.file - ek.file), Math.abs(toCoords.rank - ek.rank));
    closerToEnemyKing = distAfter < distBefore;
    nearEnemyKing = Math.abs(toCoords.file - ek.file) <= 2 && distAfter <= 3;
  }

  let weakensOwnKingShield = false;
  if (ownKingSq && legalMove.piece === 'p') {
    const ok = sqToCoords(ownKingSq);
    const kingCastled = ok.file <= 2 || ok.file >= 5;
    if (kingCastled && Math.abs(fromCoords.file - ok.file) <= 1 && Math.abs(fromCoords.rank - ok.rank) <= 2) {
      weakensOwnKingShield = true;
    }
  }

  let score = 0;

  if (style === 'aggressive') {
    if (isCheck) score += 0.55;
    if (isCapture) score += 0.35;
    if (closerToEnemyKing) score += 0.3;
    if (legalMove.piece === 'p' && nearEnemyKing && rankAdvance > 0) score += 0.4;
    if (rankAdvance > 0) score += 0.2;
    if (isQueenTrade) score -= 0.4;
  } else if (style === 'defensive') {
    if (isCastling) score += 0.65;
    if (isQueenTrade) score += 0.4;
    if (isCapture) score += 0.2;
    if (weakensOwnKingShield) score -= 0.45;
    if (rankAdvance < 0 && legalMove.piece !== 'k') score += 0.15;
  } else if (style === 'tactical') {
    if (isCheck) score += 0.6;
    if (isCapture) score += 0.45;
    if (isPromotion) score += 0.4;
    if (developsMinor) score += 0.25;
    if (closerToEnemyKing) score += 0.15;
  } else if (style === 'positional') {
    if (isCastling) score += 0.5;
    if (developsMinor) score += 0.45;
    if (INNER_CENTER.has(legalMove.to)) score += 0.38;
    else if (EXTENDED_CENTER.has(legalMove.to)) score += 0.18;
    if (weakensOwnKingShield) score -= 0.3;
  } else {
    if (isCastling) score += 0.25;
    if (developsMinor) score += 0.25;
    if (INNER_CENTER.has(legalMove.to)) score += 0.2;
    if (isCheck) score += 0.15;
  }

  return score;
}

function scoreMoveByStyleVariant(
  fen: string,
  from: string,
  to: string,
  promotion: string | undefined,
  style: BotStyle,
  ownKingSq: string | null,
  enemyKingSq: string | null,
  moveNumber: number
): number {
  try {
    const before = new VariantChess(fen);
    const color = before.turn();
    const forwardSign = color === 'w' ? 1 : -1;
    const after = new VariantChess(fen);
    const mv = after.move({ from, to, promotion: promotion as PromotionPiece | undefined });
    const fromCoords = sqToCoords(from);
    const toCoords = sqToCoords(to);
    const rankAdvance = (toCoords.rank - fromCoords.rank) * forwardSign;

    const isCheck = after.inCheck();
    const isCapture = Boolean(mv.captured);
    const isPromotion = Boolean(mv.promotion);
    const isCastling = mv.isCastle;
    const isQueenTrade = mv.piece === 'q' && mv.captured === 'q';
    const backRank = color === 'w' ? 0 : 7;
    const developsMinor =
      (mv.piece === 'n' || mv.piece === 'b') &&
      fromCoords.rank === backRank &&
      toCoords.rank !== backRank &&
      moveNumber <= 12;

    let closerToEnemyKing = false;
    let nearEnemyKing = false;
    if (enemyKingSq) {
      const ek = sqToCoords(enemyKingSq);
      const distBefore = Math.max(Math.abs(fromCoords.file - ek.file), Math.abs(fromCoords.rank - ek.rank));
      const distAfter = Math.max(Math.abs(toCoords.file - ek.file), Math.abs(toCoords.rank - ek.rank));
      closerToEnemyKing = distAfter < distBefore;
      nearEnemyKing = Math.abs(toCoords.file - ek.file) <= 2 && distAfter <= 3;
    }

    let weakensOwnKingShield = false;
    if (ownKingSq && mv.piece === 'p') {
      const ok = sqToCoords(ownKingSq);
      const kingCastled = ok.file <= 2 || ok.file >= 5;
      if (kingCastled && Math.abs(fromCoords.file - ok.file) <= 1 && Math.abs(fromCoords.rank - ok.rank) <= 2) {
        weakensOwnKingShield = true;
      }
    }

    let score = 0;
    if (style === 'aggressive') {
      if (isCheck) score += 0.55;
      if (isCapture) score += 0.35;
      if (closerToEnemyKing) score += 0.3;
      if (mv.piece === 'p' && nearEnemyKing && rankAdvance > 0) score += 0.4;
      if (rankAdvance > 0) score += 0.2;
      if (isQueenTrade) score -= 0.4;
    } else if (style === 'defensive') {
      if (isCastling) score += 0.65;
      if (isQueenTrade) score += 0.4;
      if (isCapture) score += 0.2;
      if (weakensOwnKingShield) score -= 0.45;
      if (rankAdvance < 0 && mv.piece !== 'k') score += 0.15;
    } else if (style === 'tactical') {
      if (isCheck) score += 0.6;
      if (isCapture) score += 0.45;
      if (isPromotion) score += 0.4;
      if (developsMinor) score += 0.25;
      if (closerToEnemyKing) score += 0.15;
    } else if (style === 'positional') {
      if (isCastling) score += 0.5;
      if (developsMinor) score += 0.45;
      if (INNER_CENTER.has(to)) score += 0.38;
      else if (EXTENDED_CENTER.has(to)) score += 0.18;
      if (weakensOwnKingShield) score -= 0.3;
    } else {
      if (isCastling) score += 0.25;
      if (developsMinor) score += 0.25;
      if (INNER_CENTER.has(to)) score += 0.2;
      if (isCheck) score += 0.15;
    }
    return score;
  } catch {
    return 0;
  }
}

function pickSoftmax<T>(items: Array<{ item: T; utility: number }>, temperature: number): T {
  const maxUtility = Math.max(...items.map((s) => s.utility));
  const weights = items.map((s) => Math.exp((s.utility - maxUtility) / Math.max(1, temperature)));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let roll = Math.random() * totalWeight;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i].item;
  }
  return items[0].item;
}

export function selectPersonalityMove(
  fen: string,
  candidates: CandidateMove[],
  preset: BotPreset,
  fallbackMove: BestMove | null,
  chess960 = false
): BestMove | null {
  if (candidates.length === 0) return fallbackMove;
  if (preset.temperature <= 0 || candidates.length === 1) {
    return candidates[0].move ?? fallbackMove;
  }

  const sorted = [...candidates].sort((a, b) => evalToBotCp(b.evalInfo) - evalToBotCp(a.evalInfo));
  const best = sorted[0];

  if (best.evalInfo.type === 'mate' && best.evalInfo.value > 0) {
    if (best.evalInfo.value === 1 && Math.random() >= preset.missMateChance) {
      return best.move;
    }
    if (best.evalInfo.value === 2 && preset.tier >= 2 && Math.random() >= preset.missMateChance * 1.5) {
      return best.move;
    }
  }

  const bestCp = evalToBotCp(best.evalInfo);

  let turn: 'w' | 'b' = 'w';
  let ownKingSq: string | null = null;
  let enemyKingSq: string | null = null;
  let legalCount = 0;
  let moveNumber = 1;
  let chess: Chess | null = null;
  let legalMoves: Move[] = [];

  if (chess960) {
    const ctx = variantGameContext(fen);
    if (!ctx) return fallbackMove;
    turn = ctx.turn;
    ownKingSq = ctx.ownKingSq;
    enemyKingSq = ctx.enemyKingSq;
    legalCount = ctx.legalCount;
    moveNumber = ctx.moveNumber;
  } else {
    chess = new Chess(fen);
    turn = chess.turn();
    const opp: 'w' | 'b' = turn === 'w' ? 'b' : 'w';
    ownKingSq = findKingSquare(chess, turn);
    enemyKingSq = findKingSquare(chess, opp);
    legalMoves = chess.moves({ verbose: true });
    moveNumber = chess.moveNumber();
    legalCount = legalMoves.length;
  }

  const isOpening = moveNumber <= 6;

  const roll = Math.random();
  let mode: 'mistake' | 'inaccuracy' | 'normal' = 'normal';
  if (roll < preset.mistakeChance) {
    mode = 'mistake';
  } else if (roll < preset.mistakeChance + preset.inaccuracyChance) {
    mode = 'inaccuracy';
  }

  if (mode === 'mistake' && preset.tier === 1 && legalCount > 6 && Math.random() < 0.45) {
    if (chess960) {
      const random = candidates[Math.floor(Math.random() * candidates.length)];
      return random.move ?? fallbackMove;
    }
    const scoredLegal = legalMoves.map((m) => ({
      item: { from: m.from, to: m.to, promotion: m.promotion } as BestMove,
      utility:
        scoreMoveByStyle(chess!, m, preset.style, ownKingSq, enemyKingSq) * 40 +
        (Math.random() - 0.5) * 45,
    }));
    return pickSoftmax(scoredLegal, 45);
  }

  let pool: CandidateMove[] = [];

  if (mode === 'mistake') {
    const minMistakeLoss = Math.max(75, preset.maxLossCp);
    pool = sorted.filter((c) => {
      const loss = bestCp - evalToBotCp(c.evalInfo);
      return loss >= minMistakeLoss && loss <= preset.blunderMaxLossCp;
    });
    if (pool.length === 0) {
      pool = sorted.filter((c) => bestCp - evalToBotCp(c.evalInfo) <= preset.blunderMaxLossCp);
    }
  } else if (mode === 'inaccuracy') {
    const minInacc = Math.max(25, Math.round(preset.maxLossCp * 0.6));
    const maxInacc = Math.max(minInacc + 60, Math.round(preset.maxLossCp * 2.2));
    pool = sorted.filter((c) => {
      const loss = bestCp - evalToBotCp(c.evalInfo);
      return loss >= minInacc && loss <= maxInacc;
    });
    if (pool.length === 0) {
      pool = sorted.filter((c) => bestCp - evalToBotCp(c.evalInfo) <= maxInacc);
    }
  }

  if (pool.length === 0) {
    const normalMax = isOpening ? Math.max(preset.maxLossCp, 65) : preset.maxLossCp;
    pool = sorted.filter((c) => bestCp - evalToBotCp(c.evalInfo) <= normalMax);
  }

  if (pool.length === 0) {
    pool = [best];
  }
  if (pool.length === 1) {
    return pool[0].move;
  }

  const scored = pool.map((cand) => {
    const baseCp = evalToBotCp(cand.evalInfo);
    let styleBonus = 0;
    if (chess960) {
      styleBonus =
        scoreMoveByStyleVariant(
          fen,
          cand.move.from,
          cand.move.to,
          cand.move.promotion,
          preset.style,
          ownKingSq,
          enemyKingSq,
          moveNumber
        ) * preset.styleWeight;
    } else {
      const matchedMove = legalMoves.find(
        (m) =>
          m.from === cand.move.from &&
          m.to === cand.move.to &&
          (m.promotion ?? undefined) === cand.move.promotion
      );
      styleBonus = matchedMove
        ? scoreMoveByStyle(chess!, matchedMove, preset.style, ownKingSq, enemyKingSq) * preset.styleWeight
        : 0;
    }

    const evalWeight = mode === 'mistake' ? 0.35 : mode === 'inaccuracy' ? 0.65 : 1;
    const openingNoise = isOpening && bestCp - baseCp <= 65 ? (Math.random() - 0.5) * 26 : 0;

    return {
      item: cand.move,
      utility: baseCp * evalWeight + styleBonus + openingNoise,
    };
  });

  const effectiveTemp =
    mode === 'mistake'
      ? Math.max(preset.temperature, 95)
      : mode === 'inaccuracy'
        ? Math.max(preset.temperature, 60)
        : preset.temperature;

  return pickSoftmax(scored, effectiveTemp);
}

export function isPotentialSacrifice(
  fenBefore: string,
  fenAfter: string,
  from: string,
  to: string,
  playerColor: 'w' | 'b'
): boolean {
  const before = new Chess(fenBefore);
  const moving = before.get(from as Square);
  if (!moving || moving.type === 'p' || moving.type === 'k') return false;

  const pieceValues: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const captured = before.get(to as Square);
  const capturedVal = captured ? pieceValues[captured.type] ?? 0 : 0;
  const movingVal = pieceValues[moving.type] ?? 0;

  if (capturedVal >= movingVal) return false;

  const after = new Chess(fenAfter);
  if (after.turn() === playerColor || after.isGameOver()) return false;
  return after.moves({ verbose: true }).some((m) => m.to === to);
}
