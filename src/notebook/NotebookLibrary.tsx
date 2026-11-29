import { useCallback, useEffect, useState } from 'react';
import type { PaperTemplate } from '@/contracts/ink';
import { notebookRepository, type NotebookSummary } from './repository';
import './notebook.css';

export type NotebookLibraryProps = {
  /** Open a notebook (pageId = page to show, usually the last opened page). */
  onOpen(notebookId: string, pageId?: string): void;
  className?: string;
};

const TEMPLATES: { id: PaperTemplate; label: string }[] = [
  { id: 'ruled', label: 'Ruled' },
  { id: 'blank', label: 'Blank' },
  { id: 'grid', label: 'Grid' },
  { id: 'dot', label: 'Dots' },
];

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function NotebookLibrary({ onOpen, className }: NotebookLibraryProps) {
  const [view, setView] = useState<'all' | 'trash'>('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<NotebookSummary[] | null>(null);
  const [trashCount, setTrashCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<PaperTemplate>('ruled');
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const trash = await notebookRepository.listTrash();
      setTrashCount(trash.length);
      if (view === 'trash') {
        const q = query.trim().toLocaleLowerCase('fi');
        setItems(q ? trash.filter((n) => n.title.toLocaleLowerCase('fi').includes(q)) : trash);
      } else setItems(await notebookRepository.listNotebooks({ query }));
      setError(null);
    } catch {
      setError('Could not read your notebooks from this device.');
    }
  }, [view, query]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>, failMsg: string) => {
    try {
      await fn();
      await reload();
    } catch {
      setError(failMsg);
    }
  };

  const create = async () => {
    try {
      const { notebook, page } = await notebookRepository.createNotebook(newTitle || 'Untitled notebook', { template: newTemplate });
      setCreating(false);
      setNewTitle('');
      onOpen(notebook.id, page.id);
    } catch {
      setError('Could not create the notebook (storage error). Nothing was lost.');
    }
  };

  return (
    <section className={`nb-library${className ? ` ${className}` : ''}`} aria-labelledby="nb-library-title">
      <header className="nb-library-head">
        <h2 id="nb-library-title">Notebooks</h2>
        <input
          className="nb-input nb-search"
          type="search"
          placeholder="Find by title"
          aria-label="Find notebooks by title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="nb-tabs" role="tablist" aria-label="Notebook list">
          <button type="button" role="tab" aria-selected={view === 'all'} className={`nb-tab${view === 'all' ? ' nb-tab--on' : ''}`} onClick={() => setView('all')}>
            Notebooks
          </button>
          <button type="button" role="tab" aria-selected={view === 'trash'} className={`nb-tab${view === 'trash' ? ' nb-tab--on' : ''}`} onClick={() => setView('trash')}>
            Trash{trashCount ? ` (${trashCount})` : ''}
          </button>
        </div>
        {view === 'all' && (
          <button type="button" className="nb-btn nb-btn--primary" onClick={() => setCreating((c) => !c)} aria-expanded={creating}>
            New notebook
          </button>
        )}
      </header>

      {error && (
        <p className="nb-error" role="alert">
          {error}
        </p>
      )}

      {creating && view === 'all' && (
        <form
          className="nb-create"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="nb-field">
            <span>Title</span>
            <input className="nb-input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Kappale 1 words" autoFocus />
          </label>
          <fieldset className="nb-field nb-templates">
            <legend>Paper</legend>
            {TEMPLATES.map((t) => (
              <label key={t.id} className={`nb-template${newTemplate === t.id ? ' nb-template--on' : ''}`}>
                <input type="radio" name="nb-template" value={t.id} checked={newTemplate === t.id} onChange={() => setNewTemplate(t.id)} />
                <span className={`nb-paper nb-paper--${t.id}`} aria-hidden="true" />
                {t.label}
              </label>
            ))}
          </fieldset>
          <div className="nb-row">
            <button type="submit" className="nb-btn nb-btn--primary">
              Create
            </button>
            <button type="button" className="nb-btn" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {items === null ? (
        <p className="nb-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="nb-muted">{view === 'trash' ? 'Trash is empty.' : query ? 'No notebook has that title.' : 'No notebooks yet. Create one to start writing.'}</p>
      ) : (
        <ul className="nb-list">
          {items.map((n) => (
            <li key={n.id} className="nb-item">
              {renaming?.id === n.id ? (
                <form
                  className="nb-row nb-grow"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = renaming.title;
                    setRenaming(null);
                    void run(() => notebookRepository.renameNotebook(n.id, t), 'Could not rename the notebook.');
                  }}
                >
                  <input className="nb-input nb-grow" aria-label="New title" value={renaming.title} onChange={(e) => setRenaming({ id: n.id, title: e.target.value })} autoFocus />
                  <button type="submit" className="nb-btn nb-btn--primary">
                    Save
                  </button>
                  <button type="button" className="nb-btn" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    className="nb-item-main"
                    disabled={view === 'trash'}
                    onClick={() => onOpen(n.id, n.lastPageId)}
                    aria-label={`Open ${n.title}${n.lastPageId ? ' at last page' : ''}`}
                  >
                    <span className="nb-item-title">{n.title}</span>
                    <span className="nb-item-meta">
                      {n.pageCount} {n.pageCount === 1 ? 'page' : 'pages'} · updated {formatDate(n.updatedAt)}
                      {n.sourceLessonId ? ' · from a lesson' : ''}
                      {view === 'trash' && n.deletedAt ? ` · in trash since ${formatDate(n.deletedAt)}` : ''}
                    </span>
                  </button>
                  {view === 'all' ? (
                    <div className="nb-row">
                      <button type="button" className="nb-btn" onClick={() => setRenaming({ id: n.id, title: n.title })}>
                        Rename
                      </button>
                      <button type="button" className="nb-btn" onClick={() => void run(() => notebookRepository.trashNotebook(n.id), 'Could not move to trash.')}>
                        Move to trash
                      </button>
                    </div>
                  ) : confirmDelete === n.id ? (
                    <div className="nb-row nb-confirm" role="alertdialog" aria-label="Confirm permanent delete">
                      <span>Delete “{n.title}” and all its handwriting forever? This cannot be undone.</span>
                      <button
                        type="button"
                        className="nb-btn nb-btn--danger"
                        onClick={() => {
                          setConfirmDelete(null);
                          void run(() => notebookRepository.deleteNotebookPermanently(n.id), 'Could not delete the notebook.');
                        }}
                      >
                        Delete forever
                      </button>
                      <button type="button" className="nb-btn" onClick={() => setConfirmDelete(null)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="nb-row">
                      <button type="button" className="nb-btn" onClick={() => void run(() => notebookRepository.restoreNotebook(n.id), 'Could not restore.')}>
                        Restore
                      </button>
                      <button type="button" className="nb-btn nb-btn--danger" onClick={() => setConfirmDelete(n.id)}>
                        Delete permanently…
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
