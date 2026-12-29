import { Router, type Request, type Response } from 'express';

export const explorerRouter = Router();

const EXPLORER_BASE = 'https://explorer.lichess.org';
const LICHESS_WEB_BASE = 'https://lichess.org';
const USER_AGENT = 'EvalMate/1.0 (https://evalmate.app; contact@evalmate.app)';
const REQUEST_TIMEOUT_MS = 12_000;
const MASTERS_TTL_MS = 30 * 60 * 1000;
const LICHESS_TTL_MS = 10 * 60 * 1000;
const PLAYER_TTL_MS = 90 * 1000;
const PGN_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 400;

interface CacheEntry {
  expiresAt: number;
  body: unknown;
}

const cache = new Map<string, CacheEntry>();
let explorerQueue: Promise<unknown> = Promise.resolve();
let cooldownUntil = 0;

function readCache(key: string): unknown | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.body;
}

function writeCache(key: string, body: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (cache.size >= CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, body });
}

function enqueueExplorer<T>(task: () => Promise<T>): Promise<T> {
  const run = explorerQueue.then(task, task);
  explorerQueue = run.catch(() => undefined);
  return run;
}

function resolveToken(req: Request): string | null {
  const clientToken = req.header('x-lichess-token')?.trim();
  if (clientToken && /^[A-Za-z0-9_.-]{8,128}$/.test(clientToken)) {
    return clientToken;
  }
  const envToken = process.env.LICHESS_API_TOKEN?.trim();
  return envToken || null;
}

function sendError(res: Response, status: number, code: string): void {
  res.status(status).json({ code, error: code });
}

function parseLastNdjsonObject(raw: string): unknown {
  const lines = raw.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    try {
      return JSON.parse(trimmed);
    } catch {
      continue;
    }
  }
  return null;
}

