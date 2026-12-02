import { useCallback, useEffect, useState } from 'react';
import type { LearnProgress } from '../types/chess';

const STORAGE_KEY = 'evalmate-learn';

const DEFAULT_PROGRESS: LearnProgress = {
  completedIds: [],
};

function getInitialProgress(): LearnProgress {
  if (typeof window === 'undefined') return DEFAULT_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearnProgress>;
    return {
      completedIds: Array.isArray(parsed.completedIds)
        ? parsed.completedIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function makeLearnLevelKey(lessonId: string, levelId: string): string {
  return `${lessonId}:${levelId}`;
}

export function useLearnProgress() {
  const [progress, setProgress] = useState<LearnProgress>(getInitialProgress);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [progress]);

  const isLevelCompleted = useCallback(
    (lessonId: string, levelId: string) =>
      progress.completedIds.includes(makeLearnLevelKey(lessonId, levelId)),
    [progress.completedIds]
  );

  const markLevelCompleted = useCallback((lessonId: string, levelId: string) => {
    const key = makeLearnLevelKey(lessonId, levelId);
    setProgress((prev) => {
      if (prev.completedIds.includes(key)) return prev;
      return {
        ...prev,
        completedIds: [...prev.completedIds, key],
      };
    });
  }, []);

  return {
    progress,
    isLevelCompleted,
    markLevelCompleted,
  };
}