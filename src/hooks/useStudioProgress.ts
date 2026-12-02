import { useCallback, useEffect, useState } from 'react';
import type { RecentStudioEntry } from '../types/studio';

interface StudioProgressState {
  completedChapters: string[]; // `${studyId}:${chapterId}`
  recentStudies: RecentStudioEntry[];
}

const STORAGE_KEY = 'evalmate-studio';
const MAX_RECENT = 15;

const DEFAULT_STATE: StudioProgressState = {
  completedChapters: [],
  recentStudies: [],
};

function getInitialState(): StudioProgressState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudioProgressState>;
    return {
      completedChapters: Array.isArray(parsed.completedChapters)
        ? parsed.completedChapters.filter((id): id is string => typeof id === 'string')
        : [],
      recentStudies: Array.isArray(parsed.recentStudies)
        ? parsed.recentStudies.filter(
            (item): item is RecentStudioEntry =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              typeof item.chaptersCount === 'number'
          )
        : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function makeStudioChapterKey(studyId: string, chapterId: string): string {
  return `${studyId}:${chapterId}`;
}

export function useStudioProgress() {
  const [state, setState] = useState<StudioProgressState>(getInitialState);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  const isChapterCompleted = useCallback(
    (studyId: string, chapterId: string) =>
      state.completedChapters.includes(makeStudioChapterKey(studyId, chapterId)),
    [state.completedChapters]
  );

  const markChapterCompleted = useCallback((studyId: string, chapterId: string) => {
    const key = makeStudioChapterKey(studyId, chapterId);
    setState((prev) => {
      if (prev.completedChapters.includes(key)) return prev;
      return {
        ...prev,
        completedChapters: [...prev.completedChapters, key],
      };
    });
  }, []);

  const recordRecentStudy = useCallback((entry: Omit<RecentStudioEntry, 'lastOpenedAt'>) => {
    setState((prev) => {
      const filtered = prev.recentStudies.filter((r) => r.id !== entry.id);
      const next: RecentStudioEntry[] = [
        { ...entry, lastOpenedAt: Date.now() },
        ...filtered,
      ].slice(0, MAX_RECENT);
      return { ...prev, recentStudies: next };
    });
  }, []);

  return {
    completedChapters: state.completedChapters,
    recentStudies: state.recentStudies,
    isChapterCompleted,
    markChapterCompleted,
    recordRecentStudy,
  };
}