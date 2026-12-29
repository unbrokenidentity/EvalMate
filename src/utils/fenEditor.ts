import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { tr } from '../i18n/locales';

export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const EMPTY_PLACEMENT = '8/8/8/8/8/8/8/8';
export const STANDARD_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

export interface CastlingFlags {
  K: boolean;
  Q: boolean;
  k: boolean;
  q: boolean;
}

export interface EditorPositionState {
  placement: string;
  turn: 'w' | 'b';
  castling: CastlingFlags;
  epSquare: string;
}

export interface FenValidationResult {
  ok: boolean;
  fen: string;
  error?: string;
}

interface BackRankInfo {
  kingIndex: number;
  rooks: number[];
}

interface BackRankPair {
  white: BackRankInfo;
  black: BackRankInfo;
}

export function extractPlacement(fen: string): string {
  return fen.trim().split(/\s+/)[0] || EMPTY_PLACEMENT;
}

function expandRank(rankStr: string): string {
  let out = '';
  for (const ch of rankStr) {
    if (/[1-8]/.test(ch)) {
      out += '.'.repeat(Number(ch));
    } else {
      out += ch;
    }
  }
  return out.padEnd(8, '.').slice(0, 8);
}

function getBackRankInfo(placement: string): BackRankPair | null {
  const ranks = placement.split('/');
  if (ranks.length !== 8) return null;
  const rank8 = expandRank(ranks[0]);
  const rank1 = expandRank(ranks[7]);

  const analyze = (rank: string, king: string, rook: string): BackRankInfo => {
    let kingIndex = -1;
    const rooks: number[] = [];
    for (let i = 0; i < 8; i++) {
      if (rank[i] === king && kingIndex === -1) kingIndex = i;
      if (rank[i] === rook) rooks.push(i);
    }
    return { kingIndex, rooks };
  };

  return {
    white: analyze(rank1, 'K', 'R'),
    black: analyze(rank8, 'k', 'r'),
  };
}

export function detectStandardCastlingAvailability(placement: string): CastlingFlags {
  const info = getBackRankInfo(placement);
  const flags: CastlingFlags = { K: false, Q: false, k: false, q: false };
  if (!info) return flags;

  const { white, black } = info;
  if (white.kingIndex >= 0) {
    flags.K = white.rooks.some((file) => file > white.kingIndex);
    flags.Q = white.rooks.some((file) => file < white.kingIndex);
  }
  if (black.kingIndex >= 0) {
    flags.k = black.rooks.some((file) => file > black.kingIndex);
    flags.q = black.rooks.some((file) => file < black.kingIndex);
  }
  return flags;
}

function buildCastlingFen(placement: string, castling: CastlingFlags): string {
  const info = getBackRankInfo(placement);
  if (!info) return '-';

  const pickRooks = (
    rankInfo: BackRankInfo,
    kingSide: boolean,
    queenSide: boolean
  ): number[] => {
    const picked: number[] = [];
    if (rankInfo.kingIndex < 0) return picked;
    if (kingSide) {
      const rightRooks = rankInfo.rooks.filter((file) => file > rankInfo.kingIndex);
      if (rightRooks.length > 0) picked.push(rightRooks[rightRooks.length - 1]);
    }
    if (queenSide) {
      const leftRooks = rankInfo.rooks.filter((file) => file < rankInfo.kingIndex);
      if (leftRooks.length > 0) picked.push(leftRooks[0]);
    }
    return picked;
  };

  const parts: string[] = [];
  const appendColor = (
    rankInfo: BackRankInfo,
    selected: number[],
    white: boolean
  ): void => {
    const outermostRight = rankInfo.rooks.length > 0 ? Math.max(...rankInfo.rooks) : -1;
    const outermostLeft = rankInfo.rooks.length > 0 ? Math.min(...rankInfo.rooks) : -1;
    for (const file of [...selected].sort((a, b) => b - a)) {
      if (file === outermostRight && file > rankInfo.kingIndex) {
        parts.push(white ? 'K' : 'k');
      } else if (file === outermostLeft && file < rankInfo.kingIndex) {
        parts.push(white ? 'Q' : 'q');
      } else {
        const letter = String.fromCharCode('a'.charCodeAt(0) + file);
        parts.push(white ? letter.toUpperCase() : letter);
      }
    }
  };

  appendColor(info.white, pickRooks(info.white, castling.K, castling.Q), true);
  appendColor(info.black, pickRooks(info.black, castling.k, castling.q), false);
  return parts.join('') || '-';
}

export function buildEditorFen(state: EditorPositionState): string {
  const castlingStr = buildCastlingFen(state.placement, state.castling);
  const ep = /^[a-h][36]$/.test(state.epSquare) ? state.epSquare : '-';
  return `${state.placement} ${state.turn} ${castlingStr} ${ep} 0 1`;
}

export function parseEditorFen(rawFen: string): EditorPositionState | null {
  const trimmed = rawFen.trim();
  const parsed = parseFen(trimmed);
  if (parsed.isErr) return null;

  const parts = trimmed.split(/\s+/);
  const placement = parts[0] ?? STANDARD_PLACEMENT;
  const turn: 'w' | 'b' = parts[1] === 'b' ? 'b' : 'w';
  const castlingRaw = parts[2] ?? '-';
  const epRaw = parts[3] ?? '-';
  const info = getBackRankInfo(placement);

  const castling: CastlingFlags = { K: false, Q: false, k: false, q: false };
  for (const ch of castlingRaw) {
    if (ch === 'K') castling.K = true;
    else if (ch === 'Q') castling.Q = true;
    else if (ch === 'k') castling.k = true;
    else if (ch === 'q') castling.q = true;
    else if (/[A-Ha-h]/.test(ch)) {
      const white = ch === ch.toUpperCase();
      const file = white ? ch.charCodeAt(0) - 'A'.charCodeAt(0) : ch.charCodeAt(0) - 'a'.charCodeAt(0);
      const rankInfo = white ? info?.white : info?.black;
      if (!rankInfo || rankInfo.kingIndex < 0 || file === rankInfo.kingIndex) continue;
      if (file > rankInfo.kingIndex) {
        if (white) castling.K = true;
        else castling.k = true;
      } else if (white) {
        castling.Q = true;
      } else {
        castling.q = true;
      }
    }
  }

  return {
    placement,
    turn,
    castling,
    epSquare: /^[a-h][36]$/.test(epRaw) ? epRaw : '-',
  };
}

function localizeSetupError(message: string): string {
  const msg = message.toLowerCase();
  if (msg.includes('kings')) return tr('Each side must have exactly one king.');
  if (msg.includes('pawns on backrank') || msg.includes('backrank')) {
    return tr('Pawns cannot be placed on the 1st or 8th rank.');
  }
  if (msg.includes('opposite check')) {
    return tr('The side not to move cannot already be in check.');
  }
  if (msg.includes('impossible check')) {
    return tr('Impossible check position.');
  }
  if (msg.includes('empty')) {
    return tr('The board cannot be empty.');
  }
  return tr('Invalid chess position.');
}

export function validateEditorPosition(state: EditorPositionState): FenValidationResult {
  const candidateFen = buildEditorFen(state);
  const parsed = parseFen(candidateFen);
  if (parsed.isErr) {
    return {
      ok: false,
      fen: candidateFen,
      error: tr('Invalid FEN format.'),
    };
  }

  const pos = Chess.fromSetup(parsed.value);
  if (pos.isErr) {
    return {
      ok: false,
      fen: candidateFen,
      error: localizeSetupError(pos.error.message),
    };
  }

  return {
    ok: true,
    fen: makeFen(pos.value.toSetup()),
  };
}
