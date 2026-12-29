import type { EvalInfo } from '../types/chess';
import type { CachedEval } from './evalCache';
import { normalizeScoreToWhite, parseUciMove } from './uci';

interface CloudEvalPv {
  moves: string;
  cp?: number;
  mate?: number;
}

interface CloudEvalResponse {
  depth?: number;
  pvs?: CloudEvalPv[];
}

interface PrefetchCloudOptions {
  batchSize?: number;
  isCancelled?: () => boolean;
}

interface CloudEvalLine {
  multipv: number;
  depth: number;
  evalInfo: EvalInfo | null;
  pv: string[];
}

const CLOUD_TIMEOUT_MS = 900;
const MAX_CONSECUTIVE_FAILURES = 2;
const FAILURE_COOLDOWN_MS = 5 * 60_000;
const cache = new Map<string, CachedEval>();
const multiCache = new Map<string, CloudEvalLine[] | null>();
const inFlight = new Map<string, Promise<unknown>>();
let disabledUntil = 0;
let consecutiveFailures = 0;

function movesFromPv(pv: CloudEvalPv | undefined): string[] {
  if (!pv?.moves) return [];
  return pv.moves.split(/\s+/).filter(Boolean);
}

function evalFromPv(pv: CloudEvalPv | undefined, fen: string): EvalInfo | null {
  if (!pv) return null;
  if (typeof pv.mate === 'number') {
    return normalizeScoreToWhite({ type: 'mate', value: pv.mate }, fen);
  }
  if (typeof pv.cp === 'number') {
    return normalizeScoreToWhite({ type: 'cp', value: pv.cp }, fen);
  }
  return null;
}

function isCandidateFen(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function triggerRateLimitCooldown(): void {
  consecutiveFailures = MAX_CONSECUTIVE_FAILURES;
  disabledUntil = Date.now() + FAILURE_COOLDOWN_MS;
}

function recordFailure(): void {
  consecutiveFailures += 1;
  if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    disabledUntil = Date.now() + FAILURE_COOLDOWN_MS;
  }
}

function storeCloudEval(fen: string, value: CachedEval): void {
  if (cache.size > 400) cache.clear();
  cache.set(fen, value);
}

function storeMultiCloudEval(key: string, value: CloudEvalLine[] | null): void {
  if (multiCache.size > 400) multiCache.clear();
  multiCache.set(key, value);
}

async function fetchCloudEval(fen: string): Promise<CachedEval | null> {
  if (typeof fetch !== 'function' || Date.now() < disabledUntil) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS) : null;

  try {
    const res = await fetch(
      `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=5`,
      { signal: controller?.signal }
    );
    if (!res.ok) {
      if (res.status === 404) {
        consecutiveFailures = 0;
        storeCloudEval(fen, {
          evalInfo: { type: 'cp', value: 0 },
          bestMove: null,
          secondBestEval: null,
          pv: [],
          depth: 0,
          hasMultiPv: true,
        });
      } else if (res.status === 429) {
        triggerRateLimitCooldown();
      } else {
        recordFailure();
      }
      return null;
    }
    consecutiveFailures = 0;
    const data = (await res.json()) as CloudEvalResponse;
    const pvs = data.pvs ?? [];
    const firstEval = evalFromPv(pvs[0], fen);
    const firstPv = movesFromPv(pvs[0]);
    const depth = data.depth ?? 0;
    if (!firstEval || firstPv.length === 0 || depth <= 0) return null;

    const secondEval = evalFromPv(pvs[1], fen);
    const result: CachedEval = {
      evalInfo: firstEval,
      bestMove: parseUciMove(firstPv[0]),
      secondBestEval: secondEval,
      pv: firstPv.slice(0, 12),
      depth,
      hasMultiPv: true,
    };
    storeCloudEval(fen, result);
    return result;
  } catch {
    recordFailure();
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function fetchCloudEvalMulti(fen: string, multiPv: number): Promise<CloudEvalLine[] | null> {
  if (typeof fetch !== 'function' || Date.now() < disabledUntil) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS) : null;

  try {
    const res = await fetch(
      `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`,
      { signal: controller?.signal }
    );
    if (!res.ok) {
      if (res.status === 404) {
        consecutiveFailures = 0;
        return null;
      }
      if (res.status === 429) {
        triggerRateLimitCooldown();
        return null;
      }
      recordFailure();
      return null;
    }
    consecutiveFailures = 0;
    const data = (await res.json()) as CloudEvalResponse;
    const pvs = data.pvs ?? [];
    const depth = data.depth ?? 0;
    if (depth <= 0 || pvs.length === 0) return null;

    const lines: CloudEvalLine[] = [];
    for (let i = 0; i < pvs.length && i < multiPv; i++) {
      const pv = pvs[i];
      const evalInfo = evalFromPv(pv, fen);
      const moves = movesFromPv(pv);
      if (!evalInfo || moves.length === 0) continue;
      lines.push({
        multipv: i + 1,
        depth,
        evalInfo,
        pv: moves.slice(0, 12),
      });
    }
    return lines.length > 0 ? lines : null;
  } catch {
    recordFailure();
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export function getCachedCloudEval(fen: string): CachedEval | null {
  return cache.get(fen) ?? null;
}

export async function lookupCloudEval(fen: string): Promise<CachedEval | null> {
  const cached = cache.get(fen);
  if (cached) return cached;
  if (Date.now() < disabledUntil || !isCandidateFen()) return null;

  const pending = inFlight.get(fen);
  if (pending) return pending as Promise<CachedEval | null>;

  const request = fetchCloudEval(fen);
  inFlight.set(fen, request);
  try {
    return await request;
  } finally {
    inFlight.delete(fen);
  }
}

export async function lookupCloudEvalMulti(
  fen: string,
  multiPv: number
): Promise<CloudEvalLine[] | null> {
  const key = `${fen}|${multiPv}`;
  const cached = multiCache.get(key);
  if (cached !== undefined) return cached;
  if (Date.now() < disabledUntil || !isCandidateFen()) return null;

  const pending = inFlight.get(key);
  if (pending) return pending as Promise<CloudEvalLine[] | null>;

  const request = fetchCloudEvalMulti(fen, multiPv);
  inFlight.set(key, request);
  try {
    const result = await request;
    if (result !== null || Date.now() >= disabledUntil) {
      storeMultiCloudEval(key, result);
    }
    return result;
  } finally {
    inFlight.delete(key);
  }
}

export async function prefetchCloudEvals(
  fens: string[],
  options?: PrefetchCloudOptions
): Promise<void> {
  const pending: string[] = [];
  const seen = new Set<string>();
  for (const fen of fens) {
    if (seen.has(fen)) continue;
    seen.add(fen);
    if (!isCandidateFen()) continue;
    if (cache.has(fen) || inFlight.has(fen)) continue;
    pending.push(fen);
  }
  if (pending.length === 0) return;

  const rawBatch = options?.batchSize ?? 1;
  const batchSize = Math.max(1, Math.min(4, rawBatch));
  for (let i = 0; i < pending.length; i += batchSize) {
    if (options?.isCancelled?.() || Date.now() < disabledUntil) return;
    const batch = pending.slice(i, i + batchSize);
    await Promise.all(batch.map((fen) => lookupCloudEval(fen)));
    if (i + batchSize < pending.length && Date.now() < disabledUntil) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}