import type { CuratedStudyMeta, StudioCategoryId, StudioDefaultMode } from '../types/studio';
import { clearCatalogCache, saveCachedCatalog } from './studioCache';
import { tr } from '../i18n/locales';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://localhost:4000';

export interface CatalogResponse {
  items: CuratedStudyMeta[];
  total: number;
  page: number;
  totalPages: number;
}

export interface ServerStudyResponse {
  id: string;
  title: string;
  author: string | null;
  category: StudioCategoryId;
  level: string;
  description: string;
  tags: string[];
  defaultMode: StudioDefaultMode;
  chapterModes?: Record<string, StudioDefaultMode>;
  chaptersCount: number;
  views: number;
  rawPgn: string;
  sourceFetchedAt: string;
}

export interface BatchImportResponse {
  ok: boolean;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  imported: string[];
  skipped: string[];
  failed: Array<{ input: string; error: string }>;
}

const inflightCatalogRequests = new Map<string, Promise<CatalogResponse>>();

export async function fetchStudiesCatalog(params: {
  category: StudioCategoryId | 'all';
  q: string;
  sort: 'popular' | 'recent' | 'title';
  page: number;
  limit?: number;
}): Promise<CatalogResponse> {
  const qs = new URLSearchParams({
    category: params.category,
    q: params.q,
    sort: params.sort,
    page: String(params.page),
    limit: String(params.limit ?? 24),
  });

  const url = `${API_BASE}/api/studies?${qs.toString()}`;
  const existing = inflightCatalogRequests.get(url);
  if (existing) return existing;

  const req = (async () => {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(tr('Catalog error ({status})', { status: res.status }));
    }
    const data = (await res.json()) as CatalogResponse;
    saveCachedCatalog(
      {
        category: params.category,
        q: params.q,
        sort: params.sort,
        page: params.page,
      },
      data
    );
    return data;
  })();

  inflightCatalogRequests.set(url, req);
  try {
    return await req;
  } finally {
    inflightCatalogRequests.delete(url);
  }
}

export function prefetchStudiesCatalog(): Promise<void> {
  return fetchStudiesCatalog({
    category: 'all',
    q: '',
    sort: 'popular',
    page: 1,
    limit: 24,
  })
    .then(() => undefined)
    .catch(() => undefined);
}

export async function fetchStudyFromServer(
  studyId: string,
  forceRefresh = false
): Promise<ServerStudyResponse | null> {
  const suffix = forceRefresh ? '?refresh=1' : '';
  const res = await fetch(`${API_BASE}/api/studies/${encodeURIComponent(studyId)}${suffix}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(tr('Server error ({status})', { status: res.status }));
  }
  return (await res.json()) as ServerStudyResponse;
}

export async function adminBatchImportStudies(
  adminKey: string,
  payload: {
    urls?: string[];
    username?: string;
    category: StudioCategoryId | 'auto';
    level: string;
    defaultMode: StudioDefaultMode | 'auto';
    skipExisting: boolean;
  }
): Promise<BatchImportResponse> {
  const res = await fetch(`${API_BASE}/api/admin/studies/import-batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-key': adminKey,
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as BatchImportResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || tr('Import failed ({status})', { status: res.status }));
  }
  if (data.importedCount > 0) {
    clearCatalogCache();
  }
  return data;
}