import { Chess, type Square } from 'chess.js';
import type {
  BestMove,
  EvalInfo,
  MoveClassification,
  MoveEvaluationResult,
} from '../types/chess';
import { tr } from '../i18n/locales';

export interface ClassificationMeta {
  label: string;
  description: string;
  symbol: string;
  color: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    label: 'Brilliant',
    description: 'A daring sacrifice that maintains or wins the advantage',
    symbol: '!!',
    color: '#1baca6',
  },
  great: {
    label: 'Great',
    description: 'Found the only strong move or turned the tide',
    symbol: '!',
    color: '#5c8bb0',
  },
  best: {
    label: 'Best',
    description: 'The strongest move in the position',
    symbol: '★',
    color: '#629924',
  },
  excellent: {
    label: 'Excellent',
    description: 'A very strong move close to the engine top choice',
    symbol: '✓',
    color: '#8bb83f',
  },
  good: {
    label: 'Good',
    description: 'A solid, playable move',
    symbol: '✓',
    color: '#8a8a8a',
  },
  book: {
    label: 'Book',
    description: 'Standard opening theory move',
    symbol: '≡',
    color: '#a88865',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    description: 'Slightly weakens the position',
    symbol: '?!',
    color: '#d1a01a',
  },
  mistake: {
    label: 'Mistake',
    description: 'Significantly hurts your evaluation',
    symbol: '?',
    color: '#e58f2a',
  },
  miss: {
    label: 'Miss',
    description: 'Missed a winning tactical chance or checkmate',
    symbol: '×',
    color: '#d05252',
  },
  blunder: {
    label: 'Blunder',
    description: 'A severe error that loses material or the game',
    symbol: '??',
    color: '#ca3431',
  },
};

export function getClassificationMeta(classification: MoveClassification): ClassificationMeta {
  return CLASSIFICATION_META[classification];
}

export interface EngineEvalSnapshot {
  evalInfo: EvalInfo;
  bestMove: BestMove | null;
  secondBestEval: EvalInfo | null;
  pv: string[];
}

interface EvaluateMoveParams {
  fenBefore: string;
  fenAfter: string;
  playedFrom: string;
  playedTo: string;
  playedPromotion?: string;
  playedSan: string;
  playerColor: 'w' | 'b';
  before: EngineEvalSnapshot;
  after: EngineEvalSnapshot;
  openingName: string | null;
}

export interface AccuracyEntry {
  accuracy: number;
  winBefore: number;
  winAfter: number;
}

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function evalToSignedCp(evalInfo: EvalInfo, perspective: 'w' | 'b'): number {
  const raw =
    evalInfo.type === 'mate'
      ? evalInfo.value > 0
        ? 1600 - Math.min(20, Math.abs(evalInfo.value)) * 15
        : -1600 + Math.min(20, Math.abs(evalInfo.value)) * 15
      : evalInfo.value;
  return perspective === 'w' ? raw : -raw;
}

