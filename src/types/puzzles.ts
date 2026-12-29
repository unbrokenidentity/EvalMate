import type { ChessPuzzle } from './chess';

export type PuzzleMode = 'classic' | 'daily' | 'storm' | 'streak';

export interface StormRunItem {
  puzzle: ChessPuzzle;
  solved: boolean;
}