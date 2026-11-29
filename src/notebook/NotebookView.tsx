import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INK_SCHEMA_VERSION, type InkPageSpec, type PaperTemplate, type Stroke } from '@/contracts/ink';
import type { Notebook, NotebookPageMeta } from '@/contracts/learning';
import { inkRepository } from '@/storage/db';
import { InkDocumentView, type InkDocumentHandle } from '@/ink/components/InkDocumentView';
import { InkToolbar } from '@/ink/components/InkToolbar';
import { exportNotebookPdf, exportPagePng, safeFilename } from '@/ink/export/exportInk';
import { flushAllInk, getInkPageHandle, useSaveStatus } from '@/ink/store/pageRegistry';
import { inkPageIdFor, notebookRepository } from './repository';
import { PageThumbnail } from './PageThumbnail';
import './notebook.css';

export type NotebookViewProps = {
  notebookId: string;
  /** Page to open first (defaults to the notebook's last opened page). */
  initialPageId?: string;
  onBack?(): void;
  /** Called with Notebook.sourceLessonId to open the originating lesson. */
  onOpenLesson?(lessonId: string): void;
  className?: string;
};

const TEMPLATES: { id: PaperTemplate; label: string }[] = [
  { id: 'ruled', label: 'Ruled' },
  { id: 'blank', label: 'Blank' },
  { id: 'grid', label: 'Grid' },
  { id: 'dot', label: 'Dots' },
];

async function strokesFor(pageId: string): Promise<readonly Stroke[]> {
  const id = inkPageIdFor(pageId);
  const h = getInkPageHandle(id);
  if (h?.loaded) return h.strokes;
  return (await inkRepository.loadPage(id))?.strokes ?? [];
}

