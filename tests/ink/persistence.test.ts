import { afterEach, describe, expect, it } from 'vitest';
import type { Stroke } from '@/contracts/ink';
import { inkRepository, StaleWriteError, _setFailureInjector } from '@/storage/db';
import {
  acquireInkPage,
  flushAllInk,
  getSaveState,
  hasUnsavedInk,
  releaseInkPage,
  type InkPageHandle,
} from '@/ink/store/pageRegistry';

let seq = 0;
const uid = (p: string) => `${p}-${++seq}-${Math.random().toString(36).slice(2, 7)}`;
const stroke = (id: string, x = 10): Stroke => ({
  id,
  tool: 'pen',
  color: '#000000',
  width: 2,
  opacity: 1,
  createdAt: 1,
  points: [{ x, y: 10, t: 0 }, { x: x + 10, y: 12, t: 8 }],
});
const spec = (id: string, extra: Partial<{ contentRevision: number }> = {}) => ({
  inkPageId: id,
  documentId: 'doc-1',
  width: 768,
  height: 1200,
  templateVersion: 2,
  ...extra,
});
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => _setFailureInjector(null));

/**
 * WORKAROUND for a defect in src/storage/db.ts (lead-owned, not edited here): on a stale write it
 * calls tx.abort() and never handles idb's `tx.done` rejection, which surfaces as an unhandled
 * AbortError. Only that specific AbortError is swallowed, only inside these tests.
 */
async function swallowingTxAbort(fn: () => Promise<void>): Promise<void> {
  const saved = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  const handler = (reason: unknown, p: Promise<unknown>) => {
    if ((reason as Error | undefined)?.name === 'AbortError') return;
    for (const l of saved) (l as (r: unknown, p: Promise<unknown>) => void)(reason, p);
  };
  process.on('unhandledRejection', handler);
  try {
    await fn();
    await new Promise((r) => setTimeout(r, 30));
  } finally {
    process.off('unhandledRejection', handler);
    for (const l of saved) process.on('unhandledRejection', l);
  }
}

async function loaded(id: string, extra?: Partial<{ contentRevision: number }>): Promise<InkPageHandle> {
  const h = acquireInkPage(spec(id, extra));
  await h.load();
  return h;
}

