import type { NextFunction, Request, Response } from 'express';
import { RateLimitBucketModel } from '../models/RateLimitBucket.js';
import { connectToDatabase } from './db.js';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  prefix?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const PERSISTENT_BACKOFF_MS = 30_000;
let persistentUnavailableUntil = 0;

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

async function consumePersistentBucket(
  key: string,
  nowMs: number,
  windowMs: number
): Promise<Bucket> {
  await connectToDatabase();

  const now = new Date(nowMs);
  const newResetAt = new Date(nowMs + windowMs);
  const newExpiresAt = new Date(nowMs + windowMs + 60_000);
  const startNewWindow = { $lte: [{ $ifNull: ['$resetAt', new Date(0)] }, now] };
  const update = [
    {
      $set: {
        count: {
          $cond: [startNewWindow, 1, { $add: [{ $ifNull: ['$count', 0] }, 1] }],
        },
        resetAt: {
          $cond: [startNewWindow, newResetAt, '$resetAt'],
        },
        expiresAt: {
          $cond: [startNewWindow, newExpiresAt, { $ifNull: ['$expiresAt', newExpiresAt] }],
        },
      },
    },
  ];

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await RateLimitBucketModel.findOneAndUpdate({ key }, update, {
        upsert: true,
        new: true,
        projection: { count: 1, resetAt: 1 },
      }).lean();

      if (doc && typeof doc.count === 'number' && doc.resetAt) {
        return {
          count: doc.count,
          resetAt: new Date(doc.resetAt).getTime(),
        };
      }
      break;
    } catch (err) {
      if (attempt === 0 && isDuplicateKeyError(err)) continue;
      throw err;
    }
  }

  throw new Error('Failed to update rate limit bucket.');
}

export function createRateLimit(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  const { windowMs, max, prefix = 'rl' } = options;

  function prune(now: number): void {
    if (buckets.size < 5000) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    if (buckets.size >= 5000) buckets.clear();
  }

  function consumeMemory(key: string, now: number): Bucket {
    prune(now);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket;
  }

  function applyLimit(
    res: Response,
    next: NextFunction,
    bucket: Bucket,
    now: number
  ): void {
    if (bucket.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please try again later.' });
      return;
    }
    next();
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${prefix}:${ip}`;
    const now = Date.now();

    const usePersistent = Boolean(process.env.MONGODB_URI) && now >= persistentUnavailableUntil;
    if (!usePersistent) {
      applyLimit(res, next, consumeMemory(key, now), now);
      return;
    }

    void consumePersistentBucket(key, now, windowMs)
      .then((bucket) => {
        applyLimit(res, next, bucket, now);
      })
      .catch(() => {
        persistentUnavailableUntil = Date.now() + PERSISTENT_BACKOFF_MS;
        applyLimit(res, next, consumeMemory(key, now), now);
      });
  };
}
