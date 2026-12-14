import { Chess, type Move } from 'chess.js';
import { tr } from '../i18n/locales';

export interface OffBookPrinciple {
  id: string;
  title: string;
  description: string;
}

export const OFF_BOOK_PRINCIPLES: OffBookPrinciple[] = [
  {
    id: 'center',
    title: '1. Claim the center',
    description:
      'If your opponent plays slow flank moves (a3, h3, a6, h6) or refuses to fight for d4/e4, occupy the center with pawns and pieces.',
  },
  {
    id: 'develop',
    title: '2. Develop knights and bishops',
    description:
      'Bring every minor piece into active play toward the center before moving the same piece twice.',
  },
  {
    id: 'castle',
    title: '3. Castle early',
    description:
      'Tuck your king to safety within the first 7–8 moves and connect your rooks before starting an attack.',
  },
  {
    id: 'queen',
    title: '4. Punish early queen raids',
    description:
      'Do not panic against early Qh5 or Qb6 moves. Defend calmly while developing knights or bishops with tempo on the queen.',
  },
  {
    id: 'blunders',
    title: '5. Check what left undefended',
    description:
      'Whenever an opponent plays a strange move, check whether they left a central pawn, fork square, or piece unprotected.',
  },
];

function countHomeRankMinors(chess: Chess, side: 'w' | 'b'): number {
  const rankIdx = side === 'w' ? 7 : 0;
  const row = chess.board()[rankIdx];
  let count = 0;
  for (const fileIdx of [1, 2, 5, 6]) {
    const piece = row[fileIdx];
    if (piece && piece.color === side && (piece.type === 'n' || piece.type === 'b')) {
      count += 1;
    }
  }
  return count;
}

export function getPrincipleTip(
  fenBefore: string,
  mv: Move,
  bestMoveSan: string | null,
  playerColor: 'w' | 'b'
): string | null {
  const before = new Chess(fenBefore);
  const undeveloped = countHomeRankMinors(before, playerColor);
  const moveNum = before.moveNumber();

  if (mv.piece === 'q' && moveNum <= 8 && undeveloped >= 2 && !mv.captured) {
    return tr('Principle: Develop your knights and bishops before bringing the queen out early.');
  }

  if (
    mv.piece === 'p' &&
    (mv.from[0] === 'a' || mv.from[0] === 'h') &&
    moveNum <= 10 &&
    undeveloped >= 2
  ) {
    return tr('Principle: Avoid spending tempi on edge pawns while minor pieces remain undeveloped.');
  }

  if (bestMoveSan && bestMoveSan.includes('x')) {
    return tr('Principle: Check for undefended pawns or tactical targets left behind by the opponent.');
  }

  if (bestMoveSan === 'O-O' || bestMoveSan === 'O-O-O') {
    return tr('Principle: Prioritize castling to keep your king safe and connect your rooks.');
  }

  if (bestMoveSan && /^[NB]/.test(bestMoveSan)) {
    return tr('Principle: Develop minor pieces actively toward the center to punish off-book play.');
  }

  return null;
}