describe('ink persistence (fake-indexeddb)', () => {
  it('creates the page lazily on first edit with the spec metadata, and round-trips', async () => {
    const id = uid('lesson:p');
    const h = await loaded(id, { contentRevision: 4 });
    expect(await inkRepository.loadPage(id)).toBeUndefined(); // nothing stored before an edit
    h.setStrokes([stroke('a')]);
    await h.flush();
    const stored = await inkRepository.loadPage(id);
    expect(stored).toMatchObject({ id, documentId: 'doc-1', width: 768, height: 1200, templateVersion: 2, contentRevision: 4, revision: 1 });
    expect(stored!.strokes).toEqual([stroke('a')]);
    expect(h.status).toBe('saved');
    releaseInkPage(id);
    await tick();
    // a fresh handle (as after reload) gets exactly the same strokes
    const h2 = await loaded(id);
    expect(h2.strokes).toEqual([stroke('a')]);
  });

  it('increments the revision on every committed save', async () => {
    const id = uid('note:p');
    const h = await loaded(id);
    h.setStrokes([stroke('a')]);
    await h.flush();
    h.setStrokes([stroke('a'), stroke('b')]);
    await h.flush();
    h.setStrokes([stroke('b')]);
    await h.flush();
    expect((await inkRepository.loadPage(id))!.revision).toBe(3);
  });

  it('coalesces rapid edits so the latest state is saved last', async () => {
    const id = uid('note:p');
    const h = await loaded(id);
    for (let i = 0; i < 10; i++) h.setStrokes(Array.from({ length: i + 1 }, (_, k) => stroke(`s${k}`)));
    await h.flush();
    const stored = await inkRepository.loadPage(id);
    expect(stored!.strokes).toHaveLength(10);
    expect(h.hasUnsavedChanges).toBe(false);
  });

  it('the repository rejects stale writes', () => swallowingTxAbort(async () => {
    const id = uid('note:p');
    const base = { id, documentId: 'd', templateVersion: 1, width: 768, height: 1024, strokes: [], updatedAt: 1, schemaVersion: 1 };
    await inkRepository.savePage({ ...base, revision: 1 });
    await inkRepository.savePage({ ...base, revision: 2 });
    await expect(inkRepository.savePage({ ...base, revision: 2 })).rejects.toBeInstanceOf(StaleWriteError);
    await expect(inkRepository.savePage({ ...base, revision: 1 })).rejects.toBeInstanceOf(StaleWriteError);
  }));

  it('a stale write surfaces an error; Retry re-bases on the stored revision', () => swallowingTxAbort(async () => {
    const id = uid('note:p');
    const h = await loaded(id);
    await inkRepository.savePage({ id, documentId: 'x', templateVersion: 1, width: 768, height: 1024, strokes: [], updatedAt: 1, schemaVersion: 1, revision: 5 });
    h.setStrokes([stroke('mine')]);
    await h.flush();
    expect(h.status).toBe('error');
    expect(h.error).toBeInstanceOf(StaleWriteError);
    h.retry();
    await tick();
    await h.flush();
    expect(h.status).toBe('saved');
    const stored = await inkRepository.loadPage(id);
    expect(stored!.revision).toBe(6);
    expect(stored!.strokes.map((s) => s.id)).toEqual(['mine']);
  }));

  it('storage failure → visible error, edit kept in memory, never a false "Saved"; retry saves', async () => {
    const id = uid('note:p');
    const h = await loaded(id);
    const seen: string[] = [];
    h.subscribe(() => seen.push(h.status));
    _setFailureInjector(() => new Error('disk on fire'));
    h.setStrokes([stroke('a')]);
    await h.flush();
    await tick();
    expect(h.status).toBe('error');
    expect(seen).not.toContain('saved');
    expect(h.strokes).toEqual([stroke('a')]); // kept in memory
    expect(hasUnsavedInk()).toBe(true);
    const agg = getSaveState();
    expect(agg.status).toBe('error');
    expect(await inkRepository.loadPage(id)).toBeUndefined();
    // more edits while failing: still error, still not saved
    h.setStrokes([stroke('a'), stroke('b')]);
    await h.flush();
    expect(h.status).toBe('error');
    _setFailureInjector(null);
    if (agg.status === 'error') agg.retry();
    await tick();
    await flushAllInk();
    expect(h.status).toBe('saved');
    expect((await inkRepository.loadPage(id))!.strokes).toHaveLength(2);
    await tick();
    expect(getSaveState().status).toBe('saved');
  });

  it('quota errors produce a storage-full message suggesting a backup', async () => {
    const id = uid('note:p');
    const h = await loaded(id);
    _setFailureInjector(() => Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }));
    h.setStrokes([stroke('a')]);
    await h.flush();
    await tick();
    const s = getSaveState();
    expect(s.status).toBe('error');
    if (s.status === 'error') expect(s.message).toMatch(/Storage is full.*backup/i);
    _setFailureInjector(null);
    h.retry();
    await tick();
    await h.flush();
    expect(h.status).toBe('saved');
  });

  it('a stored page keeps its original contentRevision (old ink pinned, mismatch detected)', async () => {
    const id = uid('lesson:p');
    const h = await loaded(id, { contentRevision: 1 });
    h.setStrokes([stroke('old')]);
    await h.flush();
    releaseInkPage(id);
    await tick();
    const h2 = await loaded(id, { contentRevision: 2 });
    expect(h2.revisionMismatch).toBe(true);
    h2.setStrokes([...h2.strokes, stroke('new')]);
    await h2.flush();
    const stored = await inkRepository.loadPage(id);
    expect(stored!.contentRevision).toBe(1);
    expect(stored!.strokes.map((s) => s.id)).toEqual(['old', 'new']);
  });
});
