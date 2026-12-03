import type { CuratedStudyMeta, StudioCategoryId, StudioDefaultMode } from '../types/studio';

interface CachedStudyPayload {
  id: string;
  rawPgn: string;
  fetchedAt: number;
  chapterModes?: Record<string, StudioDefaultMode>;
  meta?: CuratedStudyMeta;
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

export function hasCachedStudy(studyId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(studyId);
  } catch {
    return false;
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
      chapterModes: parsed.chapterModes,
    };
  } catch {
    return null;
  }
}

export function saveCachedStudyPgn(studyId: string, rawPgn: string, fetchedAt = Date.now(), chapterModes?: Record<string, StudioDefaultMode>, meta?: CuratedStudyMeta): void {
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
    const payload: CachedStudyPayload = { id: studyId, rawPgn, fetchedAt, chapterModes, meta };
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

export interface CatalogCacheEntry {
  items: CuratedStudyMeta[];
  total: number;
  page: number;
  totalPages: number;
  cachedAt: number;
}

const CATALOG_CACHE_PREFIX = 'evalmate-studio-catalog:';
const CATALOG_TTL_MS = 1000 * 60 * 60 * 24;
const catalogMemoryCache = new Map<string, CatalogCacheEntry>();

function makeCatalogKey(params: {
  category: StudioCategoryId | 'all';
  q: string;
  sort: 'popular' | 'recent' | 'title';
  page: number;
}): string {
  return `${params.category}:${params.sort}:${params.page}:${params.q.trim().toLowerCase()}`;
}

export function getCachedCatalog(params: {
  category: StudioCategoryId | 'all';
  q: string;
  sort: 'popular' | 'recent' | 'title';
  page: number;
}): CatalogCacheEntry | null {
  const key = makeCatalogKey(params);
  const mem = catalogMemoryCache.get(key);
  if (mem && Date.now() - mem.cachedAt <= CATALOG_TTL_MS) {
    return mem;
  }

  if (typeof window === 'undefined' || params.q.trim() !== '') return null;
  try {
    const raw = window.localStorage.getItem(`${CATALOG_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogCacheEntry>;
    if (
      !Array.isArray(parsed.items) ||
      typeof parsed.total !== 'number' ||
      typeof parsed.page !== 'number' ||
      typeof parsed.totalPages !== 'number' ||
      typeof parsed.cachedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.cachedAt > CATALOG_TTL_MS) {
      return null;
    }
    const entry: CatalogCacheEntry = {
      items: parsed.items,
      total: parsed.total,
      page: parsed.page,
      totalPages: parsed.totalPages,
      cachedAt: parsed.cachedAt,
    };
    catalogMemoryCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

export function saveCachedCatalog(
  params: {
    category: StudioCategoryId | 'all';
    q: string;
    sort: 'popular' | 'recent' | 'title';
    page: number;
  },
  data: {
    items: CuratedStudyMeta[];
    total: number;
    page: number;
    totalPages: number;
  }
): void {
  const key = makeCatalogKey(params);
  const entry: CatalogCacheEntry = {
    items: data.items,
    total: data.total,
    page: data.page,
    totalPages: data.totalPages,
    cachedAt: Date.now(),
  };
  catalogMemoryCache.set(key, entry);

  if (typeof window === 'undefined' || params.q.trim() !== '' || params.page > 2) {
    return;
  }
  try {
    window.localStorage.setItem(`${CATALOG_CACHE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    return;
  }
}

export function clearCatalogCache(): void {
  catalogMemoryCache.clear();
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CATALOG_CACHE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    return;
  }
}

export function getAllCachedStudyMetas(): CuratedStudyMeta[] {
  const ids = readIndex();
  const result: CuratedStudyMeta[] = [];

  for (const id of ids) {
    const entry = getCachedStudyPgn(id, true);
    if (entry?.meta) {
      result.push(entry.meta);
    }
  }
  return result;
}