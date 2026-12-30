import {
  STANDARD_START_FEN,
  VariantChess,
  type PromotionPiece,
} from '../utils/chess960';
import { tr } from '../i18n/locales';

export type RodentStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface RodentStatusSnapshot {
  status: RodentStatus;
  error: string | null;
  activePersonalityId: string | null;
}

export interface RodentMoveRequest {
  fen: string;
  personalityId: string;
  depth?: number;
  movetimeMs?: number;
  chess960?: boolean;
  startFen?: string;
  moves?: Array<{ from: string; to: string; rawTo?: string; promotion?: string }>;
  useBook?: boolean;
}

export interface RodentMoveResult {
  from: string;
  to: string;
  promotion?: string;
}

interface PersonalityBooksMeta {
  guideBook: string | null;
  mainBook: string | null;
}

const WORKER_URL = '/rodent/rodent.worker.js';
const PERSONALITIES_BASE_URL = '/rodent/personalities';
const FALLBACK_MAIN_BOOK_URL = '/rodent/books/main/small.bin';
const BOOKS_CDN_BASE =
  (import.meta.env.VITE_RODENT_BOOKS_URL as string | undefined)?.replace(/\/+$/, '') ||
  `${
    (import.meta.env.VITE_ARCHIVE_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
    'https://evalmate-archive.nyclwas1.workers.dev'
  }/rodent-books`;

const DB_NAME = 'evalmate-rodent-books-db';
const DB_VERSION = 1;
const STORE_NAME = 'books';

const WORKER_INIT_TIMEOUT_MS = 20_000;
const PERSONALITY_TIMEOUT_MS = 25_000;
const BOOK_FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_MOVETIME_MS = 700;

interface StoredBookRecord {
  path: string;
  buffer: ArrayBuffer;
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let worker: Worker | null = null;
let workerInitPromise: Promise<boolean> | null = null;
let activePersonalityKey: string | null = null;
let currentChess960: boolean | null = null;
let reqCounter = 0;
let activeSearchReqId = 0;
let activeSearchResolver: ((move: RodentMoveResult | null) => void) | null = null;
let searchChain: Promise<unknown> = Promise.resolve();

const personalityBooksCache = new Map<string, PersonalityBooksMeta>();
const lineWaiters = new Set<(line: string) => void>();

let statusSnapshot: RodentStatusSnapshot = {
  status: 'idle',
  error: null,
  activePersonalityId: null,
};
const statusListeners = new Set<() => void>();

function emitStatus(patch: Partial<RodentStatusSnapshot>): void {
  statusSnapshot = { ...statusSnapshot, ...patch };
  for (const listener of statusListeners) {
    listener();
  }
}

export function subscribeRodentStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function getRodentStatus(): RodentStatusSnapshot {
  return statusSnapshot;
}

function openBooksDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error(tr('IndexedDB is unavailable')));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error(tr('Failed to open Rodent books DB')));
    };
  });

  return dbPromise;
}

async function getCachedBook(path: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openBooksDb();
    return await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(path);
      req.onsuccess = () => {
        const rec = req.result as StoredBookRecord | undefined;
        resolve(rec?.buffer ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveCachedBook(path: string, buffer: ArrayBuffer): Promise<void> {
  try {
    const db = await openBooksDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredBookRecord = { path, buffer, cachedAt: Date.now() };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error(tr('Transaction aborted')));
    });
  } catch {
    // Ignore IndexedDB quota or private-mode failures
  }
}

function normalizeBookRelPath(rawPath: string): string | null {
  const clean = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.toLowerCase() === 'empty.bin' || clean === 'none') {
    return null;
  }
  return clean.replace(/^books\//i, '');
}

async function getPersonalityBooks(personalityId: string): Promise<PersonalityBooksMeta> {
  const cached = personalityBooksCache.get(personalityId);
  if (cached) return cached;

  const txtUrl = `${PERSONALITIES_BASE_URL}/${encodeURIComponent(personalityId)}.txt`;
  const res = await fetch(txtUrl);
  if (!res.ok) {
    throw new Error(
      tr('Personality "{personalityId}" not found ({status})', {
        personalityId,
        status: res.status,
      })
    );
  }
  const text = await res.text();
  if (text.trimStart().startsWith('<')) {
    throw new Error(tr('Invalid personality file for "{personalityId}"', { personalityId }));
  }

  let guideBook: string | null = null;
  let mainBook: string | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const guideMatch = line.match(/^setoption\s+name\s+GuideBookFile\s+value\s+(.+)$/i);
    if (guideMatch) {
      guideBook = normalizeBookRelPath(guideMatch[1]);
      continue;
    }
    const mainMatch = line.match(/^setoption\s+name\s+MainBookFile\s+value\s+(.+)$/i);
    if (mainMatch) {
      mainBook = normalizeBookRelPath(mainMatch[1]);
    }
  }

  const meta: PersonalityBooksMeta = { guideBook, mainBook };
  personalityBooksCache.set(personalityId, meta);
  return meta;
}

