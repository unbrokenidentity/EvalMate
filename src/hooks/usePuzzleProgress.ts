import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { PuzzleDifficultyId, PuzzleProgress } from '../types/chess';
import { calculateNewPuzzleRating } from '../utils/puzzleBank';
import { createLocalStorageStore } from '../utils/localStorageStore';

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
  stormBestScore: 0,
  stormBestCombo: 0,
  survivalBestStreak: 0,
  dailySolvedDates: [],
};

const MAX_DAILY_DATES = 30;

function parseProgress(raw: string): PuzzleProgress | null {
  try {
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
        ? parsed.solvedIds
            .filter((id): id is string => typeof id === 'string')
            .slice(-MAX_STORED_IDS)
        : [],
      stormBestScore: typeof parsed.stormBestScore === 'number' ? parsed.stormBestScore : 0,
      stormBestCombo: typeof parsed.stormBestCombo === 'number' ? parsed.stormBestCombo : 0,
      survivalBestStreak:
        typeof parsed.survivalBestStreak === 'number' ? parsed.survivalBestStreak : 0,
      dailySolvedDates: Array.isArray(parsed.dailySolvedDates)
        ? parsed.dailySolvedDates
            .filter((d): d is string => typeof d === 'string')
            .slice(-MAX_DAILY_DATES)
        : [],
    };
  } catch {
    return null;
  }
}

const store = createLocalStorageStore<PuzzleProgress>(STORAGE_KEY, DEFAULT_PROGRESS, parseProgress);

export function usePuzzleProgress() {
  const progress = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_PROGRESS);

  const setDifficulty = useCallback((difficulty: PuzzleDifficultyId) => {
    store.set((prev) => ({ ...prev, difficulty }));
  }, []);

  const setTheme = useCallback((theme: string) => {
    store.set((prev) => ({ ...prev, theme }));
  }, []);

  const recordOutcome = useCallback(
    (puzzleId: string, puzzleRating: number, solved: boolean, rated = true) => {
      store.set((prev) => {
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

  const recordStormResult = useCallback((score: number, maxCombo: number) => {
    store.set((prev) => ({
      ...prev,
      stormBestScore: Math.max(prev.stormBestScore ?? 0, score),
      stormBestCombo: Math.max(prev.stormBestCombo ?? 0, maxCombo),
    }));
  }, []);

  const recordSurvivalStreak = useCallback((streak: number) => {
    store.set((prev) => ({
      ...prev,
      survivalBestStreak: Math.max(prev.survivalBestStreak ?? 0, streak),
    }));
  }, []);

  const markDailySolved = useCallback((dateKey: string) => {
    store.set((prev) => {
      const dates = prev.dailySolvedDates ?? [];
      if (dates.includes(dateKey)) return prev;
      return {
        ...prev,
        dailySolvedDates: [...dates, dateKey].slice(-MAX_DAILY_DATES),
      };
    });
  }, []);

  return useMemo(
    () => ({
      progress,
      setDifficulty,
      setTheme,
      recordOutcome,
      recordStormResult,
      recordSurvivalStreak,
      markDailySolved,
    }),
    [
      progress,
      setDifficulty,
      setTheme,
      recordOutcome,
      recordStormResult,
      recordSurvivalStreak,
      markDailySolved,
    ]
  );
}
