import type { PieceSetId } from '../types/chess';

const PIECE_STYLE_ID = 'lm-piece-set-css';

const PIECE_MAP: Array<[string, string]> = [
  ['pawn.white', 'wP'],
  ['knight.white', 'wN'],
  ['bishop.white', 'wB'],
  ['rook.white', 'wR'],
  ['queen.white', 'wQ'],
  ['king.white', 'wK'],
  ['pawn.black', 'bP'],
  ['knight.black', 'bN'],
  ['bishop.black', 'bB'],
  ['rook.black', 'bR'],
  ['queen.black', 'bQ'],
  ['king.black', 'bK'],
];

export function applyPieceSetStyles(pieceSetId: PieceSetId): void {
  if (typeof document === 'undefined') return;

  let styleEl = document.getElementById(PIECE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PIECE_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  if (pieceSetId === 'cburnett') {
    styleEl.textContent = '';
    return;
  }

  styleEl.textContent = PIECE_MAP.map(
    ([selector, file]) =>
      `html .cg-wrap piece.${selector} { background-image: url('/pieces/${pieceSetId}/${file}.svg'); }`
  ).join('\n');
}
