import { Chess, castlingSide, normalizeMove } from 'chessops/chess';
import { tr } from '../i18n/locales';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { isNormal, type CastlingSide, type Move, type Role, type Square } from 'chessops/types';
import {
  kingCastlesTo,
  makeSquare,
  parseSquare,
  squareRank,
} from 'chessops/util';

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface VariantMoveInput {
  from: string;
  to: string;
  promotion?: PromotionPiece;
}

export interface VariantMoveResult {
  san: string;
  from: string;
  to: string;
  rawTo: string;
  promotion?: PromotionPiece;
  piece: string;
  captured?: string;
  isCastle: boolean;
}

export interface VariantHistoryEntry extends VariantMoveResult {
  pos: Chess;
  counts: Map<string, number>;
}

const PROMO_ROLE: Record<PromotionPiece, Role> = {
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
};

const ROLE_TO_CHAR: Record<Role, string> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

function roleToPromotion(role: Role | undefined): PromotionPiece | undefined {
  if (role === 'queen') return 'q';
  if (role === 'rook') return 'r';
  if (role === 'bishop') return 'b';
  if (role === 'knight') return 'n';
  return undefined;
}

export function generateChess960BackRank(random: () => number = Math.random): string {
  const squares: Array<string | null> = Array(8).fill(null);
  const files = [0, 1, 2, 3, 4, 5, 6, 7];
  const pick = (options: number[]): number => options[Math.floor(random() * options.length)];
  const free = (): number[] => files.filter((file) => squares[file] === null);

  squares[pick([1, 3, 5, 7])] = 'b';
  squares[pick([0, 2, 4, 6])] = 'b';
  squares[pick(free())] = 'q';
  squares[pick(free())] = 'n';
  squares[pick(free())] = 'n';

  const remaining = free().sort((a, b) => a - b);
  squares[remaining[0]] = 'r';
  squares[remaining[1]] = 'k';
  squares[remaining[2]] = 'r';
  return squares.join('');
}

export function chess960Fen(backRank: string): string {
  return `${backRank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${backRank.toUpperCase()} w KQkq - 0 1`;
}

function expandRank(rank: string): string {
  let out = '';
  for (const ch of rank) {
    if (/[1-8]/.test(ch)) {
      out += '.'.repeat(Number(ch));
    } else {
      out += ch;
    }
  }
  return out.padEnd(8, '.').slice(0, 8);
}

/**
 * Detects Shredder-FEN Chess960 castling notation or non-standard back ranks
 * that still carry castling rights (standard KQkq notation).
 */
export function isChess960Fen(fen: string): boolean {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 3) return false;
  const castling = parts[2] ?? '-';
  if (!castling || castling === '-') return false;
  if (/[^KQkq]/.test(castling)) return true;
  const ranks = (parts[0] ?? '').split('/');
  if (ranks.length !== 8) return false;
  const rank8 = expandRank(ranks[0]);
  const rank1 = expandRank(ranks[7]);
  return rank1 !== 'RNBQKBNR' || rank8 !== 'rnbqkbnr';
}

function positionKey(pos: Chess): string {
  return makeFen(pos.toSetup(), { epd: true });
}

export function createVariantPosition(fen: string): Chess {
  const setup = parseFen(fen).unwrap();
  return Chess.fromSetup(setup).unwrap();
}

export function safeVariantChess(fen?: string | null): VariantChess {
  if (fen) {
    try {
      return new VariantChess(fen);
    } catch {
      return new VariantChess();
    }
  }
  return new VariantChess();
}

export class VariantChess {
  private pos: Chess;
  private undoStack: VariantHistoryEntry[] = [];
  private counts = new Map<string, number>();

  constructor(fen: string = STANDARD_START_FEN) {
    this.pos = createVariantPosition(fen);
    this.counts.set(positionKey(this.pos), 1);
  }

  fen(): string {
    return makeFen(this.pos.toSetup());
  }

  turn(): 'w' | 'b' {
    return this.pos.turn === 'white' ? 'w' : 'b';
  }

  moveNumber(): number {
    return this.pos.fullmoves;
  }

  legalMoveCount(): number {
    let count = 0;
    for (const targets of this.pos.allDests().values()) {
      count += targets.size();
    }
    return count;
  }

  pieceAt(square: string): { type: string; color: 'w' | 'b' } | null {
    const sq = parseSquare(square);
    if (sq === undefined) return null;
    const piece = this.pos.board.get(sq);
    if (!piece) return null;
    return {
      type: ROLE_TO_CHAR[piece.role],
      color: piece.color === 'white' ? 'w' : 'b',
    };
  }

  inCheck(): boolean {
    return this.pos.isCheck();
  }

  isCheckmate(): boolean {
    return this.pos.isCheckmate();
  }

  isStalemate(): boolean {
    return this.pos.isStalemate();
  }

  isInsufficientMaterial(): boolean {
    return this.pos.isInsufficientMaterial();
  }

  isThreefoldRepetition(): boolean {
    return (this.counts.get(positionKey(this.pos)) ?? 0) >= 3;
  }

  isDrawByFiftyMoves(): boolean {
    return this.pos.halfmoves >= 100;
  }

  isGameOver(): boolean {
    return this.pos.isEnd() || this.isThreefoldRepetition();
  }

  isDraw(): boolean {
    return this.isGameOver() && !this.pos.isCheckmate();
  }

  historySan(): string[] {
    return this.undoStack.map((entry) => entry.san);
  }