export function evalToWinPct(evalInfo: EvalInfo, perspective: 'w' | 'b'): number {
  const signed = perspective === 'w' ? evalInfo.value : -evalInfo.value;
  if (evalInfo.type === 'mate') {
    if (signed > 0) return 100;
    if (signed < 0) return 0;
    return 50;
  }
  const clamped = Math.max(-1500, Math.min(1500, signed));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function calcMoveAccuracy(
  beforeEval: EvalInfo,
  afterEval: EvalInfo,
  perspective: 'w' | 'b',
  isTopMove = false
): number {
  if (isTopMove) return 100;

  const winBefore = evalToWinPct(beforeEval, perspective);
  const winAfter = evalToWinPct(afterEval, perspective);
  const winLoss = Math.max(0, winBefore - winAfter);

  const signedBefore = perspective === 'w' ? beforeEval.value : -beforeEval.value;
  const signedAfter = perspective === 'w' ? afterEval.value : -afterEval.value;
  const allowedMateAgainst = afterEval.type === 'mate' && signedAfter < 0;
  const alreadyLostToMate = beforeEval.type === 'mate' && signedBefore < 0;

  const cpBefore = evalToSignedCp(beforeEval, perspective);
  const cpAfter = evalToSignedCp(afterEval, perspective);
  const cpLoss = Math.max(0, cpBefore - cpAfter);
  const cpPenalty = winAfter < 90 ? (cpLoss / 100) * 6.5 : (cpLoss / 100) * 1.5;

  let effectiveLoss = Math.max(winLoss, cpPenalty);

  if (allowedMateAgainst && !alreadyLostToMate) {
    effectiveLoss = Math.max(effectiveLoss, 45);
  } else if (
    alreadyLostToMate &&
    allowedMateAgainst &&
    Math.abs(signedAfter) <= 2 &&
    Math.abs(signedBefore) - Math.abs(signedAfter) >= 2
  ) {
    effectiveLoss = Math.max(effectiveLoss, 14);
  }

  const raw = 103.1668 * Math.exp(-0.04354 * effectiveLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function calcSideAccuracy(entries: AccuracyEntry[], hasMoves: boolean): number | null {
  if (!hasMoves) return null;
  if (entries.length === 0) return 100;

  let weightSum = 0;
  let weightedSum = 0;
  let harmonicDenom = 0;

  for (const entry of entries) {
    const closeness = 1 - Math.abs(entry.winBefore - 50) / 50;
    let weight = 0.3 + 0.7 * Math.pow(Math.max(0, closeness), 0.7);
    if (entry.accuracy < 70 || entry.winBefore - entry.winAfter >= 5) {
      weight = Math.max(weight, 0.85);
    }

    weightSum += weight;
    weightedSum += weight * entry.accuracy;
    harmonicDenom += weight / Math.max(12, entry.accuracy);
  }

  if (weightSum === 0) return 100;

  const weightedArithmetic = weightedSum / weightSum;
  const weightedHarmonic = weightSum / harmonicDenom;
  const blended = 0.65 * weightedArithmetic + 0.35 * weightedHarmonic;

  return Math.round(Math.max(0, Math.min(100, blended)) * 10) / 10;
}

function getStaticCaptureLoss(
  chessAfter: Chess,
  targetSq: Square,
  targetPieceVal: number
): number {
  const oppMoves = chessAfter.moves({ verbose: true }).filter((m) => m.to === targetSq);
  if (oppMoves.length === 0) return 0;

  let minAttackerVal = Infinity;
  let cheapestCapture = oppMoves[0];

  for (const m of oppMoves) {
    const val = m.piece === 'k' ? 100 : (PIECE_VALUES[m.piece] ?? 0);
    if (val < minAttackerVal) {
      minAttackerVal = val;
      cheapestCapture = m;
    }
  }

  const sim = new Chess(chessAfter.fen());
  sim.move(cheapestCapture);
  const canRecapture = sim.moves({ verbose: true }).some((m) => m.to === targetSq);

  if (!canRecapture) {
    return targetPieceVal;
  }

  if (minAttackerVal >= 100) {
    return 0;
  }

  return Math.max(0, targetPieceVal - minAttackerVal);
}

export function isGenuineSacrifice(
  fenBefore: string,
  fenAfter: string,
  from: string,
  to: string,
  playerColor: 'w' | 'b'
): boolean {
  const before = new Chess(fenBefore);
  const after = new Chess(fenAfter);

  if (after.turn() === playerColor || after.isGameOver()) {
    return false;
  }

  const moving = before.get(from as Square);
  if (!moving) return false;

  const captured = before.get(to as Square);
  const capturedVal = captured ? (PIECE_VALUES[captured.type] ?? 0) : 0;
  const movingVal = PIECE_VALUES[moving.type] ?? 0;

  if (moving.type !== 'p' && moving.type !== 'k' && capturedVal < movingVal) {
    const directLoss = getStaticCaptureLoss(after, to as Square, movingVal) - capturedVal;
    if (directLoss >= 1) {
      return true;
    }
  }

  const board = after.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== playerColor || p.square === to) continue;
      if (p.type === 'p' || p.type === 'k') continue;
      const val = PIECE_VALUES[p.type] ?? 0;
      const netLoss = getStaticCaptureLoss(after, p.square, val) - capturedVal;
      if (netLoss >= 2) {
        return true;
      }
    }
  }

  return false;
}

