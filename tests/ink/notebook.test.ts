import { describe, expect, it } from 'vitest';
import type { Stroke } from '@/contracts/ink';
import { inkRepository } from '@/storage/db';
import { createNoteFromLesson, inkPageIdFor, notebookRepository } from '@/notebook/repository';
import { exportNotebookPdf } from '@/ink/export/exportInk';

const stroke = (id: string): Stroke => ({
  id,
  tool: 'pen',
  color: '#000000',
  width: 2,
  opacity: 1,
  createdAt: 1,
  points: [{ x: 1, y: 1, t: 0 }, { x: 20, y: 30, t: 8 }],
});

describe('notebook repository', () => {
  it('creates a notebook with one page and finds it by title', async () => {
    const { notebook, page } = await notebookRepository.createNotebook('Kappale 1 sanat', { template: 'grid' });
    expect(notebook.pageIds).toEqual([page.id]);
    expect(notebook.lastPageId).toBe(page.id);
    expect(page).toMatchObject({ template: 'grid', width: 768, height: 1024, notebookId: notebook.id });
    const found = await notebookRepository.listNotebooks({ query: 'kappale' });
    expect(found.map((n) => n.id)).toContain(notebook.id);
    expect(found.find((n) => n.id === notebook.id)!.pageCount).toBe(1);
    await notebookRepository.renameNotebook(notebook.id, 'Sanat ä ö');
    expect((await notebookRepository.getNotebook(notebook.id))!.title).toBe('Sanat ä ö');
  });

  it('adds pages after the current page, reorders and moves', async () => {
    const { notebook, page: p1 } = await notebookRepository.createNotebook('Order');
    const p3 = await notebookRepository.addPage(notebook.id, 'dot');
    const p2 = await notebookRepository.addPage(notebook.id, 'blank', { afterPageId: p1.id });
    expect((await notebookRepository.listPages(notebook.id)).map((p) => p.id)).toEqual([p1.id, p2.id, p3.id]);
    await notebookRepository.movePage(notebook.id, p3.id, -2);
    expect((await notebookRepository.listPages(notebook.id)).map((p) => p.id)).toEqual([p3.id, p1.id, p2.id]);
    await notebookRepository.reorderPages(notebook.id, [p2.id, p1.id, p3.id]);
    expect((await notebookRepository.getNotebook(notebook.id))!.pageIds).toEqual([p2.id, p1.id, p3.id]);
    await expect(notebookRepository.reorderPages(notebook.id, [p1.id])).rejects.toThrow();
  });

  it('duplicates a page with a deep copy of its ink and all-new stroke ids', async () => {
    const { notebook, page } = await notebookRepository.createNotebook('Dup');
    await inkRepository.savePage({
      id: inkPageIdFor(page.id),
      documentId: notebook.id,
      templateVersion: 1,
      width: 768,
      height: 1024,
      revision: 1,
      strokes: [stroke('a'), stroke('b')],
      updatedAt: 1,
      schemaVersion: 1,
    });
    await notebookRepository.renamePage(page.id, 'Verbit');
    const copy = await notebookRepository.duplicatePage(page.id);
    expect(copy.id).not.toBe(page.id);
    expect(copy.title).toBe('Verbit (copy)');
    expect((await notebookRepository.getNotebook(notebook.id))!.pageIds).toEqual([page.id, copy.id]);
    const ink = await inkRepository.loadPage(inkPageIdFor(copy.id));
    expect(ink!.strokes).toHaveLength(2);
    const ids = ink!.strokes.map((s) => s.id);
    expect(ids).not.toContain('a');
    expect(new Set(ids).size).toBe(2);
    expect(ink!.strokes[0]!.points).toEqual(stroke('a').points);
    // original untouched
    expect((await inkRepository.loadPage(inkPageIdFor(page.id)))!.strokes.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('deletes a page and its ink; lastPage falls back', async () => {
    const { notebook, page } = await notebookRepository.createNotebook('Del');
    const p2 = await notebookRepository.addPage(notebook.id, 'ruled');
    await inkRepository.savePage({ id: inkPageIdFor(p2.id), documentId: notebook.id, templateVersion: 1, width: 768, height: 1024, revision: 1, strokes: [stroke('x')], updatedAt: 1, schemaVersion: 1 });
    await notebookRepository.deletePage(p2.id);
    const nb = (await notebookRepository.getNotebook(notebook.id))!;
    expect(nb.pageIds).toEqual([page.id]);
    expect(nb.lastPageId).toBe(page.id);
    expect(await inkRepository.loadPage(inkPageIdFor(p2.id))).toBeUndefined();
  });

  it('trash → restore → delete permanently', async () => {
    const { notebook, page } = await notebookRepository.createNotebook('Trash me');
    await inkRepository.savePage({ id: inkPageIdFor(page.id), documentId: notebook.id, templateVersion: 1, width: 768, height: 1024, revision: 1, strokes: [stroke('x')], updatedAt: 1, schemaVersion: 1 });
    await notebookRepository.trashNotebook(notebook.id);
    expect((await notebookRepository.listNotebooks()).some((n) => n.id === notebook.id)).toBe(false);
    expect((await notebookRepository.listTrash()).some((n) => n.id === notebook.id)).toBe(true);
    await notebookRepository.restoreNotebook(notebook.id);
    const restored = await notebookRepository.getNotebook(notebook.id);
    expect(restored!.deletedAt).toBeUndefined();
    expect(await inkRepository.loadPage(inkPageIdFor(page.id))).toBeDefined(); // ink survives trash
    await notebookRepository.trashNotebook(notebook.id);
    await notebookRepository.deleteNotebookPermanently(notebook.id);
    expect(await notebookRepository.getNotebook(notebook.id)).toBeUndefined();
    expect(await notebookRepository.listPages(notebook.id)).toEqual([]);
    expect(await inkRepository.loadPage(inkPageIdFor(page.id))).toBeUndefined();
  });

  it('createNoteFromLesson creates then reuses the lesson notebook, appending ruled pages', async () => {
    const a = await createNoteFromLesson('k1-l2', 'Tervehdykset');
    const b = await createNoteFromLesson('k1-l2', 'Tervehdykset');
    expect(b.notebookId).toBe(a.notebookId);
    expect(b.pageId).not.toBe(a.pageId);
    const nb = (await notebookRepository.getNotebook(a.notebookId))!;
    expect(nb.sourceLessonId).toBe('k1-l2');
    expect(nb.title).toMatch(/^Lesson notes: Tervehdykset/);
    const pages = await notebookRepository.listPages(a.notebookId);
    expect(pages.map((p) => p.id)).toEqual([a.pageId, b.pageId]);
    expect(pages.every((p) => p.template === 'ruled')).toBe(true);
    const other = await createNoteFromLesson('k1-l3', 'Numerot');
    expect(other.notebookId).not.toBe(a.notebookId);
  });

  it('setLastPage stores the reopened page', async () => {
    const { notebook } = await notebookRepository.createNotebook('Last');
    const p2 = await notebookRepository.addPage(notebook.id, 'ruled');
    await notebookRepository.setLastPage(notebook.id, p2.id);
    expect((await notebookRepository.getNotebook(notebook.id))!.lastPageId).toBe(p2.id);
  });
});

describe('notebook PDF export (rasterizer stubbed: jsdom has no canvas)', () => {
  it('produces an A4 PDF blob with one image page per notebook page', async () => {
    const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const meta = (id: string) => ({ id, notebookId: 'n', template: 'ruled' as const, templateVersion: 1, width: 768, height: 1024, createdAt: 1 });
    const blob = await exportNotebookPdf('Sanat', [{ meta: meta('a'), ink: undefined }, { meta: meta('b'), ink: undefined }], {
      deliver: false,
      rasterize: () => ({ dataUrl: png1x1, format: 'PNG' }),
    });
    expect(blob.type).toBe('application/pdf');
    const text = await new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.readAsText(blob);
    });
    expect(text.startsWith('%PDF')).toBe(true);
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(2);
  });
});
