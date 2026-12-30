import { castlingSide, normalizeMove, type Chess } from 'chessops/chess';
import { makeSan, makeSanAndPlay } from 'chessops/san';
import type { Color, Move, Role, Square } from 'chessops/types';
import {
  kingCastlesTo,
  opposite,
  parseSquare,
  squareFile,
  squareRank,
} from 'chessops/util';
import { createVariantPosition } from './chess960';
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
    color: '#26c2a3',
  },
  great: {
    label: 'Great',
    description: 'Found the only strong move or turned the tide',
    symbol: '!',
    color: '#749bbf',
  },
  best: {
    label: 'Best',
    description: 'The strongest move in the position',
    symbol: '★',
    color: '#81b64c',
  },
  excellent: {
    label: 'Excellent',
    description: 'A very strong move close to the engine top choice',
    symbol: '✓',
    color: '#96bc4b',
  },
  good: {
    label: 'Good',
    description: 'A solid, playable move',
    symbol: '✓',
    color: '#95b776',
  },
  book: {
    label: 'Book',
    description: 'Standard opening theory move',
    symbol: '📖',
    color: '#a88865',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    description: 'Slightly weakens the position',
    symbol: '?!',
    color: '#f7c631',
  },
  mistake: {
    label: 'Mistake',
    description: 'Significantly hurts your evaluation',
    symbol: '?',
    color: '#e6912c',
  },
  miss: {
    label: 'Miss',
    description: 'Missed a winning tactical chance or checkmate',
    symbol: '×',
    color: '#ff7769',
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

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

interface EvaluateMoveParams {
  fenBefore: string;
  fenAfter: string;
  playedFrom: string;
  playedTo: string;
  playedPromotion?: string;
  playedSan: string;
  playerColor: 'w' | 'b';
  chess960?: boolean;
  before: EngineEvalSnapshot;
  after: EngineEvalSnapshot;
  openingName: string | null;
  bestAfter?: EngineEvalSnapshot | null;
  prevMoveTo?: string | null;
  forceInaccuracyDrift?: boolean;
}

export interface AccuracyEntry {
  accuracy: number;
  epBefore: number;
  epAfter: number;
}

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_LABEL_KEYS: Record<string, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

const ROLE_CHARS: Record<Role, string> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

const PROMO_ROLES: Record<string, Role> = {
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
};

function pieceValue(role: Role): number {
  return PIECE_VALUES[ROLE_CHARS[role]] ?? 0;
}

function colorFromSide(side: 'w' | 'b'): Color {
  return side === 'w' ? 'white' : 'black';
}

function sideFromColor(color: Color): 'w' | 'b' {
  return color === 'white' ? 'w' : 'b';
}

function tryPosition(fen: string): Chess | null {
  try {
    return createVariantPosition(fen);
  } catch {
    return null;
  }
}

function findLegalMove(
  pos: Chess,
  from: Square,
  to: Square,
  promotion?: string
): Move | null {
  const piece = pos.board.get(from);
  if (!piece || piece.color !== pos.turn) return null;

  const promotionRole = promotion ? PROMO_ROLES[promotion.toLowerCase()] ?? 'queen' : 'queen';
  let castleMatch: Move | null = null;

  for (const dest of pos.dests(from)) {
    const promotes =
      piece.role === 'pawn' && (squareRank(dest) === 0 || squareRank(dest) === 7);
    const candidates: Move[] = promotes
      ? [{ from, to: dest, promotion: promotionRole }]
      : [{ from, to: dest }];

    for (const candidate of candidates) {
      if (!pos.isLegal(candidate)) continue;
      const normalized = normalizeMove(pos, candidate);
      const castle = castlingSide(pos, normalized);
      if (candidate.to === to || normalized.to === to) {
        return normalized;
      }
      if (castle && kingCastlesTo(piece.color, castle) === to) {
        castleMatch = normalized;
      }
    }
  }

  return castleMatch;
}

function countLegalMoves(pos: Chess): number {
  let count = 0;
  for (const targets of pos.allDests().values()) {
    count += targets.size();
  }
  return count;
}

const EP_SLOPE = 0.00368208;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function cpToExpectedPoints(cp: number): number {
  const clamped = clamp(cp, -2000, 2000);
  return 1 / (1 + Math.exp(-EP_SLOPE * clamped));
}

function expectedPointsWhite(evalInfo: EvalInfo): number {
  if (evalInfo.type === 'mate') {
    if (evalInfo.value > 0) return 1;
    if (evalInfo.value < 0) return 0;
    return 0.5;
  }
  return cpToExpectedPoints(evalInfo.value);
}

export function evalToExpectedPoints(evalInfo: EvalInfo, perspective: 'w' | 'b'): number {
  const white = expectedPointsWhite(evalInfo);
  return perspective === 'w' ? white : 1 - white;
}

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
  return evalToExpectedPoints(evalInfo, perspective) * 100;
}

