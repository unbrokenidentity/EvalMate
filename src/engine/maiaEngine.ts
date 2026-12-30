import { Chess } from 'chess.js';
import type { BotPreset } from '../types/chess';
import { tr } from '../i18n/locales';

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
  return preset.engineType === 'maia' || preset.id === 'maia';
}

export function getMaiaParamsForElo(elo: number): MaiaBotTuning {
  const clamped = Math.max(600, Math.min(2600, Math.round(elo)));
  const ratio = Math.min(1, Math.max(0, (clamped - 600) / (2450 - 600)));
  const temperature = Number((1.2 - ratio * 1.08).toFixed(2));
  const topP = Number((0.96 - ratio * 0.18).toFixed(2));
  return {
    selfElo: clamped,
    oppoElo: clamped,
    temperature,
    topP,
  };
}

export function getMaiaParamsForBot(preset: BotPreset, eloOverride?: number): MaiaBotTuning | null {
  if (!isMaiaBot(preset) && eloOverride === undefined) return null;
  const targetElo = eloOverride ?? (parseInt(preset.eloLabel, 10) || 1500);
  return getMaiaParamsForElo(targetElo);
}

export async function ensureMaiaLoaded(force = false): Promise<boolean> {
  if (force) predictBlockedUntil = 0;
  if (instance?.isLoaded() && snapshot.status === 'ready') {
    return true;
  }
  if (loadPromise) {
    return loadPromise;
  }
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
            timeoutId = window.setTimeout(() => reject(new Error(tr('Maia-3 loading timed out'))), LOAD_TIMEOUT_MS);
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
        error: err instanceof Error ? err.message : tr('Failed to initialize Maia-3'),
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
  preset?: BotPreset;
  elo?: number;
  priorFens?: string[];
}): Promise<{ from: string; to: string; promotion?: string } | null> {
  const tuning =
    params.elo !== undefined
      ? getMaiaParamsForElo(params.elo)
      : params.preset
        ? getMaiaParamsForBot(params.preset)
        : null;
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
        timeoutId = window.setTimeout(() => reject(new Error(tr('Maia-3 prediction timed out'))), PREDICT_TIMEOUT_MS);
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
      error: err instanceof Error ? err.message : tr('Maia-3 prediction failed'),
    });
    return null;
  }
}