async function resolveRemoteBookUrl(
  relPath: string | null,
  createdBlobUrls: string[]
): Promise<string | undefined> {
  if (!relPath) return undefined;

  const cachedBuf = await getCachedBook(relPath);
  if (cachedBuf && cachedBuf.byteLength > 0) {
    const blobUrl = URL.createObjectURL(new Blob([cachedBuf]));
    createdBlobUrls.push(blobUrl);
    return blobUrl;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return undefined;
  }

  const encodedPath = relPath
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  const remoteUrl = `${BOOKS_CDN_BASE}/${encodedPath}`;

  try {
    const res = await fetch(remoteUrl, {
      signal: AbortSignal.timeout(BOOK_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return undefined;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return undefined;

    void saveCachedBook(relPath, buf);
    const blobUrl = URL.createObjectURL(new Blob([buf]));
    createdBlobUrls.push(blobUrl);
    return blobUrl;
  } catch {
    return undefined;
  }
}

async function hasLocalFallbackBook(): Promise<boolean> {
  try {
    const res = await fetch(FALLBACK_MAIN_BOOK_URL, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

function waitForLine(
  predicate: (line: string) => boolean,
  timeoutMs: number
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let timer = 0;
    const handler = (line: string) => {
      if (!predicate(line)) return;
      cleanup();
      resolve(line);
    };
    const cleanup = () => {
      lineWaiters.delete(handler);
      if (timer) window.clearTimeout(timer);
    };
    lineWaiters.add(handler);
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(tr('Rodent engine response timed out')));
    }, timeoutMs);
  });
}

function postWorkerMessage(payload: unknown): void {
  worker?.postMessage(payload);
}

async function ensureWorkerReady(): Promise<boolean> {
  if (worker && statusSnapshot.status === 'ready') return true;
  if (workerInitPromise) return workerInitPromise;

  workerInitPromise = (async () => {
    emitStatus({ status: 'loading', error: null });
    try {
      const instance = new Worker(WORKER_URL);
      worker = instance;
      activePersonalityKey = null;
      currentChess960 = null;

      instance.onmessage = (event: MessageEvent<unknown>) => {
        const line = typeof event.data === 'string' ? event.data.trim() : String(event.data ?? '');
        if (!line) return;
        for (const waiter of Array.from(lineWaiters)) {
          waiter(line);
        }
      };

      instance.onerror = (err) => {
        emitStatus({
          status: 'error',
          error: err.message || tr('Rodent worker crashed'),
        });
      };

      const uciWaiter = waitForLine((l) => l === 'uciok', WORKER_INIT_TIMEOUT_MS);
      postWorkerMessage('uci');
      await uciWaiter;

      const readyWaiter = waitForLine((l) => l === 'readyok', WORKER_INIT_TIMEOUT_MS);
      postWorkerMessage('isready');
      await readyWaiter;

      emitStatus({ status: 'ready', error: null });
      return true;
    } catch (err) {
      disposeRodentEngine();
      emitStatus({
        status: 'error',
        error: err instanceof Error ? err.message : tr('Failed to initialize Rodent IV'),
      });
      return false;
    } finally {
      workerInitPromise = null;
    }
  })();

  return workerInitPromise;
}

async function ensurePersonalityLoaded(
  personalityId: string,
  chess960: boolean,
  useBook: boolean
): Promise<boolean> {
  const ready = await ensureWorkerReady();
  if (!ready || !worker) return false;

  const targetKey = `${personalityId}:${chess960 ? '960' : 'std'}:${useBook ? 'book' : 'nobook'}`;
  if (activePersonalityKey === targetKey) {
    return true;
  }

  const createdBlobUrls: string[] = [];
  try {
    const meta = await getPersonalityBooks(personalityId);
    const txtUrl = `${PERSONALITIES_BASE_URL}/${encodeURIComponent(personalityId)}.txt`;

    let guideBookUrl: string | undefined;
    let mainBookUrl: string | undefined;

    if (useBook && !chess960) {
      [guideBookUrl, mainBookUrl] = await Promise.all([
        resolveRemoteBookUrl(meta.guideBook, createdBlobUrls),
        resolveRemoteBookUrl(meta.mainBook, createdBlobUrls),
      ]);

      if (!mainBookUrl && (await hasLocalFallbackBook())) {
        mainBookUrl = FALLBACK_MAIN_BOOK_URL;
      }
    }

    const loadedWaiter = waitForLine(
      (l) => l === 'personalityok' || l.startsWith('personalityerror'),
      PERSONALITY_TIMEOUT_MS
    );
    postWorkerMessage({
      type: 'loadPersonality',
      txtUrl,
      guideBookUrl,
      mainBookUrl,
    });
    const loadLine = await loadedWaiter;
    if (loadLine.startsWith('personalityerror')) {
      throw new Error(loadLine.slice('personalityerror'.length).trim() || tr('Personality load failed'));
    }

    if (currentChess960 !== chess960) {
      currentChess960 = chess960;
      postWorkerMessage(`setoption name UCI_Chess960 value ${chess960 ? 'true' : 'false'}`);
    }

    postWorkerMessage('ucinewgame');
    const readyWaiter = waitForLine((l) => l === 'readyok', WORKER_INIT_TIMEOUT_MS);
    postWorkerMessage('isready');
    await readyWaiter;

    activePersonalityKey = targetKey;
    emitStatus({ activePersonalityId: personalityId });
    return true;
  } catch (err) {
    emitStatus({
      error: err instanceof Error ? err.message : tr('Failed to load Rodent personality'),
    });
    return false;
  } finally {
    for (const url of createdBlobUrls) {
      URL.revokeObjectURL(url);
    }
  }
}

function buildPositionCommand(params: RodentMoveRequest): string {
  if (params.moves && params.moves.length > 0) {
    const base =
      params.startFen && params.startFen !== STANDARD_START_FEN
        ? `fen ${params.startFen}`
        : 'startpos';
    const uciList = params.moves
      .map((m) => `${m.from}${m.rawTo ?? m.to}${m.promotion ?? ''}`)
      .join(' ');
    return `position ${base} moves ${uciList}`;
  }
  return `position fen ${params.fen}`;
}

function validateBestMove(fen: string, uci: string): RodentMoveResult | null {
  const match = uci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?/i);
  if (!match) return null;

  const from = match[1].toLowerCase();
  const to = match[2].toLowerCase();
  const promotion = match[3]?.toLowerCase() as PromotionPiece | undefined;

  try {
    const chess = new VariantChess(fen);
    const mv = chess.move({ from, to, promotion });
    return {
      from: mv.from,
      to: mv.rawTo,
      promotion: mv.promotion,
    };
  } catch {
    return null;
  }
}

