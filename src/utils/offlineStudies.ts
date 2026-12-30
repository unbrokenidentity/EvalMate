import type { CuratedStudyMeta } from '../types/studio';
import { tr } from '../i18n/locales';

export interface OfflineStudyRecord {
  id: string;
  meta: CuratedStudyMeta;
  rawPgn: string;
  downloadedAt: number;
  sizeBytes: number;
}

const DB_NAME = 'evalmate-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'studies';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error(tr('IndexedDB is not available')));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error(tr('Failed to open IndexedDB')));
    };
  });

  return dbPromise;
}

export async function getAllOfflineStudies(): Promise<OfflineStudyRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<OfflineStudyRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineStudyRecord[] | undefined) ?? [];
        items.sort((a, b) => b.downloadedAt - a.downloadedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineStudy(studyId: string): Promise<OfflineStudyRecord | null> {
  try {
    const db = await openDb();
    return await new Promise<OfflineStudyRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(studyId);
      req.onsuccess = () => resolve((req.result as OfflineStudyRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineStudy(params: {
  id: string;
  meta: CuratedStudyMeta;
  rawPgn: string;
  downloadedAt?: number;
}): Promise<OfflineStudyRecord> {
  const db = await openDb();
  const record: OfflineStudyRecord = {
    id: params.id,
    meta: params.meta,
    rawPgn: params.rawPgn,
    downloadedAt: params.downloadedAt ?? Date.now(),
    sizeBytes: new Blob([params.rawPgn]).size,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error(tr('Transaction aborted')));
  });

  return record;
}

export async function removeOfflineStudy(studyId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(studyId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return;
  }
}