export function calcAccuracyFromLoss(epLoss: number): number {
  if (epLoss <= 0) return 100;
  const winLoss = epLoss * 100;
  const raw = 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669;
  return clamp(raw, 0, 100);
}

export function calcMoveAccuracy(
  beforeEval: EvalInfo,
  afterEval: EvalInfo,
  perspective: 'w' | 'b',
  isTopMove = false
): number {
  if (isTopMove) return 100;
  const epBefore = evalToExpectedPoints(beforeEval, perspective);
  const epAfter = evalToExpectedPoints(afterEval, perspective);
  return calcAccuracyFromLoss(Math.max(0, epBefore - epAfter));
}

export function calcSideAccuracy(entries: AccuracyEntry[], hasMoves: boolean): number | null {
  if (!hasMoves) return null;
  if (entries.length === 0) return 100;

  const midpoints = entries.map((entry) => ((entry.epBefore + entry.epAfter) / 2) * 100);
  const windowSize = clamp(Math.round(entries.length / 10), 2, 8);
  let weightSum = 0;
  let weightedSum = 0;
  let harmonicDenom = 0;

  for (let i = 0; i < entries.length; i++) {
    const from = Math.max(0, i - Math.floor(windowSize / 2));
    const to = Math.min(entries.length, from + windowSize);
    const window = midpoints.slice(from, to);
    const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
    const variance =
      window.reduce((sum, value) => sum + (value - mean) * (value - mean), 0) / window.length;
    const volatility = Math.sqrt(variance);
    const weight = clamp(volatility, 0.5, 12);

    weightSum += weight;
    weightedSum += weight * entries[i].accuracy;
    harmonicDenom += weight / Math.max(20, entries[i].accuracy);
  }

  if (weightSum === 0) return 100;

  const weightedArithmetic = weightedSum / weightSum;
  const weightedHarmonic = weightSum / harmonicDenom;
  const blended = 0.5 * weightedArithmetic + 0.5 * weightedHarmonic;

  return Math.round(clamp(blended, 0, 100) * 10) / 10;
}

const RATING_TABLE: Array<[number, number]> = [
  [0, 250],
  [40, 400],
  [55, 700],
  [65, 1000],
  [75, 1300],
  [82, 1550],
  [88, 1850],
  [92, 2150],
  [96, 2450],
  [100, 2900],
];

export function estimateGameRating(accuracy: number | null): number | null {
  if (accuracy === null) return null;
  const clamped = clamp(accuracy, 0, 100);
  for (let i = 1; i < RATING_TABLE.length; i++) {
    const [prevAcc, prevRating] = RATING_TABLE[i - 1];
    const [nextAcc, nextRating] = RATING_TABLE[i];
    if (clamped <= nextAcc) {
      const ratio = (clamped - prevAcc) / (nextAcc - prevAcc);
      return Math.round(prevRating + ratio * (nextRating - prevRating));
    }
  }
  return RATING_TABLE[RATING_TABLE.length - 1][1];
}