export function NotebookView({ notebookId, initialPageId, onBack, onOpenLesson, className }: NotebookViewProps) {
  const viewRef = useRef<InkDocumentHandle>(null);
  const [notebook, setNotebook] = useState<Notebook | null>(null);
  const [pages, setPages] = useState<NotebookPageMeta[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [startPage, setStartPage] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [nb, list] = await Promise.all([notebookRepository.getNotebook(notebookId), notebookRepository.listPages(notebookId)]);
      setNotebook(nb ?? null);
      setPages(list);
      setError(nb ? null : 'This notebook no longer exists.');
      return { nb, list };
    } catch {
      setError('Could not read this notebook from the device.');
      return { nb: undefined, list: [] as NotebookPageMeta[] };
    }
  }, [notebookId]);

  useEffect(() => {
    let cancelled = false;
    void reload().then(({ nb, list }) => {
      if (cancelled) return;
      const first = initialPageId ?? nb?.lastPageId ?? list[0]?.id;
      const valid = list.find((p) => p.id === first)?.id ?? list[0]?.id;
      setStartPage(valid ? inkPageIdFor(valid) : undefined);
      setCurrentId(valid ?? null);
      setReady(true);
    });
    return () => {
      cancelled = true;
      void flushAllInk();
    };
  }, [reload, initialPageId]);

  // Keep the notebook's "updated" time in step with saved ink (throttled).
  const save = useSaveStatus();
  const lastTouch = useRef(0);
  useEffect(() => {
    if (save.status !== 'saved') return;
    if (save.at - lastTouch.current < 10_000) return;
    lastTouch.current = save.at;
    void notebookRepository.touch(notebookId).catch(() => undefined);
  }, [save, notebookId]);

  const specs: InkPageSpec[] = useMemo(
    () =>
      (pages ?? []).map((p, i) => ({
        inkPageId: inkPageIdFor(p.id),
        width: p.width,
        height: p.height,
        templateVersion: p.templateVersion,
        paper: p.template,
        label: p.title ?? `Page ${i + 1}`,
      })),
    [pages],
  );

  const onVisible = useCallback(
    (inkPageId: string) => {
      const pid = inkPageId.replace(/^note:/, '');
      setCurrentId(pid);
      void notebookRepository.setLastPage(notebookId, pid).catch(() => undefined);
    },
    [notebookId],
  );

  const current = pages?.find((p) => p.id === currentId) ?? null;
  const currentIndex = current && pages ? pages.indexOf(current) : -1;

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError(`${label} failed: ${e instanceof Error ? e.message : 'storage error'}. Your ink is kept on screen.`);
    } finally {
      setBusy(null);
    }
  };

  const goTo = (pageId: string) => {
    setCurrentId(pageId);
    // Wait for React to lay out a new page before scrolling.
    requestAnimationFrame(() => viewRef.current?.scrollToPage(inkPageIdFor(pageId)));
  };

  const addPage = (template: PaperTemplate) =>
    act('Add page', async () => {
      setPicker(false);
      const p = await notebookRepository.addPage(notebookId, template, current ? { afterPageId: current.id } : {});
      await reload();
      goTo(p.id);
    });

  const move = (delta: number) =>
    current &&
    act('Move page', async () => {
      await notebookRepository.movePage(notebookId, current.id, delta);
      await reload();
      goTo(current.id);
    });

  const duplicate = () =>
    current &&
    act('Duplicate page', async () => {
      const copy = await notebookRepository.duplicatePage(current.id);
      await reload();
      goTo(copy.id);
    });

  const remove = () =>
    current &&
    act('Delete page', async () => {
      setConfirmDelete(false);
      await notebookRepository.deletePage(current.id);
      const { list } = await reload();
      const next = list[Math.min(Math.max(0, currentIndex), list.length - 1)];
      if (next) goTo(next.id);
      else setCurrentId(null);
    });

  const exportPng = () =>
    current &&
    act('Export page', async () => {
      await flushAllInk();
      const strokes = await strokesFor(current.id);
      const name = `${notebook?.title ?? 'Notebook'} – ${current.title ?? `page ${currentIndex + 1}`}`;
      await exportPagePng({ width: current.width, height: current.height, strokes }, { paper: current.template, filename: safeFilename(name, 'png') });
    });

  const exportPdf = () =>
    pages &&
    act('Export PDF', async () => {
      await flushAllInk();
      const items = await Promise.all(
        pages.map(async (meta) => {
          const strokes = await strokesFor(meta.id);
          return {
            meta,
            ink: {
              id: inkPageIdFor(meta.id),
              documentId: notebookId,
              templateVersion: meta.templateVersion,
              width: meta.width,
              height: meta.height,
              revision: 0,
              strokes: strokes.slice(),
              updatedAt: Date.now(),
              schemaVersion: INK_SCHEMA_VERSION,
            },
          };
        }),
      );
      await exportNotebookPdf(notebook?.title ?? 'Notebook', items);
    });

  if (error && !notebook) {
    return (
      <div className={`nb-view${className ? ` ${className}` : ''}`}>
        <p className="nb-error" role="alert">
          {error}
        </p>
        {onBack && (
          <button type="button" className="nb-btn" onClick={onBack}>
            Back to notebooks
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`nb-view${className ? ` ${className}` : ''}`}>
      <header className="nb-view-head">
        {onBack && (
          <button type="button" className="nb-btn" onClick={() => void flushAllInk().then(onBack)}>
            ‹ Notebooks
          </button>
        )}
        <h2 className="nb-view-title">{notebook?.title ?? '…'}</h2>
        {notebook?.sourceLessonId && onOpenLesson && (
          <button type="button" className="nb-btn" onClick={() => void flushAllInk().then(() => onOpenLesson(notebook.sourceLessonId!))}>
            Open lesson
          </button>
        )}
        <div className="nb-grow" />
        <div className="nb-picker-wrap">
          <button type="button" className="nb-btn nb-btn--primary" aria-expanded={picker} onClick={() => setPicker((p) => !p)} disabled={!!busy}>
            Add page
          </button>
          {picker && (
            <div className="nb-picker" role="dialog" aria-label="Choose paper for the new page">
              {TEMPLATES.map((t) => (
                <button key={t.id} type="button" className="nb-template-btn" onClick={() => void addPage(t.id)}>
                  <span className={`nb-paper nb-paper--${t.id}`} aria-hidden="true" />
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="nb-btn" onClick={() => void exportPdf()} disabled={!!busy || !pages?.length}>
          Export PDF
        </button>
      </header>
      {error && (
        <p className="nb-error" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="nb-muted" role="status">
          {busy}…
        </p>
      )}

      <div className="nb-body">
        <aside className="nb-sidebar" aria-label="Pages">
          <ol className="nb-thumbs">
            {(pages ?? []).map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`nb-thumb${p.id === currentId ? ' nb-thumb--on' : ''}`}
                  aria-current={p.id === currentId ? 'page' : undefined}
                  onClick={() => goTo(p.id)}
                >
                  <PageThumbnail meta={p} />
                  <span className="nb-thumb-label">
                    {i + 1}. {p.title ?? TEMPLATES.find((t) => t.id === p.template)?.label ?? 'Page'}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {current && (
            <div className="nb-page-actions" aria-label="Current page actions">
              {renaming === current.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const input = (e.currentTarget.elements.namedItem('title') as HTMLInputElement | null)?.value ?? '';
                    setRenaming(null);
                    void act('Rename page', async () => {
                      await notebookRepository.renamePage(current.id, input);
                      await reload();
                    });
                  }}
                >
                  <input name="title" className="nb-input" defaultValue={current.title ?? ''} aria-label="Page title" autoFocus />
                  <div className="nb-row">
                    <button type="submit" className="nb-btn nb-btn--primary">
                      Save
                    </button>
                    <button type="button" className="nb-btn" onClick={() => setRenaming(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : confirmDelete ? (
                <div role="alertdialog" aria-label="Confirm delete page">
                  <p>Delete page {currentIndex + 1} and its handwriting? This cannot be undone.</p>
                  <div className="nb-row">
                    <button type="button" className="nb-btn nb-btn--danger" onClick={() => void remove()}>
                      Delete page
                    </button>
                    <button type="button" className="nb-btn" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="nb-muted">Page {currentIndex + 1}</div>
                  <button type="button" className="nb-btn" onClick={() => setRenaming(current.id)}>
                    Rename
                  </button>
                  <div className="nb-row">
                    <button type="button" className="nb-btn" aria-label="Move page up" disabled={currentIndex <= 0 || !!busy} onClick={() => void move(-1)}>
                      ↑ Up
                    </button>
                    <button type="button" className="nb-btn" aria-label="Move page down" disabled={!pages || currentIndex >= pages.length - 1 || !!busy} onClick={() => void move(1)}>
                      ↓ Down
                    </button>
                  </div>
                  <button type="button" className="nb-btn" onClick={() => void duplicate()} disabled={!!busy}>
                    Duplicate
                  </button>
                  <button type="button" className="nb-btn" onClick={() => void exportPng()} disabled={!!busy}>
                    Export page (PNG)
                  </button>
                  <button type="button" className="nb-btn nb-btn--danger" onClick={() => setConfirmDelete(true)} disabled={!!busy}>
                    Delete page…
                  </button>
                </>
              )}
            </div>
          )}
        </aside>
        <main className="nb-main">
          <InkToolbar target={viewRef} showModeToggle={false} />
          {pages && pages.length === 0 ? (
            <p className="nb-muted nb-empty">This notebook has no pages. Use “Add page”.</p>
          ) : pages && ready ? (
            <InkDocumentView
              ref={viewRef}
              documentId={notebookId}
              pages={specs}
              initialInkPageId={startPage}
              onVisiblePageChange={onVisible}
              forceMode="ink"
              ariaLabel={`${notebook?.title ?? 'Notebook'} pages`}
            />
          ) : (
            <p className="nb-muted nb-empty">Loading…</p>
          )}
        </main>
      </div>
    </div>
  );
}
