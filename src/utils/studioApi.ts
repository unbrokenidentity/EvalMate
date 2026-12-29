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

export interface SubmitPublicStudyResponse extends ServerStudyResponse {
  addedToCatalog: boolean;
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

const REQUEST_TIMEOUT_MS = 10_000;
const LONG_REQUEST_TIMEOUT_MS = 30_000;

function isTimeoutError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'TimeoutError'
  );
}

async function fetchWithTimeoutRetry(
  url: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const attempt = () => fetch(url, { signal: AbortSignal.timeout(timeoutMs) });

  try {
    const res = await attempt();
    if (res.status < 500) return res;
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
  }

  return attempt();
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
    const res = await fetchWithTimeoutRetry(url);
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
  const res = await fetchWithTimeoutRetry(
    `${API_BASE}/api/studies/${encodeURIComponent(studyId)}${suffix}`,
    forceRefresh ? LONG_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(tr('Server error ({status})', { status: res.status }));
  }
  return (await res.json()) as ServerStudyResponse;
}

export async function submitPublicStudyToServer(
  studyId: string
): Promise<SubmitPublicStudyResponse> {
  const res = await fetch(`${API_BASE}/api/studies/public`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urlOrId: studyId }),
    signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS),
  });

  const data = (await res.json().catch(() => null)) as
    | (SubmitPublicStudyResponse & { error?: string })
    | null;
  if (!res.ok) {
    throw new Error(data?.error || tr('Server error ({status})', { status: res.status }));
  }
  if (!data) {
    throw new Error(tr('Server error ({status})', { status: res.status }));
  }
  return { ...data, addedToCatalog: Boolean(data.addedToCatalog) };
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