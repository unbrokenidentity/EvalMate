import type {
  GameReviewMistake,
  GameReviewRecord,
  StoredProfileGame,
  UserGameEntry,
} from '../types/profile';
import type { GameReviewReport, PositionSnapshot, SidePhaseBreakdown } from '../types/chess';
import type { PhaseAccuracySummary } from './playerInsights';
import { tr } from '../i18n/locales';

const DB_NAME = 'evalmate-profile-db';
const DB_VERSION = 1;
const GAMES_STORE = 'games';
const REVIEWS_STORE = 'gameReviews';
const ACCOUNT_INDEX = 'accountKey';

let dbPromise: Promise<IDBDatabase> | null = null;

function openProfileDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error(tr('IndexedDB is not available')));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(GAMES_STORE)) {
        const store = db.createObjectStore(GAMES_STORE, { keyPath: 'uid' });
        store.createIndex(ACCOUNT_INDEX, ACCOUNT_INDEX, { unique: false });
      }
      if (!db.objectStoreNames.contains(REVIEWS_STORE)) {
        db.createObjectStore(REVIEWS_STORE, { keyPath: 'uid' });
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
      reject(req.error ?? new Error(tr('Failed to open profile IndexedDB')));
    };
  });

  return dbPromise;
}

export async function loadCachedGames(accountKeys: string[]): Promise<StoredProfileGame[]> {
  if (accountKeys.length === 0) return [];
  try {
    const db = await openProfileDb();
    const lists = await Promise.all(
      accountKeys.map(
        (accountKey) =>
          new Promise<StoredProfileGame[]>((resolve, reject) => {
            const tx = db.transaction(GAMES_STORE, 'readonly');
            const req = tx.objectStore(GAMES_STORE).index(ACCOUNT_INDEX).getAll(accountKey);
            req.onsuccess = () => resolve((req.result as StoredProfileGame[] | undefined) ?? []);
            req.onerror = () => reject(req.error);
          })
      )
    );
    const seen = new Map<string, StoredProfileGame>();
    for (const list of lists) {
      for (const game of list) {
        if (!seen.has(game.uid)) seen.set(game.uid, game);
      }
    }
    return Array.from(seen.values()).sort((a, b) => b.playedAt - a.playedAt);
  } catch {
    return [];
  }
}

export async function saveCachedGames(
  accountKey: string,
  games: UserGameEntry[]
): Promise<void> {
  try {
    const db = await openProfileDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(GAMES_STORE, 'readwrite');
      const store = tx.objectStore(GAMES_STORE);
      const cursorReq = store.index(ACCOUNT_INDEX).openKeyCursor(IDBKeyRange.only(accountKey));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        store.delete(cursor.primaryKey);
        cursor.continue();
      };
      for (const game of games) {
        store.put({ ...game, accountKey, cachedAt: now });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return;
  }
}

export async function removeCachedGames(accountKey: string): Promise<void> {
  try {
    const db = await openProfileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([GAMES_STORE, REVIEWS_STORE], 'readwrite');
      const gamesStore = tx.objectStore(GAMES_STORE);
      const reviewsStore = tx.objectStore(REVIEWS_STORE);
      const cursorReq = gamesStore.index(ACCOUNT_INDEX).openKeyCursor(IDBKeyRange.only(accountKey));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const uid = String(cursor.primaryKey);
        gamesStore.delete(cursor.primaryKey);
        reviewsStore.delete(uid);
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return;
  }
}