export function countFenPieces(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

export function getGamePhase(ply: number, fenBefore: string): GamePhase {
  if (countFenPieces(fenBefore) <= 10) return 'endgame';
  if (ply <= 20) return 'opening';
  return 'middlegame';
}

function getStaticExchangeLoss(chessAfter: Chess, targetSq: Square): number {
  const target = chessAfter.board.get(targetSq);
  if (!target) return 0;
  const ownerColor = target.color;
  const sim = chessAfter.clone();
  const swapValues: number[] = [];
  let targetValue = target.role === 'king' ? 100 : pieceValue(target.role);

  for (let step = 0; step < 16; step++) {
    let minAttackerVal = Infinity;
    let cheapestCapture: Move | null = null;

    for (const [from, piece] of sim.board) {
      if (piece.color !== sim.turn) continue;
      if (!sim.dests(from).has(targetSq)) continue;
      const move = findLegalMove(sim, from, targetSq, 'q');
      if (!move) continue;
      const val = piece.role === 'king' ? 100 : pieceValue(piece.role);
      if (val < minAttackerVal) {
        minAttackerVal = val;
        cheapestCapture = move;
      }
    }

    if (!cheapestCapture) break;
    swapValues.push(targetValue);
    sim.play(cheapestCapture);
    const nextTarget = sim.board.get(targetSq);
    targetValue = nextTarget
      ? nextTarget.role === 'king'
        ? 100
        : pieceValue(nextTarget.role)
      : 0;
  }

  if (swapValues.length === 0) return 0;
  const gain = new Array<number>(swapValues.length);
  gain[swapValues.length - 1] = swapValues[swapValues.length - 1];
  for (let i = swapValues.length - 2; i >= 0; i--) {
    gain[i] = swapValues[i] - Math.max(0, gain[i + 1]);
  }
  return chessAfter.turn === ownerColor ? 0 : Math.max(0, gain[0]);
}

function withTurn(fen: string, color: 'w' | 'b'): Chess | null {
  const base = tryPosition(fen);
  if (!base) return null;
  const copy = base.clone();
  copy.turn = colorFromSide(color);
  copy.epSquare = undefined;
  return copy;
}

export function isGenuineSacrifice(
  fenBefore: string,
  fenAfter: string,
  from: string,
  to: string,
  playerColor: 'w' | 'b',
  _chess960 = false
): boolean {
  const before = tryPosition(fenBefore);
  const after = tryPosition(fenAfter);
  if (!before || !after) return false;

  if (sideFromColor(after.turn) === playerColor || after.isEnd()) {
    return false;
  }

  const fromSq = parseSquare(from);
  const toSq = parseSquare(to);
  if (fromSq === undefined || toSq === undefined) return false;

  const moving = before.board.get(fromSq);
  if (!moving) return false;

  const player = colorFromSide(playerColor);
  const oppColor = opposite(player);
  const beforeOpp = withTurn(fenBefore, sideFromColor(oppColor));

  const captured = before.board.get(toSq);
  const capturedVal = captured && captured.color === oppColor ? pieceValue(captured.role) : 0;
  const movingVal = pieceValue(moving.role);

  if (moving.role !== 'pawn' && moving.role !== 'king' && capturedVal < movingVal) {
    const directLoss = getStaticExchangeLoss(after, toSq) - capturedVal;
    const priorLoss = beforeOpp ? getStaticExchangeLoss(beforeOpp, fromSq) : 0;
    if (directLoss >= 1 && (directLoss > priorLoss || capturedVal === 0 || directLoss >= 2)) {
      return true;
    }
  }

  for (const [sq, p] of after.board) {
    if (p.color !== player || sq === toSq) continue;
    if (p.role === 'pawn' || p.role === 'king') continue;
    const netLoss = getStaticExchangeLoss(after, sq) - capturedVal;
    const priorLoss = beforeOpp ? getStaticExchangeLoss(beforeOpp, sq) : 0;
    if (netLoss - priorLoss >= 1 && (netLoss >= 2 || movingVal >= 3)) {
      return true;
    }
  }

  return false;
}

function getBestMoveSan(
  fenBefore: string,
  bestMove: BestMove | null,
  _chess960 = false
): string | null {
  if (!bestMove) return null;
  try {
    const chess = createVariantPosition(fenBefore);
    const fromSq = parseSquare(bestMove.from);
    const toSq = parseSquare(bestMove.to);
    if (fromSq === undefined || toSq === undefined) return null;
    const mv = findLegalMove(chess, fromSq, toSq, bestMove.promotion ?? 'q');
    if (!mv) return null;
    return makeSan(chess, mv);
  } catch {
    return null;
  }
}

function getMaterialSum(chess: Chess, side: 'w' | 'b'): number {
  const color = colorFromSide(side);
  let total = 0;
  for (const [, p] of chess.board) {
    if (p.color === color) {
      total += pieceValue(p.role);
    }
  }
  return total;
}

interface RefutationInfo {
  firstMoveSan: string | null;
  firstMoveIsCapture: boolean;
  gaveCheck: boolean;
  materialLoss: number;
}

function inspectRefutationPv(
  fenAfter: string,
  pvAfter: string[],
  playerColor: 'w' | 'b',
  _chess960 = false
): RefutationInfo {
  if (pvAfter.length === 0) {
    return { firstMoveSan: null, firstMoveIsCapture: false, gaveCheck: false, materialLoss: 0 };
  }

  try {
    const sim = createVariantPosition(fenAfter);
    const oppColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    const balanceBefore = getMaterialSum(sim, playerColor) - getMaterialSum(sim, oppColor);

    let firstMoveSan: string | null = null;
    let firstMoveIsCapture = false;
    let gaveCheck = false;
    let balanceAfterEven = balanceBefore;
    let playedPlies = 0;

    const maxPlies = Math.min(6, pvAfter.length);
    const evenMaxPlies = Math.min(4, pvAfter.length - (pvAfter.length % 2));

    for (let i = 0; i < maxPlies; i++) {
      const uci = pvAfter[i];
      const match = uci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/);
      if (!match) break;

      const fromSq = parseSquare(match[1]);
      const toSq = parseSquare(match[2]);
      if (fromSq === undefined || toSq === undefined) break;
      const mv = findLegalMove(sim, fromSq, toSq, match[3] ?? 'q');
      if (!mv) break;

      const movingPiece = sim.board.get(fromSq);
      const epSquare = sim.epSquare;
      const turnBefore = sim.turn;
      const isCastle = castlingSide(sim, mv) !== undefined;
      let captured = isCastle ? undefined : sim.board.get(mv.to);
      if (!captured && movingPiece?.role === 'pawn' && epSquare === mv.to) {
        captured = sim.board.get(mv.to + (turnBefore === 'white' ? -8 : 8));
      }

      const san = makeSanAndPlay(sim, mv);
      playedPlies += 1;
      if (i === 0) {
        firstMoveSan = san;
        firstMoveIsCapture = Boolean(captured);
        gaveCheck = sim.isCheck();
      }
      if (playedPlies % 2 === 0 && playedPlies <= evenMaxPlies) {
        balanceAfterEven = getMaterialSum(sim, playerColor) - getMaterialSum(sim, oppColor);
      }
    }

    const usableEvenPlies = Math.min(evenMaxPlies, playedPlies - (playedPlies % 2));
    const materialLoss = usableEvenPlies >= 2 ? Math.max(0, balanceBefore - balanceAfterEven) : 0;

    return {
      firstMoveSan,
      firstMoveIsCapture,
      gaveCheck,
      materialLoss,
    };
  } catch {
    return { firstMoveSan: null, firstMoveIsCapture: false, gaveCheck: false, materialLoss: 0 };
  }
}

