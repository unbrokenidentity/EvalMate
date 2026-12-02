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

export function useLearnProgress() {
  const [progress, setProgress] = useState<LearnProgress>(getInitialProgress);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [progress]);

  const markCompleted = useCallback((lessonId: string) => {
    setProgress((prev) => {
      if (prev.completedIds.includes(lessonId)) return prev;
      return {
        ...prev,
        completedIds: [...prev.completedIds, lessonId],
      };
    });
  }, []);

  return {
    progress,
    markCompleted,
  };
}