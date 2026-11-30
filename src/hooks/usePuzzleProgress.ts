import { useCallback, useEffect, useState } from 'react';
import type { PuzzleDifficultyId, PuzzleProgress } from '../types/chess';
import { calculateNewPuzzleRating } from '../utils/puzzleBank';

const STORAGE_KEY = 'evalmate-puzzles';
const MAX_STORED_IDS = 600;

const DEFAULT_PROGRESS: PuzzleProgress = {
  rating: 1200,
  solved: 0,
  failed: 0,
  streak: 0,
  bestStreak: 0,
  difficulty: 'adaptive',
  theme: 'all',
  solvedIds: [],
};

function getInitialProgress(): PuzzleProgress {
  if (typeof window === 'undefined') return DEFAULT_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<PuzzleProgress>;
    const validDiff =
      parsed.difficulty === 'adaptive' ||
      parsed.difficulty === '0600' ||
      parsed.difficulty === '1000' ||
      parsed.difficulty === '1400' ||
      parsed.difficulty === '1800' ||
      parsed.difficulty === '2200';

    return {
      rating: typeof parsed.rating === 'number' ? parsed.rating : DEFAULT_PROGRESS.rating,
      solved: typeof parsed.solved === 'number' ? parsed.solved : 0,
      failed: typeof parsed.failed === 'number' ? parsed.failed : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      difficulty: validDiff ? parsed.difficulty! : 'adaptive',
      theme: typeof parsed.theme === 'string' ? parsed.theme : 'all',
      solvedIds: Array.isArray(parsed.solvedIds)
        ? parsed.solvedIds.filter((id): id is string => typeof id === 'string').slice(-MAX_STORED_IDS)
        : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function usePuzzleProgress() {
  const [progress, setProgress] = useState<PuzzleProgress>(getInitialProgress);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [progress]);

  const setDifficulty = useCallback((difficulty: PuzzleDifficultyId) => {
    setProgress((prev) => ({ ...prev, difficulty }));
  }, []);

  const setTheme = useCallback((theme: string) => {
    setProgress((prev) => ({ ...prev, theme }));
  }, []);

  const recordOutcome = useCallback(
    (puzzleId: string, puzzleRating: number, solved: boolean, rated = true) => {
      setProgress((prev) => {
        const nextRating = rated
          ? calculateNewPuzzleRating(prev.rating, puzzleRating, solved)
          : prev.rating;
        const nextStreak = rated ? (solved ? prev.streak + 1 : 0) : prev.streak;
        const nextIds = prev.solvedIds.includes(puzzleId)
          ? prev.solvedIds
          : [...prev.solvedIds, puzzleId].slice(-MAX_STORED_IDS);

        return {
          ...prev,
          rating: nextRating,
          solved: prev.solved + (solved ? 1 : 0),
          failed: prev.failed + (solved ? 0 : 1),
          streak: nextStreak,
          bestStreak: Math.max(prev.bestStreak, nextStreak),
          solvedIds: nextIds,
        };
      });
    },
    []
  );

  return {
    progress,
    setDifficulty,
    setTheme,
    recordOutcome,
  };
}
