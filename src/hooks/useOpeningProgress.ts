import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type {
  OpeningCourseMeta,
  OpeningLine,
  OpeningLineProgress,
  OpeningProgressState,
} from '../types/openings';
import { tr } from '../i18n/locales';
import { createLocalStorageStore } from '../utils/localStorageStore';

const STORAGE_KEY = 'evalmate-openings';

const SRS_INTERVALS_MS = [
  1000 * 60 * 60 * 4,
  1000 * 60 * 60 * 24,
  1000 * 60 * 60 * 24 * 3,
  1000 * 60 * 60 * 24 * 7,
  1000 * 60 * 60 * 24 * 14,
  1000 * 60 * 60 * 24 * 30,
];

const DEFAULT_STATE: OpeningProgressState = {
  lines: {},
  completedIntros: [],
};

function parseState(raw: string): OpeningProgressState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<OpeningProgressState>;
    if (!parsed.lines || typeof parsed.lines !== 'object') return null;
    return {
      lines: parsed.lines,
      completedIntros: Array.isArray(parsed.completedIntros)
        ? parsed.completedIntros.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

const store = createLocalStorageStore<OpeningProgressState>(
  STORAGE_KEY,
  DEFAULT_STATE,
  parseState
);

export function makeOpeningLineKey(courseId: string, lineId: string): string {
  return `${courseId}:${lineId}`;
}

export function formatNextReview(nextReviewAt: number, now = Date.now()): string {
  const diff = nextReviewAt - now;
  if (diff <= 0) return tr('Due now');
  const hours = Math.round(diff / (1000 * 60 * 60));
  if (hours < 1) return tr('In <1h');
  if (hours < 24) return tr('In {hours}h', { hours });
  const days = Math.round(hours / 24);
  return tr('In {days}d', { days });
}

export function useOpeningProgress() {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_STATE);

  const getLineProgress = useCallback(
    (courseId: string, lineId: string): OpeningLineProgress | null => {
      return state.lines[makeOpeningLineKey(courseId, lineId)] ?? null;
    },
    [state.lines]
  );

  const recordLineReview = useCallback(
    (courseId: string, lineId: string, cleanAttempt: boolean) => {
      const key = makeOpeningLineKey(courseId, lineId);
      const now = Date.now();

      store.set((prev) => {
        const current = prev.lines[key];
        const nextLevel = cleanAttempt
          ? Math.min(SRS_INTERVALS_MS.length - 1, (current?.level ?? -1) + 1)
          : 0;
        const interval = SRS_INTERVALS_MS[nextLevel];

        const nextEntry: OpeningLineProgress = {
          status: nextLevel >= 3 ? 'mastered' : 'learning',
          level: nextLevel,
          nextReviewAt: now + interval,
          mistakesCount: (current?.mistakesCount ?? 0) + (cleanAttempt ? 0 : 1),
          lastPracticedAt: now,
        };

        return {
          ...prev,
          lines: {
            ...prev.lines,
            [key]: nextEntry,
          },
        };
      });
    },
    []
  );

  const getCourseStats = useCallback(
    (courseId: string, _totalLines: number, now = Date.now(), courseLines?: OpeningLine[]) => {
      const prefix = `${courseId}:`;
      let completedCount = 0;
      let masteredCount = 0;
      let dueCount = 0;

      const validLineIds = new Set(courseLines?.map((l) => l.id) ?? []);

      for (const [key, entry] of Object.entries(state.lines)) {
        if (!key.startsWith(prefix)) continue;
        const lineId = key.slice(prefix.length);
        if (courseLines && !validLineIds.has(lineId)) continue;
        completedCount += 1;
        if (entry.status === 'mastered') masteredCount += 1;
        if (entry.nextReviewAt <= now) dueCount += 1;
      }

      return {
        completedCount,
        masteredCount,
        dueCount,
      };
    },
    [state.lines]
  );

  const getTotalDueCount = useCallback(
    (courses: OpeningCourseMeta[], now = Date.now()) => {
      const known = new Set(courses.map((c) => c.id));
      let due = 0;
      for (const [key, entry] of Object.entries(state.lines)) {
        const courseId = key.split(':')[0];
        if (known.has(courseId) && entry.nextReviewAt <= now) {
          due += 1;
        }
      }
      return due;
    },
    [state.lines]
  );

  const isIntroCompleted = useCallback(
    (courseId: string): boolean => {
      return Boolean(state.completedIntros?.includes(courseId));
    },
    [state.completedIntros]
  );

  const markIntroCompleted = useCallback((courseId: string) => {
    store.set((prev) => {
      const existing = prev.completedIntros ?? [];
      if (existing.includes(courseId)) return prev;
      return {
        ...prev,
        completedIntros: [...existing, courseId],
      };
    });
  }, []);

  const pruneCourseLines = useCallback((courseId: string, validLineIds: Set<string>) => {
    const prefix = `${courseId}:`;
    store.set((prev) => {
      let changed = false;
      const nextLines: Record<string, OpeningLineProgress> = {};

      for (const [key, entry] of Object.entries(prev.lines)) {
        if (key.startsWith(prefix)) {
          const lineId = key.slice(prefix.length);
          if (!validLineIds.has(lineId)) {
            changed = true;
            continue;
          }
        }
        nextLines[key] = entry;
      }

      return changed ? { ...prev, lines: nextLines } : prev;
    });
  }, []);

  return useMemo(
    () => ({
      progress: state,
      getLineProgress,
      recordLineReview,
      getCourseStats,
      getTotalDueCount,
      isIntroCompleted,
      markIntroCompleted,
      pruneCourseLines,
    }),
    [
      state,
      getLineProgress,
      recordLineReview,
      getCourseStats,
      getTotalDueCount,
      isIntroCompleted,
      markIntroCompleted,
      pruneCourseLines,
    ]
  );
}