function squareFromCoords(f: number, r: number): Square | undefined {
  if (f < 0 || f > 7 || r < 0 || r > 7) return undefined;
  return r * 8 + f;
}

function pathClear(pos: Chess, from: Square, to: Square): boolean {
  const af = squareFile(from);
  const ar = squareRank(from);
  const bf = squareFile(to);
  const br = squareRank(to);
  const df = Math.sign(bf - af);
  const dr = Math.sign(br - ar);
  let f = af + df;
  let r = ar + dr;
  while (f !== bf || r !== br) {
    const sq = squareFromCoords(f, r);
    if (sq === undefined || pos.board.has(sq)) return false;
    f += df;
    r += dr;
  }
  return true;
}

function pieceAttacksSquare(
  pos: Chess,
  from: Square,
  role: Role,
  color: Color,
  target: Square
): boolean {
  const aF = squareFile(from);
  const aR = squareRank(from);
  const bF = squareFile(target);
  const bR = squareRank(target);
  const df = bF - aF;
  const dr = bR - aR;
  if (df === 0 && dr === 0) return false;

  if (role === 'knight') {
    return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  }
  if (role === 'bishop') {
    return Math.abs(df) === Math.abs(dr) && pathClear(pos, from, target);
  }
  if (role === 'rook') {
    return (df === 0 || dr === 0) && pathClear(pos, from, target);
  }
  if (role === 'queen') {
    return (
      (Math.abs(df) === Math.abs(dr) || df === 0 || dr === 0) &&
      pathClear(pos, from, target)
    );
  }
  if (role === 'king') {
    return Math.abs(df) <= 1 && Math.abs(dr) <= 1;
  }
  if (role === 'pawn') {
    const dir = color === 'white' ? 1 : -1;
    return dr === dir && Math.abs(df) === 1;
  }
  return false;
}