function getBestMoveSan(fenBefore: string, bestMove: BestMove | null): string | null {
  if (!bestMove) return null;
  try {
    const chess = new Chess(fenBefore);
    const mv = chess.move({
      from: bestMove.from,
      to: bestMove.to,
      promotion: (bestMove.promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
    });
    return mv.san;
  } catch {
    return null;
  }
}

function getMaterialSum(chess: Chess, side: 'w' | 'b'): number {
  const board = chess.board();
  let total = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === side) {
        total += PIECE_VALUES[p.type] ?? 0;
      }
    }
  }
  return total;
}

function inspectRefutationPv(
  fenAfter: string,
  pvAfter: string[],
  playerColor: 'w' | 'b'
): { firstMoveSan: string | null; gaveCheck: boolean; materialLoss: number } {
  if (pvAfter.length === 0) {
    return { firstMoveSan: null, gaveCheck: false, materialLoss: 0 };
  }

  try {
    const sim = new Chess(fenAfter);
    const oppColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    const balanceBefore = getMaterialSum(sim, playerColor) - getMaterialSum(sim, oppColor);

    let firstMoveSan: string | null = null;
    let gaveCheck = false;

    const maxPlies = Math.min(4, pvAfter.length);
    for (let i = 0; i < maxPlies; i++) {
      const uci = pvAfter[i];
      const match = uci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/);
      if (!match) break;

      const mv = sim.move({
        from: match[1],
        to: match[2],
        promotion: (match[3] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
      });

      if (i === 0) {
        firstMoveSan = mv.san;
        gaveCheck = mv.san.includes('+');
      }
    }

    const balanceAfter = getMaterialSum(sim, playerColor) - getMaterialSum(sim, oppColor);
    return {
      firstMoveSan,
      gaveCheck,
      materialLoss: Math.max(0, balanceBefore - balanceAfter),
    };
  } catch {
    return { firstMoveSan: null, gaveCheck: false, materialLoss: 0 };
  }
}

