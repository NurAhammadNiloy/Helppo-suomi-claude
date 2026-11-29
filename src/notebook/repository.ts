/**
 * Notebook repository on the single app database (src/storage/db.ts).
 * Stores: 'notebooks', 'notebookPages'; ink goes through inkRepository (id `note:${pageMeta.id}`).
 * Multi-record changes use one IndexedDB transaction across notebooks + notebookPages.
 * Deleting a notebook moves it to trash (deletedAt); permanent deletion is a separate call that
 * the UI only makes after explicit confirmation.
 */
import { INK_SCHEMA_VERSION, NOTEBOOK_PAGE_HEIGHT, PAGE_WIDTH, type InkPage, type PaperTemplate } from '@/contracts/ink';
import type { Notebook, NotebookPageMeta } from '@/contracts/learning';
import { getDB, inkRepository, newId, putRecord } from '@/storage/db';
import { cloneStrokesWithNewIds } from '@/ink/core/edits';
import { discardInkPage, flushAllInk } from '@/ink/store/pageRegistry';

export const PAPER_TEMPLATE_VERSION = 1;
export const LESSON_NOTES_PREFIX = 'Lesson notes';

export function inkPageIdFor(pageId: string): string {
  return `note:${pageId}`;
}

function makePage(notebookId: string, template: PaperTemplate, title?: string): NotebookPageMeta {
  const p: NotebookPageMeta = {
    id: newId('pg'),
    notebookId,
    template,
    templateVersion: PAPER_TEMPLATE_VERSION,
    width: PAGE_WIDTH,
    height: NOTEBOOK_PAGE_HEIGHT,
    createdAt: Date.now(),
  };
  if (title) p.title = title;
  return p;
}

function cleanTitle(t: string, fallback: string): string {
  const s = t.replace(/\s+/g, ' ').trim().slice(0, 120);
  return s || fallback;
}

async function writeNotebookAndPages(notebook: Notebook, pages: NotebookPageMeta[] = [], deletePageIds: string[] = []): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['notebooks', 'notebookPages'], 'readwrite');
  await tx.objectStore('notebooks').put(notebook);
  for (const p of pages) await tx.objectStore('notebookPages').put(p);
  for (const id of deletePageIds) await tx.objectStore('notebookPages').delete(id);
  await tx.done;
}

export type NotebookSummary = Notebook & { pageCount: number };