async function proxyExplorerJson(
  req: Request,
  res: Response,
  upstreamPath: string,
  cacheKey: string,
  ttlMs: number,
  isNdjson = false
): Promise<void> {
  const cached = readCache(cacheKey);
  if (cached !== null) {
    res.json(cached);
    return;
  }

  if (Date.now() < cooldownUntil) {
    sendError(res, 429, 'rate_limit');
    return;
  }

  const token = resolveToken(req);

  try {
    const result = await enqueueExplorer(async () => {
      if (Date.now() < cooldownUntil) {
        return { status: 429 as const, body: null };
      }

      const headers: Record<string, string> = {
        Accept: isNdjson ? 'application/x-ndjson, application/json' : 'application/json',
        'User-Agent': USER_AGENT,
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const upstream = await fetch(`${EXPLORER_BASE}${upstreamPath}`, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (upstream.status === 401 || upstream.status === 403) {
        return { status: upstream.status, body: null };
      }
      if (upstream.status === 404) {
        return { status: 404, body: null };
      }
      if (upstream.status === 429) {
        const retryAfter = parseInt(upstream.headers.get('Retry-After') ?? '60', 10);
        const waitSec = Number.isNaN(retryAfter) ? 60 : Math.min(120, Math.max(5, retryAfter));
        cooldownUntil = Date.now() + waitSec * 1000;
        return { status: 429, body: null };
      }
      if (!upstream.ok) {
        return { status: 502, body: null };
      }

      if (isNdjson) {
        const text = await upstream.text();
        const parsed = parseLastNdjsonObject(text);
        if (!parsed) return { status: 502, body: null };
        return { status: 200, body: parsed };
      }

      const json: unknown = await upstream.json();
      return { status: 200, body: json };
    });

    if (result.status === 401 || result.status === 403) {
      sendError(res, 401, 'token_required');
      return;
    }
    if (result.status === 404) {
      sendError(res, 404, 'not_found');
      return;
    }
    if (result.status === 429) {
      sendError(res, 429, 'rate_limit');
      return;
    }
    if (result.status !== 200 || !result.body) {
      sendError(res, 502, 'upstream');
      return;
    }

    // Lichess returns { queuePosition: N, moves: [] } while a player's games are
    // still being indexed. Caching that would keep the client polling a stale
    // queued snapshot for the whole TTL, so only cache completed responses.
    const body = result.body as { queuePosition?: number } | null;
    const queued = Boolean(body && typeof body.queuePosition === 'number' && body.queuePosition > 0);
    if (!queued) {
      writeCache(cacheKey, result.body, ttlMs);
    }
    res.json(result.body);
  } catch {
    sendError(res, 502, 'network');
  }
}

explorerRouter.get('/masters', (req: Request, res: Response) => {
  const fen = String(req.query.fen ?? '').trim();
  if (!fen || fen.length > 200) {
    sendError(res, 400, 'invalid_fen');
    return;
  }

  const params = new URLSearchParams({
    fen,
    moves: String(Math.min(20, Math.max(1, parseInt(String(req.query.moves ?? '12'), 10) || 12))),
    topGames: String(Math.min(15, Math.max(0, parseInt(String(req.query.topGames ?? '6'), 10) || 6))),
  });
  if (typeof req.query.since === 'string' && /^\d{4}$/.test(req.query.since)) {
    params.set('since', req.query.since);
  }
  if (typeof req.query.until === 'string' && /^\d{4}$/.test(req.query.until)) {
    params.set('until', req.query.until);
  }

  const qs = params.toString();
  void proxyExplorerJson(req, res, `/masters?${qs}`, `masters:${qs}`, MASTERS_TTL_MS);
});

explorerRouter.get('/lichess', (req: Request, res: Response) => {
  const fen = String(req.query.fen ?? '').trim();
  if (!fen || fen.length > 200) {
    sendError(res, 400, 'invalid_fen');
    return;
  }

  const params = new URLSearchParams({
    fen,
    variant: 'standard',
    moves: String(Math.min(20, Math.max(1, parseInt(String(req.query.moves ?? '12'), 10) || 12))),
    recentGames: String(Math.min(8, Math.max(0, parseInt(String(req.query.recentGames ?? '4'), 10) || 4))),
    topGames: String(Math.min(4, Math.max(0, parseInt(String(req.query.topGames ?? '4'), 10) || 4))),
  });
  if (typeof req.query.speeds === 'string' && req.query.speeds.trim()) {
    params.set('speeds', req.query.speeds.trim());
  }
  if (typeof req.query.ratings === 'string' && req.query.ratings.trim()) {
    params.set('ratings', req.query.ratings.trim());
  }

  const qs = params.toString();
  void proxyExplorerJson(req, res, `/lichess?${qs}`, `lichess:${qs}`, LICHESS_TTL_MS);
});

explorerRouter.get('/player', (req: Request, res: Response) => {
  const fen = String(req.query.fen ?? '').trim();
  const player = String(req.query.player ?? '').trim().replace(/^@/, '');
  const color = req.query.color === 'black' ? 'black' : 'white';

  if (!fen || fen.length > 200) {
    sendError(res, 400, 'invalid_fen');
    return;
  }
  if (!/^[A-Za-z0-9_-]{1,50}$/.test(player)) {
    sendError(res, 400, 'invalid_username');
    return;
  }

  const params = new URLSearchParams({
    fen,
    player,
    color,
    variant: 'standard',
    moves: String(Math.min(20, Math.max(1, parseInt(String(req.query.moves ?? '12'), 10) || 12))),
    recentGames: String(Math.min(8, Math.max(0, parseInt(String(req.query.recentGames ?? '4'), 10) || 4))),
  });
  if (typeof req.query.speeds === 'string' && req.query.speeds.trim()) {
    params.set('speeds', req.query.speeds.trim());
  }

  const qs = params.toString();
  void proxyExplorerJson(req, res, `/player?${qs}`, `player:${qs}`, PLAYER_TTL_MS, true);
});

explorerRouter.get('/pgn/:source/:gameId', async (req: Request, res: Response) => {
  const source = req.params.source === 'masters' ? 'masters' : 'lichess';
  const gameId = String(req.params.gameId ?? '').trim();
  if (!/^[A-Za-z0-9]{8,16}$/.test(gameId)) {
    sendError(res, 400, 'invalid_game_id');
    return;
  }

  const cacheKey = `pgn:${source}:${gameId}`;
  const cached = readCache(cacheKey);
  if (typeof cached === 'string') {
    res.type('application/x-chess-pgn').send(cached);
    return;
  }

  const token = resolveToken(req);
  const url =
    source === 'masters'
      ? `${EXPLORER_BASE}/masters/pgn/${encodeURIComponent(gameId)}`
      : `${LICHESS_WEB_BASE}/game/export/${encodeURIComponent(gameId)}?clocks=false&evals=false`;

  try {
    const pgn = await enqueueExplorer(async () => {
      const headers: Record<string, string> = {
        Accept: 'application/x-chess-pgn, text/plain',
        'User-Agent': USER_AGENT,
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const upstream = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!upstream.ok) return { status: upstream.status, text: '' };
      return { status: 200, text: await upstream.text() };
    });

    if (pgn.status === 401 || pgn.status === 403) {
      sendError(res, 401, 'token_required');
      return;
    }
    if (pgn.status === 404) {
      sendError(res, 404, 'not_found');
      return;
    }
    if (pgn.status === 429) {
      sendError(res, 429, 'rate_limit');
      return;
    }
    if (pgn.status !== 200 || !pgn.text.trim()) {
      sendError(res, 502, 'upstream');
      return;
    }

    writeCache(cacheKey, pgn.text, PGN_TTL_MS);
    res.type('application/x-chess-pgn').send(pgn.text);
  } catch {
    sendError(res, 502, 'network');
  }
});