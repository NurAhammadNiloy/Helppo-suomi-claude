/**
 * SHARED CONTRACT — owned by A0 (lead). The ONE local database for the app.
 * Everyone (ink, notebook, learning, tutor) goes through this module.
 * Versioned migrations; atomic transactions; per-page serialized ink writes with revision checks.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { InkPage, InkRepository } from '@/contracts/ink';
import type {
  Attempt, Bookmark, ExamResult, Mistake, Notebook, NotebookPageMeta, Recording, ReviewCard, SavedExplanation,
} from '@/contracts/learning';

export const DB_NAME = 'helppo-suomi';
export const DB_VERSION = 1;

export interface HelppoDB extends DBSchema {
  inkPages: { key: string; value: InkPage; indexes: { byDocument: string } };
  notebooks: { key: string; value: Notebook };
  notebookPages: { key: string; value: NotebookPageMeta; indexes: { byNotebook: string } };
  attempts: { key: string; value: Attempt; indexes: { byExercise: string; byLesson: string } };
  reviewCards: { key: string; value: ReviewCard; indexes: { byDue: number } };
  mistakes: { key: string; value: Mistake; indexes: { byExercise: string } };
  exams: { key: string; value: ExamResult };
  explanations: { key: string; value: SavedExplanation; indexes: { byLesson: string } };
  bookmarks: { key: string; value: Bookmark };
  recordings: { key: string; value: Recording };
  /** Small key/value records: settings, position, tool settings, consent. */
  kv: { key: string; value: { key: string; value: unknown; updatedAt: number } };
}

export type StoreName = 'inkPages' | 'notebooks' | 'notebookPages' | 'attempts' | 'reviewCards' | 'mistakes'
  | 'exams' | 'explanations' | 'bookmarks' | 'recordings' | 'kv';

/** Stores included in backups (recordings excluded by default: large, temporary). */
export const BACKUP_STORES: StoreName[] = [
  'inkPages', 'notebooks', 'notebookPages', 'attempts', 'reviewCards', 'mistakes', 'exams', 'explanations', 'bookmarks', 'kv',
];

