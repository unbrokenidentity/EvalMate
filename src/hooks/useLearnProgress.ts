import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { LearnProgress } from '../types/chess';
import { createLocalStorageStore } from '../utils/localStorageStore';

const STORAGE_KEY = 'evalmate-learn';

const DEFAULT_PROGRESS: LearnProgress = {
  completedIds: [],
};

function parseProgress(raw: string): LearnProgress | null {
  try {
    const parsed = JSON.parse(raw) as Partial<LearnProgress>;
    return {
      completedIds: Array.isArray(parsed.completedIds)
        ? parsed.completedIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

const store = createLocalStorageStore<LearnProgress>(STORAGE_KEY, DEFAULT_PROGRESS, parseProgress);

export function makeLearnLevelKey(lessonId: string, levelId: string): string {
  return `${lessonId}:${levelId}`;
}

export function useLearnProgress() {
  const progress = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_PROGRESS);

  const isLevelCompleted = useCallback(
    (lessonId: string, levelId: string) =>
      progress.completedIds.includes(makeLearnLevelKey(lessonId, levelId)),
    [progress.completedIds]
  );

  const markLevelCompleted = useCallback((lessonId: string, levelId: string) => {
    const key = makeLearnLevelKey(lessonId, levelId);
    store.set((prev) => {
      if (prev.completedIds.includes(key)) return prev;
      return {
        ...prev,
        completedIds: [...prev.completedIds, key],
      };
    });
  }, []);

  return useMemo(
    () => ({
      progress,
      isLevelCompleted,
      markLevelCompleted,
    }),
    [progress, isLevelCompleted, markLevelCompleted]
  );
}