function isPawnPassed(pos: Chess, square: Square, color: Color): boolean {
  const f = squareFile(square);
  const r = squareRank(square);
  for (const [sq, p] of pos.board) {
    if (p.role !== 'pawn' || p.color === color) continue;
    if (Math.abs(squareFile(sq) - f) > 1) continue;
    if (color === 'white' ? squareRank(sq) > r : squareRank(sq) < r) return false;
  }
  return true;
}

interface MoveMotifs {
  isFork: boolean;
  isPin: boolean;
  createsPassedPawn: boolean;
  capturedUndefended: { type: string; value: number } | null;
}

function detectMoveMotifs(
  fenBefore: string,
  fenAfter: string,
  from: string,
  to: string,
  playerColor: 'w' | 'b',
  _chess960 = false,
  prevMoveTo: string | null = null
): MoveMotifs {
  const result: MoveMotifs = {
    isFork: false,
    isPin: false,
    createsPassedPawn: false,
    capturedUndefended: null,
  };
  if (!from || !to) return result;

  try {
    const before = createVariantPosition(fenBefore);
    const after = createVariantPosition(fenAfter);
    const fromSq = parseSquare(from);
    const toSq = parseSquare(to);
    if (fromSq === undefined || toSq === undefined) return result;

    const movingBefore = before.board.get(fromSq);
    const movingAfter = after.board.get(toSq);
    if (!movingAfter) return result;

    const player = colorFromSide(playerColor);
    const oppColor = opposite(player);

    const isDefendedByOpp = (sq: Square): boolean => {
      for (const [fromSq2, piece2] of after.board) {
        if (piece2.color !== oppColor || fromSq2 === sq) continue;
        if (pieceAttacksSquare(after, fromSq2, piece2.role, oppColor, sq)) return true;
      }
      return false;
    };

    if (movingAfter.role !== 'king' && getStaticExchangeLoss(after, toSq) === 0) {
      let targets = 0;
      let undefendedTargets = 0;
      let kingTarget = false;
      for (const [sq, p] of after.board) {
        if (p.color !== oppColor) continue;
        if (!pieceAttacksSquare(after, toSq, movingAfter.role, player, sq)) continue;
        if (p.role === 'king') {
          targets += 1;
          kingTarget = true;
          continue;
        }
        if (pieceValue(p.role) < 3) continue;
        const defended = isDefendedByOpp(sq);
        const worthMore = pieceValue(p.role) > pieceValue(movingAfter.role);
        if (!defended || worthMore) {
          targets += 1;
          if (!defended) undefendedTargets += 1;
        }
      }
      if (movingAfter.role === 'queen') {
        result.isFork = (kingTarget && undefendedTargets >= 1) || undefendedTargets >= 2;
      } else {
        result.isFork = targets >= 2;
      }
    }

    if (
      movingAfter.role === 'bishop' ||
      movingAfter.role === 'rook' ||
      movingAfter.role === 'queen'
    ) {
      const kingSq = after.board.kingOf(oppColor);
      if (kingSq !== undefined) {
        const aF = squareFile(toSq);
        const aR = squareRank(toSq);
        const kF = squareFile(kingSq);
        const kR = squareRank(kingSq);
        const df = kF - aF;
        const dr = kR - aR;
        const aligned =
          movingAfter.role === 'bishop'
            ? Math.abs(df) === Math.abs(dr)
            : movingAfter.role === 'rook'
              ? df === 0 || dr === 0
              : Math.abs(df) === Math.abs(dr) || df === 0 || dr === 0;
        if (aligned) {
          const stepF = Math.sign(df);
          const stepR = Math.sign(dr);
          let f = aF + stepF;
          let r = aR + stepR;
          let blockers = 0;
          let blockerColor: Color | null = null;
          let blockerRole: Role | null = null;
          while (f !== kF || r !== kR) {
            const sq = squareFromCoords(f, r);
            const p = sq === undefined ? undefined : after.board.get(sq);
            if (p) {
              blockers += 1;
              blockerColor = p.color;
              blockerRole = p.role;
            }
            f += stepF;
            r += stepR;
          }
          if (
            blockers === 1 &&
            blockerColor === oppColor &&
            blockerRole !== 'pawn' &&
            getStaticExchangeLoss(after, toSq) === 0
          ) {
            result.isPin = true;
          }
        }
      }
    }

    if (
      (movingBefore?.role === 'pawn' || movingAfter.role === 'pawn') &&
      isPawnPassed(after, toSq, player) &&
      !(movingBefore?.role === 'pawn' && isPawnPassed(before, fromSq, player))
    ) {
      result.createsPassedPawn = true;
    }

    const captured = before.board.get(toSq);
    if (captured && captured.color === oppColor && !(prevMoveTo && prevMoveTo === to)) {
      let canRecapture = false;
      for (const [sq, p] of after.board) {
        if (p.color !== after.turn) continue;
        if (after.dests(sq).has(toSq)) {
          canRecapture = true;
          break;
        }
      }
      if (!canRecapture) {
        result.capturedUndefended = {
          type: ROLE_CHARS[captured.role],
          value: pieceValue(captured.role),
        };
      }
    }
  } catch {
    return result;
  }

  return result;
}