export async function getCachedGameReview(uid: string): Promise<GameReviewRecord | null> {
  if (!uid) return null;
  try {
    const db = await openProfileDb();
    return await new Promise<GameReviewRecord | null>((resolve, reject) => {
      const tx = db.transaction(REVIEWS_STORE, 'readonly');
      const req = tx.objectStore(REVIEWS_STORE).get(uid);
      req.onsuccess = () => {
        const stored = req.result as GameReviewRecord | undefined;
        if (!stored || stored.report?.reviewVersion !== 5) {
          resolve(null);
          return;
        }
        resolve(stored);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveCachedGameReview(record: GameReviewRecord): Promise<void> {
  try {
    const db = await openProfileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(REVIEWS_STORE, 'readwrite');
      tx.objectStore(REVIEWS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return;
  }
}

export async function loadCachedReviewAccuracies(): Promise<
  Record<string, { white?: number; black?: number }>
> {
  try {
    const db = await openProfileDb();
    const records = await new Promise<GameReviewRecord[]>((resolve, reject) => {
      const tx = db.transaction(REVIEWS_STORE, 'readonly');
      const req = tx.objectStore(REVIEWS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as GameReviewRecord[] | undefined) ?? []);
      req.onerror = () => reject(req.error);
    });

    const accuracies: Record<string, { white?: number; black?: number }> = {};
    for (const record of records) {
      if (!record?.uid || record.report?.reviewVersion !== 5) continue;
      accuracies[record.uid] = {
        white:
          typeof record.report.white?.accuracy === 'number'
            ? record.report.white.accuracy
            : undefined,
        black:
          typeof record.report.black?.accuracy === 'number'
            ? record.report.black.accuracy
            : undefined,
      };
    }
    return accuracies;
  } catch {
    return {};
  }
}

export async function loadCachedPhaseAccuracies(
  games: UserGameEntry[]
): Promise<PhaseAccuracySummary | null> {
  try {
    const db = await openProfileDb();
    const records = await new Promise<GameReviewRecord[]>((resolve, reject) => {
      const tx = db.transaction(REVIEWS_STORE, 'readonly');
      const req = tx.objectStore(REVIEWS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as GameReviewRecord[] | undefined) ?? []);
      req.onerror = () => reject(req.error);
    });

    const sideByUid = new Map<string, 'w' | 'b'>();
    for (const g of games) sideByUid.set(g.uid, g.playerSide);

    const sums = {
      opening: { acc: 0, moves: 0 },
      middlegame: { acc: 0, moves: 0 },
      endgame: { acc: 0, moves: 0 },
    };
    let reviewedGames = 0;

    for (const record of records) {
      if (!record?.uid || record.report?.reviewVersion !== 5) continue;
      const side = sideByUid.get(record.uid);
      if (!side) continue;
      const phases: SidePhaseBreakdown | undefined =
        side === 'w' ? record.report.phases?.white : record.report.phases?.black;
      if (!phases) continue;
      reviewedGames += 1;
      for (const key of ['opening', 'middlegame', 'endgame'] as const) {
        const p = phases[key];
        if (typeof p?.accuracy === 'number' && p.moves > 0) {
          sums[key].acc += p.accuracy * p.moves;
          sums[key].moves += p.moves;
        }
      }
    }

    if (reviewedGames === 0) return null;
    const calc = (s: { acc: number; moves: number }) => ({
      accuracy: s.moves > 0 ? Math.round((s.acc / s.moves) * 10) / 10 : null,
      moves: s.moves,
    });

    return {
      opening: calc(sums.opening),
      middlegame: calc(sums.middlegame),
      endgame: calc(sums.endgame),
      reviewedGames,
    };
  } catch {
    return null;
  }
}

export function buildGameReviewRecord(
  uid: string,
  report: GameReviewReport,
  snapshots: PositionSnapshot[]
): GameReviewRecord {
  const mistakes: GameReviewMistake[] = [];

  snapshots.forEach((snapshot, index) => {
    if (index === 0) return;
    const classification = report.classifications[index] ?? snapshot.classification ?? null;
    if (classification !== 'blunder' && classification !== 'mistake' && classification !== 'miss') {
      return;
    }
    const previous = snapshots[index - 1];
    mistakes.push({
      ply: index,
      classification,
      playedSan: snapshot.san ?? null,
      bestMoveSan: report.bestMovesSan[index] ?? snapshot.bestMoveSan ?? null,
      bestMove: report.bestMoves[index] ?? snapshot.bestMove ?? null,
      refutationPv: report.refutationPvs[index] ?? snapshot.refutationPv,
      reason: report.reasons[index] ?? snapshot.classificationReason ?? null,
      fenBefore: previous?.fen ?? null,
    });
  });

  return {
    uid,
    report,
    mistakes,
    analyzedAt: Date.now(),
  };
}