export function evaluateMove({
  fenBefore,
  fenAfter,
  playedFrom,
  playedTo,
  playedPromotion,
  playedSan,
  playerColor,
  before,
  after,
  openingName,
}: EvaluateMoveParams): MoveEvaluationResult {
  const bestMoveSan = getBestMoveSan(fenBefore, before.bestMove);

  if (openingName) {
    return {
      classification: 'book',
      reason: tr('Opening theory · {name}', { name: openingName }),
      bestMoveSan,
      openingName,
    };
  }

  const winBefore = evalToWinPct(before.evalInfo, playerColor);
  const winAfter = evalToWinPct(after.evalInfo, playerColor);
  const winLoss = Math.max(0, winBefore - winAfter);

  const cpBefore = evalToSignedCp(before.evalInfo, playerColor);
  const cpAfter = evalToSignedCp(after.evalInfo, playerColor);
  const cpLoss = Math.max(0, cpBefore - cpAfter);

  const playedUci = `${playedFrom}${playedTo}${playedPromotion ?? ''}`;
  const bestUci = before.bestMove
    ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
    : '';
  const isTopMove = Boolean(
    before.bestMove && (playedUci === bestUci || playedUci.slice(0, 4) === bestUci.slice(0, 4))
  );

  const winSecondBest = before.secondBestEval
    ? evalToWinPct(before.secondBestEval, playerColor)
    : null;
  const onlyMoveGap = winSecondBest !== null ? Math.max(0, winBefore - winSecondBest) : 0;

  const signedBefore = playerColor === 'w' ? before.evalInfo.value : -before.evalInfo.value;
  const signedAfter = playerColor === 'w' ? after.evalInfo.value : -after.evalInfo.value;
  const hadMateBefore = before.evalInfo.type === 'mate' && signedBefore > 0;
  const hasMateAfter = after.evalInfo.type === 'mate' && signedAfter > 0;
  const allowedMateAgainst = after.evalInfo.type === 'mate' && signedAfter < 0;
  const alreadyLostToMate = before.evalInfo.type === 'mate' && signedBefore < 0;
  const walkedIntoFasterMate =
    alreadyLostToMate &&
    allowedMateAgainst &&
    !isTopMove &&
    Math.abs(signedAfter) <= 2 &&
    Math.abs(signedBefore) - Math.abs(signedAfter) >= 2;

  const chessBefore = new Chess(fenBefore);
  const legalCount = chessBefore.moves().length;
  const sacrifice = isGenuineSacrifice(fenBefore, fenAfter, playedFrom, playedTo, playerColor);

  let classification: MoveClassification;

  if (
    sacrifice &&
    (isTopMove || winLoss <= 2.0) &&
    winAfter >= 45 &&
    (winBefore < 92 || (winSecondBest !== null && winSecondBest < 88))
  ) {
    classification = 'brilliant';
  } else if (
    legalCount >= 4 &&
    (isTopMove || winLoss <= 1.2) &&
    ((onlyMoveGap >= 14 && winAfter >= 42) ||
      (onlyMoveGap >= 11 && ((winBefore <= 40 && winAfter >= 48) || (winBefore <= 62 && winAfter >= 74))))
  ) {
    classification = 'great';
  } else if (isTopMove || (winLoss <= 0.6 && cpLoss <= 20)) {
    classification = 'best';
  } else if (winLoss <= 2.5 && cpLoss <= 55) {
    classification = 'excellent';
  } else if (winLoss <= 5.5 && (cpLoss <= 95 || winAfter >= 90) && cpLoss < 140) {
    classification = 'good';
  } else if (
    (hadMateBefore && !hasMateAfter && winAfter >= 40) ||
    (winBefore >= 78 && winLoss >= 10 && winAfter >= 38 && winAfter < 68)
  ) {
    classification = 'miss';
  } else if ((allowedMateAgainst && !alreadyLostToMate) || winLoss > 22.0 || (winAfter < 85 && cpLoss >= 300)) {
    classification = 'blunder';
  } else if (winLoss > 12.0 || (winAfter < 88 && cpLoss >= 160) || walkedIntoFasterMate) {
    classification = 'mistake';
  } else if (winLoss > 5.5 || cpLoss >= 80) {
    classification = 'inaccuracy';
  } else {
    classification = 'good';
  }

  const altHint =
    bestMoveSan && bestMoveSan !== playedSan ? tr(' · Best was {move}', { move: bestMoveSan }) : '';
  let reason = '';

  if (classification === 'brilliant') {
    reason = tr('Daring sacrifice that keeps the advantage');
  } else if (classification === 'great') {
    reason =
      winBefore <= 45
        ? tr('Only move to save the position')
        : tr('Finds the critical winning move');
  } else if (classification === 'best') {
    reason = tr('Strongest engine move');
  } else if (classification === 'excellent') {
    reason = tr('Very strong move, close to best');
  } else if (classification === 'good') {
    reason = tr('Solid playable move');
  } else if (classification === 'miss') {
    reason = hadMateBefore
      ? tr('Missed checkmate in {n}', { n: Math.abs(before.evalInfo.value) }) + altHint
      : tr('Missed a winning tactical chance') + altHint;
  } else if (allowedMateAgainst && !alreadyLostToMate) {
    reason = tr('Allows checkmate in {n}', { n: Math.abs(after.evalInfo.value) }) + altHint;
  } else {
    const pvInfo = inspectRefutationPv(fenAfter, after.pv, playerColor);
    if (pvInfo.materialLoss >= 2 && pvInfo.firstMoveSan) {
      reason = pvInfo.gaveCheck
        ? tr('Allows a check winning material ({move})', { move: pvInfo.firstMoveSan }) + altHint
        : tr('Loses material to {move}', { move: pvInfo.firstMoveSan }) + altHint;
    } else if (classification === 'inaccuracy') {
      reason = tr('Slightly weakens position') + altHint;
    } else if (classification === 'mistake') {
      reason = tr('Hurts your position') + altHint;
    } else {
      reason = tr('Severe error losing the advantage') + altHint;
    }
  }

  return {
    classification,
    reason,
    bestMoveSan,
    openingName: null,
  };
}