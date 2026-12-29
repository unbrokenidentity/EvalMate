import { Chess } from 'chess.js';
import type { BotLevelId, BotPreset } from '../types/chess';

export type MaiaStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface MaiaStatusSnapshot {
  status: MaiaStatus;
  progress: number;
  error: string | null;
}

export interface MaiaBotTuning {
  selfElo: number;
  oppoElo: number;
  temperature: number;
  topP: number;
}

interface MaiaPredictOutput {
  bestMove: string;
  winProbability: number;
}

interface MaiaInstance {
  load(): Promise<void>;
  isLoaded(): boolean;
  close(): Promise<void>;
  predict(input: {
    fen: string;
    selfElo: number;
    oppoElo?: number;
    priorFens?: string[];
    temperature?: number;
    topP?: number;
    topK?: number;
  }): Promise<MaiaPredictOutput>;
}

const MAIA_TUNING: Record<Exclude<BotLevelId, 'titan'>, MaiaBotTuning> = {
  leo: { selfElo: 600, oppoElo: 600, temperature: 1.2, topP: 0.96 },
  maya: { selfElo: 750, oppoElo: 750, temperature: 1.0, topP: 0.94 },
  oliver: { selfElo: 1050, oppoElo: 1050, temperature: 0.85, topP: 0.92 },
  chloe: { selfElo: 1350, oppoElo: 1350, temperature: 0.7, topP: 0.9 },
  marcus: { selfElo: 1600, oppoElo: 1600, temperature: 0.55, topP: 0.88 },
  elena: { selfElo: 1850, oppoElo: 1850, temperature: 0.4, topP: 0.85 },
  viktor: { selfElo: 2150, oppoElo: 2150, temperature: 0.25, topP: 0.82 },
  aria: { selfElo: 2450, oppoElo: 2450, temperature: 0.12, topP: 0.78 },
};

let snapshot: MaiaStatusSnapshot = {
  status: 'idle',
  progress: 0,
  error: null,
};

let instance: MaiaInstance | null = null;
let loadPromise: Promise<boolean> | null = null;
let predictBlockedUntil = 0;
const LOAD_TIMEOUT_MS = 120_000;
const PREDICT_TIMEOUT_MS = 20_000;
const PREDICT_COOLDOWN_MS = 30_000;
const MAIA_RETRY_COOLDOWN_MS = 60_000;
let lastFailedAt = 0;
const listeners = new Set<() => void>();

function emitSnapshot(next: MaiaStatusSnapshot): void {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeMaiaStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getMaiaStatus(): MaiaStatusSnapshot {
  return snapshot;
}

export function isMaiaBot(preset: BotPreset): boolean {
  return preset.id !== 'titan';
}

export function getMaiaParamsForBot(preset: BotPreset): MaiaBotTuning | null {
  if (preset.id === 'titan') return null;
  return MAIA_TUNING[preset.id] ?? MAIA_TUNING.oliver;
}

export async function ensureMaiaLoaded(force = false): Promise<boolean> {
  if (force) predictBlockedUntil = 0;
  if (instance?.isLoaded() && snapshot.status === 'ready') {
    return true;
  }
  if (loadPromise) {
    return loadPromise;
  }
  // After a failure, don't re-download automatically on every bot move.
  // A manual retry (e.g. re-entering the bots/game view) passes force = true.
  if (!force && snapshot.status === 'error' && Date.now() - lastFailedAt < MAIA_RETRY_COOLDOWN_MS) {
    return false;
  }

  loadPromise = (async () => {
    emitSnapshot({ status: 'loading', progress: 0, error: null });
    try {
      const mod = await import('maia3-js/web');
      const customUrl = (import.meta.env.VITE_MAIA3_MODEL_URL as string | undefined)?.trim();
      const customWasm =
        (import.meta.env.VITE_ORT_WASM_PATH as string | undefined)?.trim() || '/ort/';

      const maia = new mod.Maia3({
        variant: '5m',
        executionProviders: ['wasm'],
        numThreads: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated
          ? Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 1) / 2)))
          : 1,
        simd: true,
        proxy: false,
        wasmPaths: customWasm,
        ...(customUrl ? { url: customUrl } : {}),
        onProgress: (loaded: number, total: number) => {
          const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
          emitSnapshot({ status: 'loading', progress: pct, error: null });
        },
      });

      let timeoutId: number | undefined;
      let abandoned = false;
      const loading = maia.load().finally(() => {
        if (abandoned) void maia.close().catch(() => {});
      });
      try {
        await Promise.race([
          loading,
          new Promise<never>((_, reject) => {
            timeoutId = window.setTimeout(() => reject(new Error('Maia-3 loading timed out')), LOAD_TIMEOUT_MS);
          }),
        ]);
      } catch (err) {
        abandoned = true;
        void maia.close().catch(() => {});
        throw err;
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      }
      instance = maia;
      emitSnapshot({ status: 'ready', progress: 100, error: null });
      return true;
    } catch (err) {
      instance = null;
      lastFailedAt = Date.now();
      emitSnapshot({
        status: 'error',
        progress: 0,
        error: err instanceof Error ? err.message : 'Failed to initialize Maia-3',
      });
      return false;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

export async function predictMaiaBotMove(params: {
  fen: string;
  preset: BotPreset;
  priorFens?: string[];
}): Promise<{ from: string; to: string; promotion?: string } | null> {
  const tuning = getMaiaParamsForBot(params.preset);
  if (!tuning) return null;

  if (Date.now() < predictBlockedUntil) return null;
  const ready = await ensureMaiaLoaded();
  if (!ready || !instance) return null;

  try {
    let timeoutId: number | undefined;
    const res = await Promise.race([
      instance.predict({
        fen: params.fen,
        selfElo: tuning.selfElo,
        oppoElo: tuning.oppoElo,
        priorFens: params.priorFens?.length ? params.priorFens.slice(-7) : undefined,
        temperature: tuning.temperature,
        topP: tuning.topP,
        topK: 0,
      }),
      new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error('Maia-3 prediction timed out')), PREDICT_TIMEOUT_MS);
      }),
    ]).finally(() => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    });

    const uci = res.bestMove;
    if (!uci || uci.length < 4) return null;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;

    const chess = new Chess(params.fen);
    const mv = chess.move({
      from,
      to,
      promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined,
    });
    if (!mv) return null;

    return {
      from: mv.from,
      to: mv.to,
      promotion: mv.promotion,
    };
  } catch (err) {
    predictBlockedUntil = Date.now() + PREDICT_COOLDOWN_MS;
    const failed = instance;
    instance = null;
    if (failed) void failed.close().catch(() => {});
    emitSnapshot({
      status: 'error',
      progress: 0,
      error: err instanceof Error ? err.message : 'Maia-3 prediction failed',
    });
    return null;
  }
}