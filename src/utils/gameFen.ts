import { makeFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';

const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const finalFenCache = new Map<string, string>();
const MAX_CACHE = 1500;

export function getGameFinalFen(cacheKey: string, pgnOrMoves: string): string {
  const cached = finalFenCache.get(cacheKey);
  if (cached) return cached;

  let fen = INITIAL_FEN;
  try {
    const games = parsePgn(pgnOrMoves.trim());
    const game = games[0];
    if (game) {
      const pos = startingPosition(game.headers).unwrap();
      let cursor = game.moves.children[0];
      while (cursor) {
        const move = parseSan(pos, cursor.data.san);
        if (!move) break;
        pos.play(move);
        cursor = cursor.children[0];
      }
      fen = makeFen(pos.toSetup());
    }
  } catch {
    fen = INITIAL_FEN;
  }

  if (finalFenCache.size >= MAX_CACHE) {
    const firstKey = finalFenCache.keys().next().value;
    if (firstKey !== undefined) finalFenCache.delete(firstKey);
  }
  finalFenCache.set(cacheKey, fen);
  return fen;
}
