/**
 * In-memory ink page models + persistence through `inkRepository` (the only database).
 *
 * - One InkPageHandle per ink page id, shared by every view that shows the page.
 * - Each finished stroke/edit → setStrokes() → save loop. Writes are serialized per page; while a
 *   write is in flight, later edits coalesce into the next write (latest state wins).
 * - status 'saved' is set ONLY after inkRepository.savePage resolved for the latest state.
 * - On failure (incl. StorageQuotaError) the edit stays in memory, status 'error' + retry.
 * - Pages are created lazily on the first edit with the spec's width/height/templateVersion/
 *   contentRevision. A stored page keeps ITS contentRevision (old ink stays pinned, never moved).
 * - flushAllInk() awaits all pending writes; auto-flush on visibilitychange(hidden) and pagehide.
 */
import { useSyncExternalStore } from 'react';
import { INK_SCHEMA_VERSION, type InkPage, type InkRepository, type SaveState, type Stroke } from '@/contracts/ink';
import { inkRepository, StaleWriteError, StorageQuotaError } from '@/storage/db';

export type InkPageSpecLite = {
  inkPageId: string;
  documentId: string;
  width: number;
  height: number;
  templateVersion: number;
  contentRevision?: number;
};

export type PageStatus = 'idle' | 'saving' | 'saved' | 'error';

let repo: InkRepository = inkRepository;
/** Test seam: swap the repository (default: IndexedDB inkRepository). */
export function _setInkRepositoryForTests(r: InkRepository | null): void {
  repo = r ?? inkRepository;
}

export function describeSaveError(e: unknown): string {
  if (e instanceof StorageQuotaError) return 'Storage is full — your latest ink is kept on screen but NOT saved. Export a backup, free space, then retry.';
  if (e instanceof StaleWriteError) return 'This page was changed in another window. Retry saves this version.';
  return 'Could not save ink — it is kept on screen. Retry, or export a backup.';
}

export class InkPageHandle {
  readonly id: string;
  spec: InkPageSpecLite;
  /** Persisted record (or the lazily created one). null until first edit if nothing was stored. */
  page: InkPage | null = null;
  strokes: readonly Stroke[] = [];
  loaded = false;
  loadError: unknown = null;
  status: PageStatus = 'idle';
  error: unknown = null;
  savedAt = 0;
  refs = 0;
  /** Bumped on every strokes change (renderers / thumbnails listen). */
  version = 0;
  private dirty = false;
  private committedRevision = 0;
  private saving: Promise<void> | null = null;
  private loading: Promise<void> | null = null;
  private listeners = new Set<() => void>();

  constructor(spec: InkPageSpecLite) {
    this.id = spec.inkPageId;
    this.spec = spec;
  }

  get hasUnsavedChanges(): boolean {
    return this.dirty || this.saving !== null;
  }

  /** contentRevision of the STORED ink differs from the current page content revision. */
  get revisionMismatch(): boolean {
    const stored = this.page?.contentRevision;
    const cur = this.spec.contentRevision;
    return this.page !== null && stored !== undefined && cur !== undefined && stored !== cur;
  }

  load(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    if (!this.loading) {
      this.loading = repo
        .loadPage(this.id)
        .then((p) => {
          if (this.loaded) return; // edits arrived meanwhile? (not possible: edits need loaded)
          if (p) {
            this.page = p;
            this.strokes = p.strokes;
            this.committedRevision = p.revision;
          }
          this.loaded = true;
          this.loadError = null;
          this.version++;
          this.emit();
        })
        .catch((e: unknown) => {
          this.loadError = e;
          this.loading = null;
          this.emit();
          throw e;
        });
    }
    return this.loading;
  }

  /**
   * Replace the page's strokes. persist=false is used for live previews inside one gesture
   * (e.g. partial erasing); the final state of the gesture is persisted.
   */
  setStrokes(strokes: readonly Stroke[], persist = true): void {
    if (!this.loaded) throw new Error(`Ink page ${this.id} edited before load`);
    this.strokes = strokes;
    this.version++;
    if (persist) {
      this.dirty = true;
      void this.kick();
    }
    this.emit();
  }

  /** Await the current save loop (if any). Never rejects. */
  async flush(): Promise<void> {
    if (this.dirty && !this.saving && this.status !== 'error') void this.kick();
    while (this.saving) {
      await this.saving.catch(() => undefined);
    }
  }

  retry = (): void => {
    if (this.status !== 'error') return;
    void (async () => {
      if (this.error instanceof StaleWriteError) {
        try {
          const stored = await repo.loadPage(this.id);
          if (stored) this.committedRevision = Math.max(this.committedRevision, stored.revision);
        } catch {
          /* the save below will surface the error */
        }
      }
      this.dirty = true;
      await this.kick();
    })();
  };

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private ensurePage(): InkPage {
    if (!this.page) {
      const s = this.spec;
      const page: InkPage = {
        id: this.id,
        documentId: s.documentId,
        templateVersion: s.templateVersion,
        width: s.width,
        height: s.height,
        revision: 0,
        strokes: [],
        updatedAt: Date.now(),
        schemaVersion: INK_SCHEMA_VERSION,
      };
      if (s.contentRevision !== undefined) page.contentRevision = s.contentRevision;
      this.page = page;
    }
    return this.page;
  }

