import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { RecentStudioEntry } from '../types/studio';
import { createLocalStorageStore } from '../utils/localStorageStore';

interface StudioProgressState {
  completedChapters: string[];
  recentStudies: RecentStudioEntry[];
}

const STORAGE_KEY = 'evalmate-studio';
const MAX_RECENT = 15;

const DEFAULT_STATE: StudioProgressState = {
  completedChapters: [],
  recentStudies: [],
};

function parseState(raw: string): StudioProgressState | null {
  try {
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
    return null;
  }
}

const store = createLocalStorageStore<StudioProgressState>(
  STORAGE_KEY,
  DEFAULT_STATE,
  parseState
);

export function makeStudioChapterKey(studyId: string, chapterId: string): string {
  return `${studyId}:${chapterId}`;
}

export function useStudioProgress() {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_STATE);

  const isChapterCompleted = useCallback(
    (studyId: string, chapterId: string) =>
      state.completedChapters.includes(makeStudioChapterKey(studyId, chapterId)),
    [state.completedChapters]
  );

  const markChapterCompleted = useCallback((studyId: string, chapterId: string) => {
    const key = makeStudioChapterKey(studyId, chapterId);
    store.set((prev) => {
      if (prev.completedChapters.includes(key)) return prev;
      return {
        ...prev,
        completedChapters: [...prev.completedChapters, key],
      };
    });
  }, []);

  const recordRecentStudy = useCallback((entry: Omit<RecentStudioEntry, 'lastOpenedAt'>) => {
    store.set((prev) => {
      const filtered = prev.recentStudies.filter((r) => r.id !== entry.id);
      const next: RecentStudioEntry[] = [
        { ...entry, lastOpenedAt: Date.now() },
        ...filtered,
      ].slice(0, MAX_RECENT);
      return { ...prev, recentStudies: next };
    });
  }, []);

  return useMemo(
    () => ({
      completedChapters: state.completedChapters,
      recentStudies: state.recentStudies,
      isChapterCompleted,
      markChapterCompleted,
      recordRecentStudy,
    }),
    [state, isChapterCompleted, markChapterCompleted, recordRecentStudy]
  );
}