  historyMoves(): Array<{ from: string; to: string; rawTo: string; promotion?: PromotionPiece }> {
    return this.undoStack.map((entry) => ({
      from: entry.from,
      to: entry.to,
      rawTo: entry.rawTo,
      promotion: entry.promotion,
    }));
  }

  capturedCount(): number {
    return this.undoStack.length;
  }

  dests(): Map<string, string[]> {
    const result = new Map<string, string[]>();
    for (const [from, targets] of this.pos.allDests()) {
      result.set(
        makeSquare(from),
        Array.from(targets).map((square) => makeSquare(square))
      );
    }
    return result;
  }

  move(input: VariantMoveInput): VariantMoveResult {
    const fromSq = parseSquare(input.from);
    const toSq = parseSquare(input.to);
    if (fromSq === undefined || toSq === undefined) {
      throw new Error(tr('Illegal move'));
    }

    const piece = this.pos.board.get(fromSq);
    if (!piece || piece.color !== this.pos.turn) {
      throw new Error(tr('Illegal move'));
    }

    const mover = this.pos.turn;
    const isPawnPromotion = (dest: Square): boolean => {
      if (piece.role !== 'pawn') return false;
      const lastRank = mover === 'white' ? 7 : 0;
      return squareRank(dest) === lastRank;
    };

    const requestedPromo = input.promotion ? PROMO_ROLE[input.promotion] : undefined;
    let exactMatch: { move: Move; castle: CastlingSide | undefined } | null = null;
    let castleTargetMatch: { move: Move; castle: CastlingSide | undefined } | null = null;

    for (const dest of this.pos.dests(fromSq)) {
      const candidates: Move[] = isPawnPromotion(dest)
        ? [{ from: fromSq, to: dest, promotion: requestedPromo ?? 'queen' }]
        : [{ from: fromSq, to: dest }];

      for (const candidate of candidates) {
        if (!this.pos.isLegal(candidate)) continue;
        const normalized = normalizeMove(this.pos, candidate);
        const castle = castlingSide(this.pos, normalized);
        const matchesSquare = candidate.to === toSq && !(castle && isPawnPromotion(dest));
        const matchesCastleTarget =
          castle !== undefined && kingCastlesTo(mover, castle) === toSq;
        if (matchesSquare && !exactMatch) exactMatch = { move: normalized, castle };
        if (matchesCastleTarget && !castleTargetMatch) castleTargetMatch = { move: normalized, castle };
      }
    }

    const picked = exactMatch ?? castleTargetMatch;
    if (!picked) {
      throw new Error(tr('Illegal move'));
    }

    const mv = picked.move;
    if (!isNormal(mv)) {
      throw new Error(tr('Illegal move'));
    }

    const capturedPiece = this.pos.board.get(mv.to);
    const posBefore = this.pos.clone();
    const countsBefore = new Map(this.counts);
    const posAfter = this.pos.clone();
    const san = makeSanAndPlay(posAfter, mv);
    const from = makeSquare(mv.from);
    const to = picked.castle
      ? makeSquare(kingCastlesTo(mover, picked.castle))
      : makeSquare(mv.to);
    const promotion = roleToPromotion(mv.promotion);

    const result: VariantMoveResult = {
      san,
      from,
      to,
      rawTo: makeSquare(picked.move.to),
      promotion,
      piece: ROLE_TO_CHAR[piece.role],
      captured: capturedPiece ? ROLE_TO_CHAR[capturedPiece.role] : undefined,
      isCastle: picked.castle !== undefined,
    };

    this.undoStack.push({
      ...result,
      pos: posBefore,
      counts: countsBefore,
    });
    this.pos = posAfter;
    const key = positionKey(this.pos);
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);

    return result;
  }

  undo(): VariantMoveResult | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.pos = entry.pos;
    this.counts = entry.counts;
    return entry;
  }

  lastMove(): VariantMoveResult | null {
    const entry = this.undoStack[this.undoStack.length - 1];
    if (!entry) return null;
    return {
      san: entry.san,
      from: entry.from,
      to: entry.to,
      rawTo: entry.rawTo,
      promotion: entry.promotion,
      piece: entry.piece,
      captured: entry.captured,
      isCastle: entry.isCastle,
    };
  }
}

export interface VariantPositionInfo {
  turn: 'w' | 'b';
  inCheck: boolean;
  isGameOver: boolean;
  dests: Map<string, string[]>;
}

export function getVariantPositionInfo(fen: string): VariantPositionInfo | null {
  try {
    const pos = createVariantPosition(fen);
    const dests = new Map<string, string[]>();
    for (const [from, targets] of pos.allDests()) {
      dests.set(
        makeSquare(from),
        Array.from(targets).map((square) => makeSquare(square))
      );
    }
    return {
      turn: pos.turn === 'white' ? 'w' : 'b',
      inCheck: pos.isCheck(),
      isGameOver: pos.isEnd(),
      dests,
    };
  } catch {
    return null;
  }
}

export function isVariantPromotionMove(fen: string, from: string, to: string): boolean {
  try {
    const pos = createVariantPosition(fen);
    const fromSq = parseSquare(from);
    if (fromSq === undefined) return false;
    const piece = pos.board.get(fromSq);
    if (!piece || piece.role !== 'pawn') return false;
    return (piece.color === 'white' && to[1] === '8') || (piece.color === 'black' && to[1] === '1');
  } catch {
    return false;
  }
}