function positiveMotifReason(motifs: MoveMotifs): string | null {
  if (motifs.isFork) return tr('Creates a fork');
  if (motifs.isPin) return tr('Creates a pin');
  if (motifs.createsPassedPawn) return tr('Creates a passed pawn');
  if (motifs.capturedUndefended && motifs.capturedUndefended.value >= 3) {
    const label = PIECE_LABEL_KEYS[motifs.capturedUndefended.type];
    if (label) return tr('Wins an undefended {piece}', { piece: tr(label) });
  }
  if (motifs.capturedUndefended && motifs.capturedUndefended.value === 1) {
    return tr('Wins a pawn');
  }
  return null;
}

export function evaluateMove({
  fenBefore,
  fenAfter,
  playedFrom,
  playedTo,
  playedPromotion,
  playedSan,
  playerColor,
  chess960 = false,
  before,
  after,
  openingName,
  bestAfter = null,
  prevMoveTo = null,
  forceInaccuracyDrift = false,
}: EvaluateMoveParams): MoveEvaluationResult {
  const bestMoveSan = getBestMoveSan(fenBefore, before.bestMove, chess960);

  const epBefore = evalToExpectedPoints(before.evalInfo, playerColor);
  const epAfter = evalToExpectedPoints(after.evalInfo, playerColor);
  const epAfterBest = bestAfter
    ? evalToExpectedPoints(bestAfter.evalInfo, playerColor)
    : null;

  const playedUci = `${playedFrom}${playedTo}${playedPromotion ?? ''}`;
  const bestUci = before.bestMove
    ? `${before.bestMove.from}${before.bestMove.to}${before.bestMove.promotion ?? ''}`
    : '';
  const isTopMove = Boolean(before.bestMove && playedFrom && playedTo && playedUci === bestUci);

  const epLoss = isTopMove
    ? 0
    : Math.max(0, (epAfterBest !== null ? epAfterBest : epBefore) - epAfter);

  const refutationPv = after.pv.slice(0, 8);
  const baseResult = {
    bestMoveSan,
    bestMove: before.bestMove ?? null,
    refutationPv,
    evalAfter: after.evalInfo,
    epLoss,
    epBefore,
    epAfter,
  };

  if (openingName) {
    return {
      classification: 'book',
      reason: tr('Opening theory · {name}', { name: openingName }),
      openingName,
      ...baseResult,
    };
  }

  const epSecondBest = before.secondBestEval
    ? evalToExpectedPoints(before.secondBestEval, playerColor)
    : null;
  const onlyMoveGap = epSecondBest !== null ? Math.max(0, epBefore - epSecondBest) : 0;

  const signedBefore = playerColor === 'w' ? before.evalInfo.value : -before.evalInfo.value;
  const signedAfter = playerColor === 'w' ? after.evalInfo.value : -after.evalInfo.value;
  const hadMateBefore = before.evalInfo.type === 'mate' && signedBefore > 0;
  const hasMateAfter = after.evalInfo.type === 'mate' && signedAfter > 0;
  const allowedMateAgainst = after.evalInfo.type === 'mate' && signedAfter < 0;
  const alreadyLostToMate = before.evalInfo.type === 'mate' && signedBefore < 0;
  const hasMateIn1After = hasMateAfter && Math.abs(signedAfter) === 1;
  const mateDistanceBefore = Math.abs(signedBefore);
  const mateDistanceAfter = Math.abs(signedAfter);
  const walkedIntoFasterMate =
    alreadyLostToMate &&
    allowedMateAgainst &&
    mateDistanceAfter < mateDistanceBefore;

  const chessBefore = tryPosition(fenBefore);
  const legalCount = chessBefore ? countLegalMoves(chessBefore) : 0;
  const sacrifice = isGenuineSacrifice(
    fenBefore,
    fenAfter,
    playedFrom,
    playedTo,
    playerColor,
    chess960
  );

  const isTrivialRecapture = Boolean(prevMoveTo && playedTo === prevMoveTo && !sacrifice);

  const missedFasterMate =
    hadMateBefore &&
    mateDistanceBefore <= 3 &&
    !isTopMove &&
    !allowedMateAgainst &&
    (!hasMateAfter || mateDistanceAfter >= 8);
  const missedMate = missedFasterMate;

  const signedBeforeCp = evalToSignedCp(before.evalInfo, playerColor);
  const signedAfterCp = evalToSignedCp(after.evalInfo, playerColor);
  const cpLoss = isTopMove ? 0 : Math.max(0, signedBeforeCp - signedAfterCp);
  const notCompletelyDecided = signedBeforeCp < 550 && signedAfterCp < 450;

  const brilliantCondition =
    !missedMate &&
    sacrifice &&
    (isTopMove || epLoss <= 0.025) &&
    epAfter >= 0.40 &&
    (epBefore < 0.88 || (epSecondBest !== null && epSecondBest < 0.80));

  const savesOrTurns =
    (epBefore <= 0.48 && epAfter >= 0.48) ||
    (epBefore <= 0.65 && epAfter >= 0.74) ||
    epAfter - epBefore >= 0.12 ||
    (epBefore >= 0.75 && epSecondBest !== null && epBefore - epSecondBest >= 0.2);

  const greatCondition =
    !brilliantCondition &&
    !missedMate &&
    !isTrivialRecapture &&
    legalCount >= 4 &&
    (isTopMove || epLoss <= 0.005) &&
    epSecondBest !== null &&
    onlyMoveGap >= 0.15 &&
    epAfter >= 0.42 &&
    savesOrTurns;

  const missedWin =
    (hadMateBefore || epBefore >= 0.74) && epLoss >= 0.12 && epAfter >= 0.45;
  const isMiss = !allowedMateAgainst && (missedMate || missedWin);

  let classification: MoveClassification;

  if (brilliantCondition) {
    classification = 'brilliant';
  } else if (greatCondition) {
    classification = 'great';
  } else if (missedMate) {
    classification = 'miss';
  } else if (isTopMove || hasMateIn1After || epLoss < 0.005) {
    classification = 'best';
  } else if (isMiss) {
    classification = 'miss';
  } else if (
    (allowedMateAgainst && !alreadyLostToMate) ||
    epLoss > 0.20 ||
    walkedIntoFasterMate ||
    (cpLoss >= 230 && signedBeforeCp < 450 && signedAfterCp < 320)
  ) {
    classification = 'blunder';
  } else if (epLoss > 0.10 || (cpLoss >= 115 && notCompletelyDecided)) {
    classification = 'mistake';
  } else if (
    epLoss > 0.05 ||
    (cpLoss >= 50 && notCompletelyDecided) ||
    forceInaccuracyDrift
  ) {
    classification = 'inaccuracy';
  } else if (epLoss <= 0.02) {
    classification = 'excellent';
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
      epBefore <= 0.45
        ? tr('Only move to save the position')
        : tr('Finds the critical winning move');
  } else if (classification === 'best' || classification === 'excellent' || classification === 'good') {
    const motifs = detectMoveMotifs(
      fenBefore,
      fenAfter,
      playedFrom,
      playedTo,
      playerColor,
      chess960,
      prevMoveTo
    );
    const motifReason = positiveMotifReason(motifs);
    if (motifReason) {
      reason = motifReason;
    } else if (classification === 'best') {
      reason = tr('Strongest engine move');
    } else if (classification === 'excellent') {
      reason = tr('Very strong move, close to best');
    } else {
      reason = tr('Solid playable move');
    }
  } else if (classification === 'miss') {
    reason = hadMateBefore
      ? tr('Missed checkmate in {n}', { n: mateDistanceBefore }) + altHint
      : tr('Missed a winning tactical chance') + altHint;
  } else if (allowedMateAgainst && !alreadyLostToMate) {
    reason = tr('Allows checkmate in {n}', { n: Math.abs(after.evalInfo.value) }) + altHint;
  } else {
    const refutation = inspectRefutationPv(fenAfter, after.pv, playerColor, chess960);
    const playedToSq = parseSquare(playedTo);
    const afterPos = tryPosition(fenAfter);
    const directHangLoss =
      afterPos && playedToSq !== undefined ? getStaticExchangeLoss(afterPos, playedToSq) : 0;

    const verifiedLoss =
      directHangLoss >= 1 && cpLoss >= directHangLoss * 75
        ? directHangLoss
        : refutation.firstMoveIsCapture && refutation.materialLoss >= 1
          ? refutation.materialLoss
          : 0;

    let baseReason = '';
    if (verifiedLoss >= 3 && cpLoss >= 210 && refutation.firstMoveSan) {
      baseReason = tr('Loses a piece to {move}', { move: refutation.firstMoveSan });
    } else if (verifiedLoss >= 2 && cpLoss >= 130 && refutation.firstMoveSan) {
      baseReason = tr('Loses the exchange to {move}', { move: refutation.firstMoveSan });
    } else if (verifiedLoss >= 1 && cpLoss >= 70 && refutation.firstMoveSan) {
      baseReason = tr('Loses a pawn to {move}', { move: refutation.firstMoveSan });
    } else if (
      refutation.materialLoss >= 1 &&
      cpLoss >= 140 &&
      refutation.firstMoveSan &&
      (refutation.firstMoveIsCapture || refutation.gaveCheck)
    ) {
      baseReason = tr('Loses material to {move}', { move: refutation.firstMoveSan });
    } else if (classification === 'inaccuracy') {
      baseReason =
        forceInaccuracyDrift && epLoss <= 0.05
          ? tr('Gradually worsens your position')
          : tr('Slightly weakens position');
    } else if (classification === 'mistake') {
      baseReason = tr('Hurts your position');
    } else {
      baseReason = tr('Severe error losing the advantage');
    }

    const showRefutationMove =
      (classification === 'mistake' || classification === 'blunder') &&
      refutation.firstMoveSan &&
      verifiedLoss === 0 &&
      (refutation.firstMoveIsCapture || refutation.gaveCheck);

    const refutationHint =
      showRefutationMove && refutation.firstMoveSan
        ? tr(' · Refutation: {move}', { move: refutation.firstMoveSan })
        : '';
    reason = `${baseReason}${refutationHint}${altHint}`;
  }

  return {
    classification,
    reason,
    openingName: null,
    ...baseResult,
  };
}
