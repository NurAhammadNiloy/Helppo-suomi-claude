/**
 * Integration of A4 (ink + notebook) into A5's app shell (lead).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { InkToolbar, PencilCalibration } from '@/ink';
import { NotebookLibrary, NotebookView, createNoteFromLesson, notebookRepository, type NotebookSummary } from '@/notebook';
import { inkHandleFor } from '@/reader/PageHost';
import { getCourse } from '@/content';

/** Notebook destination: library ↔ notebook view, with optional ?nb=&page= deep link in the hash. */
export function NotebookSlot(): ReactNode {
  const parse = () => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    return { nb: q.get('nb') ?? undefined, page: q.get('page') ?? undefined, calib: q.get('calibration') === '1' };
  };
  const [state, setState] = useState(parse);
  useEffect(() => {
    const on = () => setState(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (q: string) => { window.location.hash = `#/notebook${q ? `?${q}` : ''}`; };

  if (state.calib) {
    return (
      <div data-slot="calibration">
        <button type="button" className="btn" onClick={() => go('')}>← Notebooks</button>
        <PencilCalibration />
      </div>
    );
  }
  if (state.nb) {
    return (
      <NotebookView
        notebookId={state.nb}
        initialPageId={state.page}
        onBack={() => go('')}
        onOpenLesson={(lessonId) => { window.location.hash = `#/book/${lessonId}`; }}
      />
    );
  }
  return (
    <div data-slot="notebook">
      <NotebookLibrary onOpen={(id, page) => go(`nb=${encodeURIComponent(id)}${page ? `&page=${encodeURIComponent(page)}` : ''}`)} />
      <p className="muted" style={{ marginTop: 16 }}>
        Testing your Apple Pencil? <a href="#/notebook?calibration=1">Open the Pencil calibration page</a>.
      </p>
    </div>
  );
}

export function ReaderToolbarSlot({ documentId }: { documentId: string }): ReactNode {
  return <InkToolbar target={inkHandleFor(documentId)} floating />;
}

export function RecentNotesSlot(): ReactNode {
  const [items, setItems] = useState<NotebookSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    notebookRepository.listNotebooks().then((l) => alive && setItems(l.slice(0, 3))).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, []);
  if (!items || items.length === 0) return null;
  return (
    <section className="card" aria-labelledby="recent-notes-h">
      <h2 id="recent-notes-h" style={{ marginTop: 0 }}>Recent handwritten notes</h2>
      <ul className="plain-list">
        {items.map((n) => (
          <li key={n.id}>
            <a href={`#/notebook?nb=${encodeURIComponent(n.id)}${n.lastPageId ? `&page=${encodeURIComponent(n.lastPageId)}` : ''}`}>
              {n.title}
            </a>{' '}
            <span className="muted">· {n.pageCount} {n.pageCount === 1 ? 'page' : 'pages'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const newNoteFromLesson: ((lessonId: string, pageId: string) => void | Promise<void>) | undefined = async (lessonId) => {
  const lesson = getCourse().lessons.get(lessonId);
  const { notebookId, pageId } = await createNoteFromLesson(lessonId, lesson ? `${lesson.titleFi} — ${lesson.titleEn}` : lessonId);
  window.location.hash = `#/notebook?nb=${encodeURIComponent(notebookId)}&page=${encodeURIComponent(pageId)}`;
};