  private kick(): Promise<void> {
    if (this.saving) return this.saving;
    const run = async () => {
      while (this.dirty) {
        this.dirty = false;
        const base = this.ensurePage();
        const snapshot: InkPage = {
          ...base,
          strokes: this.strokes.slice(),
          revision: this.committedRevision + 1,
          updatedAt: Date.now(),
        };
        this.setStatus('saving');
        try {
          await repo.savePage(snapshot);
          this.committedRevision = snapshot.revision;
          this.page = snapshot;
        } catch (e) {
          this.dirty = true; // keep the edit in memory
          this.error = e;
          this.setStatus('error');
          return;
        }
      }
      this.error = null;
      this.savedAt = Date.now();
      this.setStatus('saved');
    };
    const p = run().finally(() => {
      if (this.saving === p) this.saving = null;
      // An edit that arrived after the loop's last check must not be left unsaved.
      if (this.dirty && this.status !== 'error') void this.kick();
      notifyRegistry();
    });
    this.saving = p;
    return p;
  }

  private setStatus(s: PageStatus) {
    this.status = s;
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l();
    notifyRegistry();
  }
}

// ---------------------------------------------------------------------------- registry

const handles = new Map<string, InkPageHandle>();
const registryListeners = new Set<() => void>();
let aggregate: SaveState = { status: 'idle' };
let notifyQueued = false;

function computeAggregate(): SaveState {
  let saving = false;
  let lastSaved = 0;
  const errored: InkPageHandle[] = [];
  for (const h of handles.values()) {
    if (h.status === 'error') errored.push(h);
    else if (h.status === 'saving') saving = true;
    else if (h.status === 'saved') lastSaved = Math.max(lastSaved, h.savedAt);
  }
  if (errored.length) {
    const message = describeSaveError(errored[0]!.error);
    return { status: 'error', message, retry: () => errored.forEach((h) => h.retry()) };
  }
  if (saving) return { status: 'saving' };
  if (lastSaved) return { status: 'saved', at: lastSaved };
  return { status: 'idle' };
}

function sameState(a: SaveState, b: SaveState): boolean {
  if (a.status !== b.status) return false;
  if (a.status === 'saved' && b.status === 'saved') return a.at === b.at;
  if (a.status === 'error' && b.status === 'error') return a.message === b.message;
  return true;
}

function notifyRegistry() {
  const next = computeAggregate();
  if (!sameState(next, aggregate) || next.status === 'error') aggregate = next;
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const l of registryListeners) l();
  });
}

export function acquireInkPage(spec: InkPageSpecLite): InkPageHandle {
  let h = handles.get(spec.inkPageId);
  if (!h) {
    h = new InkPageHandle(spec);
    handles.set(spec.inkPageId, h);
  } else {
    // Keep the newest spec (content revision may have changed); stored page data is untouched.
    h.spec = spec;
  }
  h.refs++;
  return h;
}

export function releaseInkPage(id: string): void {
  const h = handles.get(id);
  if (!h) return;
  h.refs = Math.max(0, h.refs - 1);
  if (h.refs > 0) return;
  void h.flush().then(() => {
    // Keep errored pages so the error (and Retry) stays visible.
    if (h.refs === 0 && h.status !== 'error' && !h.hasUnsavedChanges && handles.get(id) === h) {
      handles.delete(id);
      notifyRegistry();
    }
  });
}

export function getInkPageHandle(id: string): InkPageHandle | undefined {
  return handles.get(id);
}

/** Flush, then forget a page (used before deleting it so no pending write recreates it). */
export async function discardInkPage(id: string): Promise<void> {
  const h = handles.get(id);
  if (!h) return;
  await h.flush();
  handles.delete(id);
  notifyRegistry();
}

/** Await all pending ink writes (never rejects; failures stay visible in the save status). */
export async function flushAllInk(): Promise<void> {
  // Loop: a flush can be followed by new writes queued during it.
  for (let i = 0; i < 5; i++) {
    const pending = [...handles.values()].filter((h) => h.hasUnsavedChanges && h.status !== 'error');
    if (!pending.length) return;
    await Promise.all(pending.map((h) => h.flush()));
  }
}

/** True when some ink exists only in memory (unsaved or failed). */
export function hasUnsavedInk(): boolean {
  for (const h of handles.values()) if (h.hasUnsavedChanges || h.status === 'error') return true;
  return false;
}

export function getSaveState(): SaveState {
  return aggregate;
}

export function subscribeSaveState(fn: () => void): () => void {
  registryListeners.add(fn);
  return () => registryListeners.delete(fn);
}

/** Aggregated save status across all ink pages: error > saving > saved > idle. */
export function useSaveStatus(): SaveState {
  return useSyncExternalStore(subscribeSaveState, getSaveState, getSaveState);
}

/** Test helper. */
export function _resetInkRegistryForTests(): void {
  handles.clear();
  aggregate = { status: 'idle' };
}

// ---------------------------------------------------------------------------- auto flush
let autoFlushInstalled = false;
export function installAutoFlush(): void {
  if (autoFlushInstalled || typeof document === 'undefined' || typeof window === 'undefined') return;
  autoFlushInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushAllInk();
  });
  window.addEventListener('pagehide', () => {
    void flushAllInk();
  });
}
installAutoFlush();