export function cancelRodentBotMove(): void {
  reqCounter += 1;
  if (activeSearchReqId !== 0) {
    activeSearchReqId = 0;
    postWorkerMessage('stop');
  }
}

export function disposeRodentEngine(): void {
  cancelRodentBotMove();
  const resolver = activeSearchResolver;
  activeSearchResolver = null;
  resolver?.(null);
  lineWaiters.clear();
  if (worker) {
    worker.terminate();
    worker = null;
  }
  activePersonalityKey = null;
  currentChess960 = null;
  emitStatus({ status: 'idle', activePersonalityId: null });
}

export async function preloadRodentPersonality(
  personalityId: string,
  chess960 = false
): Promise<boolean> {
  const task = searchChain.then(() => ensurePersonalityLoaded(personalityId, chess960, true));
  searchChain = task.catch(() => false);
  return task;
}

export function predictRodentBotMove(
  params: RodentMoveRequest
): Promise<RodentMoveResult | null> {
  cancelRodentBotMove();
  const reqId = ++reqCounter;
  activeSearchReqId = 0;

  const run = searchChain.then(async (): Promise<RodentMoveResult | null> => {
    if (reqId !== reqCounter) return null;

    const chess960 = Boolean(params.chess960);
    const useBook = params.useBook !== false;

    const loaded = await ensurePersonalityLoaded(params.personalityId, chess960, useBook);
    if (!loaded || !worker || reqId !== reqCounter) return null;

    const movetimeMs = Math.max(80, Math.round(params.movetimeMs ?? DEFAULT_MOVETIME_MS));
    const goCmd = params.depth ? `go depth ${params.depth}` : `go movetime ${movetimeMs}`;
    const timeoutMs = Math.max(15_000, movetimeMs + 12_000);

    return await new Promise<RodentMoveResult | null>((resolve) => {
      activeSearchReqId = reqId;
      let settled = false;
      let timer = 0;

      const finish = (result: RodentMoveResult | null) => {
        if (settled) return;
        settled = true;
        lineWaiters.delete(onLine);
        if (timer) window.clearTimeout(timer);
        if (activeSearchReqId === reqId) {
          activeSearchReqId = 0;
        }
        if (activeSearchResolver === finish) {
          activeSearchResolver = null;
        }
        resolve(result);
      };

      const onLine = (line: string) => {
        if (!line.startsWith('bestmove')) return;
        if (reqId !== reqCounter) {
          finish(null);
          return;
        }
        const token = line.split(/\s+/)[1] ?? '';
        finish(validateBestMove(params.fen, token));
      };

      activeSearchResolver = finish;
      lineWaiters.add(onLine);

      timer = window.setTimeout(() => {
        postWorkerMessage('stop');
        finish(null);
      }, timeoutMs);

      postWorkerMessage(buildPositionCommand(params));
      postWorkerMessage(goCmd);
    });
  });

  searchChain = run.catch(() => null);
  return run;
}