let dbPromise: Promise<IDBPDatabase<HelppoDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<HelppoDB>> {
  if (!dbPromise) {
    dbPromise = openDB<HelppoDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Migration ladder. Add `if (oldVersion < 2) {...}` blocks for future versions; never drop learner data.
        if (oldVersion < 1) {
          const ink = db.createObjectStore('inkPages', { keyPath: 'id' });
          ink.createIndex('byDocument', 'documentId');
          db.createObjectStore('notebooks', { keyPath: 'id' });
          const np = db.createObjectStore('notebookPages', { keyPath: 'id' });
          np.createIndex('byNotebook', 'notebookId');
          const at = db.createObjectStore('attempts', { keyPath: 'id' });
          at.createIndex('byExercise', 'exerciseId');
          at.createIndex('byLesson', 'lessonId');
          const rc = db.createObjectStore('reviewCards', { keyPath: 'id' });
          rc.createIndex('byDue', 'dueAt');
          const mk = db.createObjectStore('mistakes', { keyPath: 'id' });
          mk.createIndex('byExercise', 'exerciseId');
          db.createObjectStore('exams', { keyPath: 'id' });
          const ex = db.createObjectStore('explanations', { keyPath: 'id' });
          ex.createIndex('byLesson', 'lessonId');
          db.createObjectStore('bookmarks', { keyPath: 'id' });
          db.createObjectStore('recordings', { keyPath: 'id' });
          db.createObjectStore('kv', { keyPath: 'key' });
        }
      },
      blocking() {
        // A newer app version wants to upgrade: close so it can proceed (data is preserved by migrations).
        void dbPromise?.then((d) => d.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

/** Test helper: forget the cached connection (used with fake-indexeddb). */
export function _resetDBForTests() {
  dbPromise = null;
}

export class StaleWriteError extends Error {
  constructor(id: string, stored: number, attempted: number) {
    super(`Stale write for ${id}: stored revision ${stored}, attempted ${attempted}`);
    this.name = 'StaleWriteError';
  }
}

export class StorageQuotaError extends Error {
  constructor(cause: unknown) {
    super('Storage is full. Export a backup and free space, then retry.');
    this.name = 'StorageQuotaError';
    this.cause = cause;
  }
}

function wrapStorageError(e: unknown): Error {
  if (e instanceof Error && (e.name === 'QuotaExceededError' || /quota/i.test(e.message))) return new StorageQuotaError(e);
  return e instanceof Error ? e : new Error(String(e));
}

/** Per-key promise chains so writes to the same page never run out of order. */
const writeChains = new Map<string, Promise<unknown>>();
export function serialize<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = writeChains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  writeChains.set(key, next);
  void next.finally(() => {
    if (writeChains.get(key) === next) writeChains.delete(key);
  }).catch(() => undefined);
  return next;
}

/** Test hook: simulate storage failure (INK-09). */
let failureInjector: (() => Error | null) | null = null;
export function _setFailureInjector(fn: (() => Error | null) | null) {
  failureInjector = fn;
}
function maybeFail() {
  const err = failureInjector?.();
  if (err) throw wrapStorageError(err);
}

export const inkRepository: InkRepository = {
  async loadPage(id) {
    const db = await getDB();
    return db.get('inkPages', id);
  },
  savePage(page) {
    return serialize(`ink:${page.id}`, async () => {
      try {
        maybeFail();
        const db = await getDB();
        const tx = db.transaction('inkPages', 'readwrite');
        const existing = await tx.store.get(page.id);
        if (existing && existing.revision >= page.revision) {
          tx.done.catch(() => undefined); // abort rejects tx.done; we report StaleWriteError instead
          tx.abort();
          throw new StaleWriteError(page.id, existing.revision, page.revision);
        }
        await tx.store.put(page);
        await tx.done;
      } catch (e) {
        if (e instanceof StaleWriteError) throw e;
        throw wrapStorageError(e);
      }
    });
  },
  deletePage(id) {
    return serialize(`ink:${id}`, async () => {
      const db = await getDB();
      await db.delete('inkPages', id);
    });
  },
};

// ---------- small generic helpers ----------
export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await getDB();
  const rec = await db.get('kv', key);
  return rec?.value as T | undefined;
}
export async function kvSet<T>(key: string, value: T): Promise<void> {
  return serialize(`kv:${key}`, async () => {
    try {
      maybeFail();
      const db = await getDB();
      await db.put('kv', { key, value, updatedAt: Date.now() });
    } catch (e) {
      throw wrapStorageError(e);
    }
  });
}

export async function putRecord<S extends Exclude<StoreName, 'kv'>>(store: S, value: HelppoDB[S]['value']): Promise<void> {
  try {
    maybeFail();
    const db = await getDB();
    await db.put(store, value as never);
  } catch (e) {
    throw wrapStorageError(e);
  }
}

export async function getAll<S extends StoreName>(store: S): Promise<HelppoDB[S]['value'][]> {
  const db = await getDB();
  return db.getAll(store) as Promise<HelppoDB[S]['value'][]>;
}

/** Ask the browser to keep our data (best effort; iPadOS may still evict). */
export async function requestPersistentStorage(): Promise<{ persisted: boolean; supported: boolean }> {
  if (!navigator.storage?.persist) return { persisted: false, supported: false };
  const already = await navigator.storage.persisted?.();
  if (already) return { persisted: true, supported: true };
  return { persisted: await navigator.storage.persist(), supported: true };
}

export async function storageEstimate(): Promise<{ usage?: number; quota?: number }> {
  if (!navigator.storage?.estimate) return {};
  const e = await navigator.storage.estimate();
  return { usage: e.usage, quota: e.quota };
}

export function newId(prefix = ''): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}-${rnd}` : rnd;
}