export const notebookRepository = {
  async listNotebooks(opts: { includeDeleted?: boolean; query?: string } = {}): Promise<NotebookSummary[]> {
    const db = await getDB();
    const all = await db.getAll('notebooks');
    const q = opts.query?.trim().toLocaleLowerCase('fi');
    return all
      .filter((n) => (opts.includeDeleted ? true : !n.deletedAt))
      .filter((n) => !q || n.title.toLocaleLowerCase('fi').includes(q))
      .map((n) => ({ ...n, pageCount: n.pageIds.length }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async listTrash(): Promise<NotebookSummary[]> {
    const all = await this.listNotebooks({ includeDeleted: true });
    return all.filter((n) => !!n.deletedAt);
  },

  async getNotebook(id: string): Promise<Notebook | undefined> {
    const db = await getDB();
    return db.get('notebooks', id);
  },

  async listPages(notebookId: string): Promise<NotebookPageMeta[]> {
    const db = await getDB();
    const nb = await db.get('notebooks', notebookId);
    if (!nb) return [];
    const metas = await db.getAllFromIndex('notebookPages', 'byNotebook', notebookId);
    const byId = new Map(metas.map((m) => [m.id, m]));
    return nb.pageIds.map((id) => byId.get(id)).filter((m): m is NotebookPageMeta => !!m);
  },

  async createNotebook(
    title: string,
    opts: { template?: PaperTemplate; sourceLessonId?: string; firstPageTitle?: string } = {},
  ): Promise<{ notebook: Notebook; page: NotebookPageMeta }> {
    const now = Date.now();
    const id = newId('nb');
    const page = makePage(id, opts.template ?? 'ruled', opts.firstPageTitle);
    const notebook: Notebook = { id, title: cleanTitle(title, 'Untitled notebook'), pageIds: [page.id], createdAt: now, updatedAt: now, lastPageId: page.id };
    if (opts.sourceLessonId) notebook.sourceLessonId = opts.sourceLessonId;
    await writeNotebookAndPages(notebook, [page]);
    return { notebook, page };
  },

  async renameNotebook(id: string, title: string): Promise<Notebook> {
    const nb = await this.require(id);
    const next = { ...nb, title: cleanTitle(title, nb.title), updatedAt: Date.now() };
    await putRecord('notebooks', next);
    return next;
  },

  async trashNotebook(id: string): Promise<void> {
    const nb = await this.require(id);
    await putRecord('notebooks', { ...nb, deletedAt: Date.now() });
  },

  async restoreNotebook(id: string): Promise<void> {
    const nb = await this.require(id);
    const next: Notebook = { ...nb, updatedAt: Date.now() };
    delete next.deletedAt;
    await putRecord('notebooks', next);
  },

  /** Irreversible: removes the notebook, its page records and all its ink. UI must confirm first. */
  async deleteNotebookPermanently(id: string): Promise<void> {
    const db = await getDB();
    const nb = await db.get('notebooks', id);
    if (!nb) return;
    const metas = await db.getAllFromIndex('notebookPages', 'byNotebook', id);
    const pageIds = [...new Set([...nb.pageIds, ...metas.map((m) => m.id)])];
    for (const pid of pageIds) await discardInkPage(inkPageIdFor(pid));
    const tx = db.transaction(['notebooks', 'notebookPages'], 'readwrite');
    await tx.objectStore('notebooks').delete(id);
    for (const pid of pageIds) await tx.objectStore('notebookPages').delete(pid);
    await tx.done;
    for (const pid of pageIds) await inkRepository.deletePage(inkPageIdFor(pid));
  },

  async addPage(
    notebookId: string,
    template: PaperTemplate,
    opts: { afterPageId?: string; title?: string } = {},
  ): Promise<NotebookPageMeta> {
    const nb = await this.require(notebookId);
    const page = makePage(notebookId, template, opts.title);
    const idx = opts.afterPageId ? nb.pageIds.indexOf(opts.afterPageId) : -1;
    const pageIds = nb.pageIds.slice();
    if (idx >= 0) pageIds.splice(idx + 1, 0, page.id);
    else pageIds.push(page.id);
    await writeNotebookAndPages({ ...nb, pageIds, updatedAt: Date.now(), lastPageId: page.id }, [page]);
    return page;
  },

  async renamePage(pageId: string, title: string): Promise<NotebookPageMeta> {
    const db = await getDB();
    const meta = await db.get('notebookPages', pageId);
    if (!meta) throw new Error(`Page ${pageId} not found`);
    const next: NotebookPageMeta = { ...meta };
    const t = title.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (t) next.title = t;
    else delete next.title;
    await putRecord('notebookPages', next);
    return next;
  },

  async reorderPages(notebookId: string, pageIds: string[]): Promise<Notebook> {
    const nb = await this.require(notebookId);
    const same = pageIds.length === nb.pageIds.length && pageIds.every((id) => nb.pageIds.includes(id)) && new Set(pageIds).size === pageIds.length;
    if (!same) throw new Error('reorderPages: page set mismatch');
    const next = { ...nb, pageIds: pageIds.slice(), updatedAt: Date.now() };
    await putRecord('notebooks', next);
    return next;
  },

  /** Move a page by delta positions (−1 = up, +1 = down). Returns the new order. */
  async movePage(notebookId: string, pageId: string, delta: number): Promise<string[]> {
    const nb = await this.require(notebookId);
    const ids = nb.pageIds.slice();
    const from = ids.indexOf(pageId);
    if (from < 0) return ids;
    const to = Math.max(0, Math.min(ids.length - 1, from + delta));
    if (to === from) return ids;
    ids.splice(from, 1);
    ids.splice(to, 0, pageId);
    await this.reorderPages(notebookId, ids);
    return ids;
  },

  /** Deep copy of page meta + ink; every stroke gets a NEW id. Inserted after the original. */
  async duplicatePage(pageId: string): Promise<NotebookPageMeta> {
    await flushAllInk(); // copy what the learner sees, not an older stored revision
    const db = await getDB();
    const meta = await db.get('notebookPages', pageId);
    if (!meta) throw new Error(`Page ${pageId} not found`);
    const nb = await this.require(meta.notebookId);
    const copy: NotebookPageMeta = { ...meta, id: newId('pg'), createdAt: Date.now() };
    if (meta.title) copy.title = `${meta.title} (copy)`;
    const ink = await inkRepository.loadPage(inkPageIdFor(pageId));
    if (ink && ink.strokes.length) {
      const page: InkPage = {
        ...ink,
        id: inkPageIdFor(copy.id),
        documentId: nb.id,
        revision: 1,
        strokes: cloneStrokesWithNewIds(ink.strokes),
        updatedAt: Date.now(),
        schemaVersion: INK_SCHEMA_VERSION,
      };
      await inkRepository.savePage(page);
    }
    const ids = nb.pageIds.slice();
    const idx = ids.indexOf(pageId);
    ids.splice(idx >= 0 ? idx + 1 : ids.length, 0, copy.id);
    await writeNotebookAndPages({ ...nb, pageIds: ids, updatedAt: Date.now() }, [copy]);
    return copy;
  },

  /** Irreversible page delete (UI confirms first). */
  async deletePage(pageId: string): Promise<void> {
    const db = await getDB();
    const meta = await db.get('notebookPages', pageId);
    if (!meta) return;
    const nb = await db.get('notebooks', meta.notebookId);
    await discardInkPage(inkPageIdFor(pageId));
    if (nb) {
      const pageIds = nb.pageIds.filter((id) => id !== pageId);
      const next: Notebook = { ...nb, pageIds, updatedAt: Date.now() };
      if (next.lastPageId === pageId) {
        const i = nb.pageIds.indexOf(pageId);
        const fallback = pageIds[Math.min(i, pageIds.length - 1)];
        if (fallback) next.lastPageId = fallback;
        else delete next.lastPageId;
      }
      await writeNotebookAndPages(next, [], [pageId]);
    } else {
      await db.delete('notebookPages', pageId);
    }
    await inkRepository.deletePage(inkPageIdFor(pageId));
  },

  async setLastPage(notebookId: string, pageId: string): Promise<void> {
    const nb = await this.getNotebook(notebookId);
    if (!nb || nb.lastPageId === pageId || !nb.pageIds.includes(pageId)) return;
    await putRecord('notebooks', { ...nb, lastPageId: pageId });
  },

  /** Mark the notebook as recently edited (e.g. after ink saves). */
  async touch(notebookId: string): Promise<void> {
    const nb = await this.getNotebook(notebookId);
    if (!nb || nb.deletedAt) return;
    await putRecord('notebooks', { ...nb, updatedAt: Date.now() });
  },

  async require(id: string): Promise<Notebook> {
    const nb = await this.getNotebook(id);
    if (!nb) throw new Error(`Notebook ${id} not found`);
    return nb;
  },
};

/**
 * Reader "New note" button. One notebook per lesson, titled `Lesson notes: <title>` and linked by
 * Notebook.sourceLessonId (reused if it exists and is not in trash). Appends a new RULED page and
 * returns its id. The first call creates the notebook with its first ruled page.
 */
export async function createNoteFromLesson(lessonId: string, title: string): Promise<{ notebookId: string; pageId: string }> {
  const all = await notebookRepository.listNotebooks();
  const existing = all.find((n) => n.sourceLessonId === lessonId);
  const pageTitle = `${title} — ${new Date().toLocaleDateString('fi-FI')}`;
  if (existing) {
    const page = await notebookRepository.addPage(existing.id, 'ruled', { title: pageTitle });
    return { notebookId: existing.id, pageId: page.id };
  }
  const { notebook, page } = await notebookRepository.createNotebook(`${LESSON_NOTES_PREFIX}: ${title}`, {
    template: 'ruled',
    sourceLessonId: lessonId,
    firstPageTitle: pageTitle,
  });
  return { notebookId: notebook.id, pageId: page.id };
}
