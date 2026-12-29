import { tr } from '../i18n/locales';
import type { ExplorerFilters, ExplorerResponse } from '../types/explorer';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://localhost:4000';
const EXPLORER_PROXY_BASE = `${API_BASE}/api/explorer`;
const DIRECT_EXPLORER_BASE = 'https://explorer.lichess.org';
const TOKEN_STORAGE_KEY = 'evalmate-lichess-token';

const responseCache = new Map<string, ExplorerResponse>();
const MAX_CACHE = 250;

export class ExplorerError extends Error {
  code: 'token_required' | 'rate_limit' | 'not_found' | 'network';

  constructor(
    code: 'token_required' | 'rate_limit' | 'not_found' | 'network',
    message: string
  ) {
    super(message);
    this.code = code;
  }
}

export function getSavedLichessToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveLichessToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = token.trim();
    if (clean) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

function buildExplorerQuery(fen: string, filters: ExplorerFilters): {
  endpoint: string;
  params: URLSearchParams;
} {
  if (filters.db === 'masters') {
    return {
      endpoint: '/masters',
      params: new URLSearchParams({
        fen,
        moves: '12',
        topGames: '6',
      }),
    };
  }

  if (filters.db === 'player') {
    const params = new URLSearchParams({
      fen,
      player: filters.player.trim().replace(/^@/, ''),
      color: filters.playerColor,
      moves: '12',
      recentGames: '6',
    });
    if (filters.speeds.length > 0 && filters.speeds.length < 4) {
      params.set('speeds', filters.speeds.join(','));
    }
    return { endpoint: '/player', params };
  }

  const params = new URLSearchParams({
    fen,
    moves: '12',
    recentGames: '4',
    topGames: '4',
  });
  if (filters.speeds.length > 0 && filters.speeds.length < 4) {
    params.set('speeds', filters.speeds.join(','));
  }
  if (filters.ratings.length > 0 && filters.ratings.length < 8) {
    params.set('ratings', filters.ratings.join(','));
  }
  return { endpoint: '/lichess', params };
}

function parseLastNdjson(text: string): ExplorerResponse | null {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    try {
      return JSON.parse(trimmed) as ExplorerResponse;
    } catch {
      continue;
    }
  }
  return null;
}

export async function fetchOpeningExplorer(
  fen: string,
  filters: ExplorerFilters,
  signal?: AbortSignal
): Promise<ExplorerResponse> {
  if (filters.db === 'player' && !filters.player.trim()) {
    return { white: 0, draws: 0, black: 0, moves: [], recentGames: [] };
  }

  const { endpoint, params } = buildExplorerQuery(fen, filters);
  const qs = params.toString();
  const token = getSavedLichessToken();
  const cacheKey = `${endpoint}?${qs}:${token ? 'auth' : 'anon'}`;

  const cached = responseCache.get(cacheKey);
  if (cached) return cached;

  const proxyHeaders: Record<string, string> = { Accept: 'application/json' };
  if (token) proxyHeaders['x-lichess-token'] = token;

  let proxyRes: Response | null = null;
  try {
    proxyRes = await fetch(`${EXPLORER_PROXY_BASE}${endpoint}?${qs}`, {
      headers: proxyHeaders,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    proxyRes = null;
  }

  if (proxyRes) {
    if (proxyRes.ok) {
      const data = (await proxyRes.json()) as ExplorerResponse;
      if (!data.queuePosition) {
        if (responseCache.size >= MAX_CACHE) {
          const oldest = responseCache.keys().next().value;
          if (oldest !== undefined) responseCache.delete(oldest);
        }
        responseCache.set(cacheKey, data);
      }
      return data;
    }

    let code: string | undefined;
    try {
      const errJson = (await proxyRes.clone().json()) as { code?: string };
      code = errJson.code;
    } catch {
      code = undefined;
    }

    if (code === 'token_required' || proxyRes.status === 401 || proxyRes.status === 403) {
      throw new ExplorerError(
        'token_required',
        tr('Lichess Opening Explorer requires a personal Lichess API token.')
      );
    }
    if (code === 'rate_limit' || proxyRes.status === 429) {
      throw new ExplorerError(
        'rate_limit',
        tr('Lichess rate limit reached. Wait a few seconds and try again.')
      );
    }
    if (proxyRes.status === 404) {
      throw new ExplorerError('not_found', tr('No opening data found for this query.'));
    }
  }

  if (!token) {
    throw new ExplorerError(
      'network',
      tr('Could not reach Opening Explorer server. Check your connection or add a Lichess token.')
    );
  }

  const directParams = new URLSearchParams(params);
  if (endpoint !== '/masters') {
    directParams.set('variant', 'standard');
  }
  const directRes = await fetch(`${DIRECT_EXPLORER_BASE}${endpoint}?${directParams.toString()}`, {
    headers: {
      Accept: endpoint === '/player' ? 'application/x-ndjson, application/json' : 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal,
  });

  if (directRes.status === 401 || directRes.status === 403) {
    throw new ExplorerError(
      'token_required',
      tr('Invalid or expired Lichess API token.')
    );
  }
  if (directRes.status === 429) {
    throw new ExplorerError(
      'rate_limit',
      tr('Lichess rate limit reached. Wait a few seconds and try again.')
    );
  }
  if (!directRes.ok) {
    throw new ExplorerError('network', tr('Explorer error ({status}).', { status: directRes.status }));
  }

  const data =
    endpoint === '/player'
      ? parseLastNdjson(await directRes.text())
      : ((await directRes.json()) as ExplorerResponse);

  if (!data) {
    throw new ExplorerError('network', tr('Invalid response from Opening Explorer.'));
  }

  if (!data.queuePosition) {
    if (responseCache.size >= MAX_CACHE) {
      const oldest = responseCache.keys().next().value;
      if (oldest !== undefined) responseCache.delete(oldest);
    }
    responseCache.set(cacheKey, data);
  }
  return data;
}

export async function fetchExplorerGamePgn(
  source: 'masters' | 'lichess',
  gameId: string,
  signal?: AbortSignal
): Promise<string> {
  const token = getSavedLichessToken();
  const headers: Record<string, string> = {};
  if (token) headers['x-lichess-token'] = token;

  try {
    const res = await fetch(
      `${EXPLORER_PROXY_BASE}/pgn/${source}/${encodeURIComponent(gameId)}`,
      { headers, signal }
    );
    if (res.ok) {
      return await res.text();
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  const directUrl =
    source === 'masters'
      ? `${DIRECT_EXPLORER_BASE}/masters/pgn/${encodeURIComponent(gameId)}`
      : `https://lichess.org/game/export/${encodeURIComponent(gameId)}?clocks=false&evals=false`;

  const directRes = await fetch(directUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!directRes.ok) {
    throw new Error(tr('Could not load game PGN ({status}).', { status: directRes.status }));
  }
  return await directRes.text();
}