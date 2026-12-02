interface CachedStudyPayload {
  id: string;
  rawPgn: string;
  fetchedAt: number;
}

const CACHE_PREFIX = 'evalmate-studio-pgn:';
const INDEX_KEY = 'evalmate-studio-cache-index';
const MAX_CACHED_STUDIES = 25;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function readIndex(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeIndex(ids: string[]): void {
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedStudyPgn(
  studyId: string,
  ignoreTtl = false
): CachedStudyPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${studyId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStudyPayload>;
    if (typeof parsed.rawPgn !== 'string' || typeof parsed.fetchedAt !== 'number') {
      return null;
    }
    if (!ignoreTtl && Date.now() - parsed.fetchedAt > CACHE_TTL_MS) {
      return null;
    }
    return {
      id: studyId,
      rawPgn: parsed.rawPgn,
      fetchedAt: parsed.fetchedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedStudyPgn(studyId: string, rawPgn: string, fetchedAt = Date.now()): void {
  if (typeof window === 'undefined') return;

  const nextIds = [...readIndex().filter((id) => id !== studyId), studyId];
  while (nextIds.length > MAX_CACHED_STUDIES) {
    const oldest = nextIds.shift();
    if (oldest) {
      try {
        window.localStorage.removeItem(`${CACHE_PREFIX}${oldest}`);
      } catch {
        // ignore
      }
    }
  }

  try {
    const payload: CachedStudyPayload = { id: studyId, rawPgn, fetchedAt };
    window.localStorage.setItem(`${CACHE_PREFIX}${studyId}`, JSON.stringify(payload));
    writeIndex(nextIds);
  } catch {
    // If quota exceeded, evict oldest entries and retry once
    const trimmed = nextIds.slice(-5);
    for (const id of nextIds) {
      if (!trimmed.includes(id)) {
        window.localStorage.removeItem(`${CACHE_PREFIX}${id}`);
      }
    }
    writeIndex(trimmed);
  }
}