import { Chess } from 'chess.js';
import type { ChessPuzzle } from '../types/chess';
import { tr } from '../i18n/locales';
import { loadPuzzleBucket } from './puzzleBank';

const DAILY_CACHE_PREFIX = 'evalmate-daily-puzzle:';

interface LichessDailyResponse {
  game?: {
    id?: string;
    pgn?: string;
  };
  puzzle?: {
    id?: string;
    rating?: number;
    solution?: string[];
    themes?: string[];
    initialPly?: number;
  };
}

export function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseLichessDaily(data: LichessDailyResponse): ChessPuzzle | null {
  const puzzle = data.puzzle;
  const rawPgn = data.game?.pgn?.trim();
  if (!puzzle?.id || !rawPgn || !Array.isArray(puzzle.solution) || puzzle.solution.length === 0) {
    return null;
  }

  const chess = new Chess();
  let parsedOk = false;
  try {
    chess.loadPgn(rawPgn);
    if (chess.history().length > 0) parsedOk = true;
  } catch {
    parsedOk = false;
  }

  if (!parsedOk) {
    chess.reset();
    const tokens = rawPgn
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .split(/\s+/)
      .filter((tok) => tok && !/^\d+\.+$/.test(tok) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok));

    for (const san of tokens) {
      try {
        chess.move(san);
      } catch {
        break;
      }
    }
  }

  const verboseMoves = chess.history({ verbose: true });
  if (verboseMoves.length === 0) return null;

  const setupMove = verboseMoves[verboseMoves.length - 1];
  const setupUci = `${setupMove.from}${setupMove.to}${setupMove.promotion ?? ''}`;

  return {
    id: puzzle.id,
    fen: setupMove.before,
    moves: [setupUci, ...puzzle.solution],
    rating: typeof puzzle.rating === 'number' ? puzzle.rating : 1500,
    themes: Array.isArray(puzzle.themes) ? puzzle.themes : [],
  };
}

function hashDateSeed(dateKey: string): number {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export async function fetchDailyPuzzle(signal?: AbortSignal): Promise<ChessPuzzle> {
  const dateKey = getTodayUtcKey();

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${DAILY_CACHE_PREFIX}${dateKey}`);
      if (raw) {
        const cached = JSON.parse(raw) as ChessPuzzle;
        if (cached?.id && cached?.fen && Array.isArray(cached.moves) && cached.moves.length >= 2) {
          return cached;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    const res = await fetch('https://lichess.org/api/puzzle/daily', {
      headers: { Accept: 'application/json' },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(8000)])
        : AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = (await res.json()) as LichessDailyResponse;
      const parsed = parseLichessDaily(json);
      if (parsed) {
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`${DAILY_CACHE_PREFIX}${dateKey}`, JSON.stringify(parsed));
          } catch {
            // ignore quota errors
          }
        }
        return parsed;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  const fallbackPool = await loadPuzzleBucket('1400');
  if (fallbackPool.length === 0) {
    throw new Error(tr('Could not load daily puzzle.'));
  }
  const idx = hashDateSeed(dateKey) % fallbackPool.length;
  return fallbackPool[idx];
}