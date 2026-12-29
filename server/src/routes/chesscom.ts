import { Router, type NextFunction, type Request, type Response } from 'express';

export const chesscomRouter = Router();

const UPSTREAM_BASE = 'https://api.chess.com/pub';
const USER_AGENT = 'EvalMate/1.0 (https://evalmate.app; contact@evalmate.app)';
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;
const YEAR_PATTERN = /^\d{4}$/;
const MONTH_PATTERN = /^(0[1-9]|1[0-2])$/;
const REQUEST_TIMEOUT_MS = 10_000;
const SHORT_CACHE_TTL_MS = 15 * 1000;
const ARCHIVE_MONTH_TTL_MS = 60 * 60 * 1000;
const CACHE_LIMIT = 300;

interface CacheEntry {
  expiresAt: number;
  body: unknown;
}

const responseCache = new Map<string, CacheEntry>();

function readCache(key: string): unknown | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return entry.body;
}

function writeCache(key: string, body: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (responseCache.size >= CACHE_LIMIT) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { expiresAt: Date.now() + ttlMs, body });
}

function sendError(res: Response, status: number, code: string): void {
  res.status(status).json({ code, error: code });
}

function validateUsername(req: Request, res: Response, next: NextFunction): void {
  const username = String(req.params.username ?? '');
  if (!USERNAME_PATTERN.test(username)) {
    sendError(res, 400, 'invalid_username');
    return;
  }
  next();
}

async function proxyChessCom(
  res: Response,
  upstreamPath: string,
  cacheKey: string,
  ttlMs = SHORT_CACHE_TTL_MS,
  bypassCache = false
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (!bypassCache && ttlMs > 0) {
    const cached = readCache(cacheKey);
    if (cached !== null) {
      res.json(cached);
      return;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${UPSTREAM_BASE}${upstreamPath}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });

    if (upstream.status === 404) {
      sendError(res, 404, 'not_found');
      return;
    }
    if (upstream.status === 429) {
      sendError(res, 429, 'rate_limit');
      return;
    }
    if (!upstream.ok) {
      sendError(res, 502, 'upstream');
      return;
    }

    const body: unknown = await upstream.json();
    writeCache(cacheKey, body, ttlMs);
    res.json(body);
  } catch {
    sendError(res, 502, 'network');
  } finally {
    clearTimeout(timer);
  }
}

chesscomRouter.get('/player/:username', validateUsername, (req: Request, res: Response) => {
  const username = String(req.params.username);
  const bypass = req.query.refresh === '1';
  void proxyChessCom(
    res,
    `/player/${encodeURIComponent(username)}`,
    `profile:${username.toLowerCase()}`,
    SHORT_CACHE_TTL_MS,
    bypass
  );
});

chesscomRouter.get('/player/:username/stats', validateUsername, (req: Request, res: Response) => {
  const username = String(req.params.username);
  const bypass = req.query.refresh === '1';
  void proxyChessCom(
    res,
    `/player/${encodeURIComponent(username)}/stats`,
    `stats:${username.toLowerCase()}`,
    SHORT_CACHE_TTL_MS,
    bypass
  );
});

chesscomRouter.get(
  '/player/:username/games/archives',
  validateUsername,
  (req: Request, res: Response) => {
    const username = String(req.params.username);
    const bypass = req.query.refresh === '1';
    void proxyChessCom(
      res,
      `/player/${encodeURIComponent(username)}/games/archives`,
      `archives:${username.toLowerCase()}`,
      SHORT_CACHE_TTL_MS,
      bypass
    );
  }
);

chesscomRouter.get(
  '/player/:username/games/:year/:month',
  validateUsername,
  (req: Request, res: Response) => {
    const username = String(req.params.username);
    const year = String(req.params.year ?? '');
    const month = String(req.params.month ?? '');
    if (!YEAR_PATTERN.test(year) || !MONTH_PATTERN.test(month)) {
      sendError(res, 400, 'invalid_request');
      return;
    }
    const now = new Date();
    const isCurrentMonth =
      Number(year) === now.getUTCFullYear() &&
      Number(month) === now.getUTCMonth() + 1;
    const bypass = req.query.refresh === '1';
    const ttl = isCurrentMonth ? 0 : ARCHIVE_MONTH_TTL_MS;
    void proxyChessCom(
      res,
      `/player/${encodeURIComponent(username)}/games/${year}/${month}`,
      `games:${username.toLowerCase()}:${year}/${month}`,
      ttl,
      bypass
    );
  }
);
