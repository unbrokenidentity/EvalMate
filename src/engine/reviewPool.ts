import type { BestMove, EvalInfo } from '../types/chess';
import type { CachedEval } from './evalCache';
import {
  createUciWorker,
  getRecommendedThreads,
  IS_MULTI_THREADED_WASM,
  normalizeScoreToWhite,
  parseInfoLine,
  parseUciMove,
  type UciWorker,
} from './uci';

export interface ReviewSearchJob {
  fen: string;
  depth: number;
  chess960?: boolean;
}

interface SlotSearchState {
  fen: string;
  targetDepth: number;
  multiPv: 1 | 2;
  latestScore: EvalInfo | null;
  latestPvMove: BestMove | null;
  latestPv: string[];
  latestDepth: number;
  secondBestEval: EvalInfo | null;
  secondBestDepth: number;
  resolve: (result: CachedEval | null) => void;
}

const WORKER_READY_TIMEOUT_MS = 10_000;

class WorkerSlot {
  private worker: UciWorker;
  private current: SlotSearchState | null = null;
  private currentMultiPv = 1;
  private currentChess960 = false;
  private resolveReady: ((ready: boolean) => void) | null = null;
  private readyPromise: Promise<boolean>;
  private readySettled = false;

  constructor(threads = 1) {
    let timeoutId: number | null = null;
    this.readyPromise = new Promise<boolean>((resolve) => {
      this.resolveReady = (ok: boolean) => {
        if (this.readySettled) return;
        this.readySettled = true;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        resolve(ok);
      };
      if (typeof window !== 'undefined') {
        timeoutId = window.setTimeout(() => {
          this.resolveReady?.(this.worker.isReady());
        }, WORKER_READY_TIMEOUT_MS);
      }
    });
    this.worker = createUciWorker({
      threads,
      multiPv: 1,
      hashMb: 64,
      onReady: () => this.settleReady(true),
      onLine: (line) => this.handleLine(line),
    });
  }

  waitReady(): Promise<boolean> {
    return this.readyPromise;
  }

  isReady(): boolean {
    return this.worker.isReady();
  }

  private settleReady(ok: boolean): void {
    this.resolveReady?.(ok);
    this.resolveReady = null;
  }

  search(fen: string, depth: number, multiPv: 1 | 2, chess960 = false): Promise<CachedEval | null> {
    if (!this.worker.isReady() || this.current) return Promise.resolve(null);
    if (this.currentMultiPv !== multiPv) {
      this.currentMultiPv = multiPv;
      this.worker.post(`setoption name MultiPV value ${multiPv}`);
    }
    if (this.currentChess960 !== chess960) {
      this.currentChess960 = chess960;
      this.worker.post(`setoption name UCI_Chess960 value ${chess960 ? 'true' : 'false'}`);
    }
    return new Promise<CachedEval | null>((resolve) => {
      this.current = {
        fen,
        targetDepth: depth,
        multiPv,
        latestScore: null,
        latestPvMove: null,
        latestPv: [],
        latestDepth: 0,
        secondBestEval: null,
        secondBestDepth: 0,
        resolve,
      };
      this.worker.post(`position fen ${fen}`);
      this.worker.post(`go depth ${depth}`);
    });
  }

  cancel(): void {
    this.settleReady(false);
    const state = this.current;
    if (!state) return;
    this.current = null;
    state.resolve(null);
    this.worker.stop();
  }

  dispose(): void {
    this.settleReady(false);
    const state = this.current;
    if (state) {
      this.current = null;
      state.resolve(null);
    }
    this.worker.terminate();
  }

  private handleLine(line: string): void {
    const state = this.current;
    if (!state) return;

    const info = parseInfoLine(line);
    if (info) {
      const nextEval = normalizeScoreToWhite(
        info.wdl ? { ...info.rawEval, wdl: info.wdl } : info.rawEval,
        state.fen
      );
      if (info.pvIdx === 2) {
        if (info.depth >= state.secondBestDepth) {
          state.secondBestDepth = info.depth;
          state.secondBestEval = nextEval;
        }
        return;
      }
      if (info.pvIdx !== 1) return;
      if (info.depth >= state.latestDepth) {
        state.latestScore = nextEval;
        state.latestDepth = info.depth;
        if (info.pvMoves.length > 0) {
          state.latestPv = info.pvMoves;
          state.latestPvMove = parseUciMove(info.pvMoves[0]);
        }
      }
      return;
    }

    if (!line.startsWith('bestmove')) return;
    const moveStr = line.split(' ')[1] || '';
    const bestMove = parseUciMove(moveStr) ?? state.latestPvMove;
    const result: CachedEval = {
      evalInfo: state.latestScore ?? { type: 'cp', value: 0 },
      bestMove,
      secondBestEval: state.multiPv >= 2 ? state.secondBestEval : null,
      pv: state.latestPv,
      depth: state.latestDepth || state.targetDepth,
      hasMultiPv: state.multiPv >= 2,
    };
    this.current = null;
    state.resolve(result);
  }
}

export function getReviewPoolConfig(): { workers: number; threadsPerWorker: number } {
  const cores =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;

  if (!IS_MULTI_THREADED_WASM) {
    return { workers: Math.min(4, Math.max(2, cores - 1)), threadsPerWorker: 1 };
  }
  if (cores >= 6) {
    return { workers: 2, threadsPerWorker: Math.min(3, Math.floor(cores / 2)) };
  }
  return { workers: 1, threadsPerWorker: Math.max(2, cores - 1) };
}

export function getReviewWorkerCount(): number {
  return getReviewPoolConfig().workers;
}

export class ReviewWorkerPool {
  private slots: WorkerSlot[];
  private cancelled = false;
  private disposed = false;

  constructor(workerCount = getReviewWorkerCount()) {
    const count = Math.max(1, workerCount);
    const threads = IS_MULTI_THREADED_WASM ? getReviewPoolConfig().threadsPerWorker : getRecommendedThreads();
    this.slots = [];
    for (let i = 0; i < count; i++) {
      this.slots.push(new WorkerSlot(threads));
    }
  }

  async runBatch(
    jobs: ReviewSearchJob[],
    multiPv: 1 | 2,
    onResult: (index: number, result: CachedEval) => void,
    isCancelled: () => boolean
  ): Promise<boolean> {
    if (jobs.length === 0) return !(this.cancelled || isCancelled());
    if (this.cancelled || this.disposed || isCancelled()) return false;

    const used = Math.min(this.slots.length, jobs.length);
    const activeSlots = this.slots.slice(0, used);
    const readyFlags = await Promise.all(activeSlots.map((slot) => slot.waitReady()));
    if (this.cancelled || this.disposed || isCancelled()) return false;

    const readySlots = activeSlots.filter((_, idx) => readyFlags[idx] && activeSlots[idx].isReady());
    if (readySlots.length === 0) return false;

    let cursor = 0;
    const tasks = readySlots.map(async (slot) => {
      while (!this.cancelled && !this.disposed && !isCancelled()) {
        const jobIndex = cursor++;
        if (jobIndex >= jobs.length) return;
        const job = jobs[jobIndex];
        const result = await slot.search(job.fen, job.depth, multiPv, Boolean(job.chess960));
        if (!result) return;
        if (this.cancelled || this.disposed || isCancelled()) return;
        onResult(jobIndex, result);
      }
    });

    await Promise.all(tasks);
    return !(this.cancelled || this.disposed || isCancelled());
  }

  cancel(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    for (const slot of this.slots) slot.cancel();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelled = true;
    for (const slot of this.slots) slot.dispose();
    this.slots = [];
  }
}