/**
 * Lesson reader (A5): the textbook as a book. One page (portrait) or a two-page spread (landscape), turned by
 * swipe, edge arrows or ←/→. Quiet chrome: a Write toggle and a page menu sit in the top bar (portal), the page
 * indicator opens a strip of all pages plus the end-of-lesson actions.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { InkPageSpec } from '@/contracts/ink';
import type { Bookmark } from '@/contracts/learning';
import type { Lesson } from '@/contracts/content';
import type { BookState } from '@/ink';
import { getCourse, plainText } from '@/content';
import { LessonPageContent } from './LessonPageContent';
import { PageHost, inkHandleFor } from './PageHost';
import { SelectionAsk } from './SelectionAsk';
import { VisibilityProvider, useVisibilityStore } from './visibility';
import { bookmarksRepo, completedLessonsRepo, positionRepo } from '@/storage/repos';
import { newId, kvGet, kvSet } from '@/storage/db';
import { useToolSettings } from '@/ink/store/toolSettings';
import { completeLesson } from '@/learning/record';
import { href, parseHash } from '@/ui/router';
import { IconBookmark, IconClose } from '@/ui/icons';

export type ReaderViewProps = {
  lessonId: string;
  pageId?: string;
  /** Lead: InkToolbar goes here (e.g. <ReaderToolbarSlot documentId=…/>). */
  toolbar?: ReactNode;
  /** Lead: wire to A4 createNoteFromLesson. The "New note" button is shown only when provided. */
  onNewNote?: (lessonId: string, pageId: string) => void | Promise<void>;
  /** Lead: replace with a custom host — defaults to PageHost (InkDocumentView in book layout). */
  Host?: (p: {
    documentId: string;
    pages: InkPageSpec[];
    onVisiblePageChange?: (id: string) => void;
    initialInkPageId?: string;
    layout?: 'scroll' | 'book';
    onBookStateChange?: (s: BookState) => void;
  }) => ReactNode;
  onBookmarksChange?: () => void;
};

export function lessonPageSpecs(lessonId: string): InkPageSpec[] {
  const lesson = getCourse().lessons.get(lessonId);
  if (!lesson) return [];
  return lesson.pages.map((page, i) => ({
    inkPageId: `lesson:${page.id}`,
    width: page.width,
    height: page.height,
    templateVersion: 1,
    contentRevision: page.revision,
    paper: 'none',
    label: `${lesson.titleFi}, page ${i + 1} of ${lesson.pages.length}`,
    renderContent: () => <LessonPageContent lesson={lesson} page={page} />,
  }));
}

/** First heading / title on a page, for the page strip. */
function pageCaption(lesson: Lesson, i: number): string {
  for (const b of lesson.pages[i]?.blocks ?? []) {
    if (b.type === 'heading') return plainText(b.text);
    if ('title' in b && typeof b.title === 'string' && b.title) return b.title;
    if (b.type === 'exercise' || b.type === 'writing') return 'Exercises';
  }
  return '';
}

const IconChevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);
const IconMore = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false">
    <circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" />
  </svg>
);

export function ReaderView({ lessonId, pageId, toolbar, onNewNote, Host = PageHost, onBookmarksChange }: ReaderViewProps) {
  const lesson = getCourse().lessons.get(lessonId);
  const vis = useVisibilityStore(lessonId);
  const pages = useMemo(() => lessonPageSpecs(lessonId), [lessonId]);
  const [current, setCurrent] = useState<string>(pageId ?? lesson?.pages[0]?.id ?? '');
  const [book, setBook] = useState<BookState>({ pageIndex: 0, spreadStart: 0, perSpread: 1, pageCount: pages.length });
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [completedAt, setCompletedAt] = useState<number | undefined>();
  const [msg, setMsg] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [strip, setStrip] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const [{ mode: toolMode }] = useToolSettings();
  const [tipSeen, setTipSeen] = useState(true);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const handle = inkHandleFor(lessonId);

  useEffect(() => setSlot(document.getElementById('topbar-reader-slot')), []);
  useEffect(() => {
    void kvGet<boolean>('writeModeTipDismissed').then((v) => setTipSeen(!!v)).catch(() => undefined);
  }, []);
  const dismissTip = () => {
    setTipSeen(true);
    void kvSet('writeModeTipDismissed', true).catch(() => undefined);
  };
  const writing = toolMode === 'ink';

  useEffect(() => {
    void bookmarksRepo.all().then(setBookmarks).catch(() => undefined);
    void completedLessonsRepo.all().then((c) => setCompletedAt(c[lessonId])).catch(() => undefined);
  }, [lessonId]);

  // Deep links (#/book/<lesson>/<page>) inside the open lesson turn to that page.
  useEffect(() => {
    const go = () => {
      const r = parseHash(window.location.hash);
      if (r.name === 'book' && r.lessonId === lessonId && r.pageId) handle.current?.scrollToPage(`lesson:${r.pageId}`);
    };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [lessonId, handle]);
  useEffect(() => {
    if (pageId) handle.current?.scrollToPage(`lesson:${pageId}`);
  }, [pageId, handle]);

  useEffect(() => {
    void positionRepo.set({ lastLessonId: lessonId, lastPageId: pageId ?? lesson?.pages[0]?.id }).catch(() => undefined);
  }, [lessonId, pageId, lesson]);

  const onVisible = useCallback((inkPageId: string) => {
    const pid = inkPageId.replace(/^lesson:/, '');
    setCurrent(pid);
    // Keep the address on the open page (refresh / share returns here) without a route change.
    const want = `#/book/${encodeURIComponent(lessonId)}/${encodeURIComponent(pid)}`;
    if (window.location.hash !== want && parseHash(window.location.hash).name === 'book') {
      try {
        window.history.replaceState(window.history.state, '', want);
      } catch {
        /* sandboxed */
      }
    }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void positionRepo.set({ lastLessonId: lessonId, lastPageId: pid }).catch(() => undefined), 600);
  }, [lessonId]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (menuRef.current?.contains(t) || t.closest?.('[data-page-menu-button]')) return;
      setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);
  useEffect(() => {
    if (!strip) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setStrip(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [strip]);

  if (!lesson) return <div className="card"><h1>Lesson not found</h1><p><a href={href({ name: 'book' })}>Back to the book</a></p></div>;

  const bm = bookmarks.find((b) => b.lessonId === lessonId && b.pageId === current);
  const toggleBookmark = async () => {
    try {
      if (bm) await bookmarksRepo.remove(bm.id);
      else {
        const idx = lesson.pages.findIndex((p) => p.id === current) + 1;
        await bookmarksRepo.add({ id: newId('bm'), lessonId, pageId: current, createdAt: Date.now(), label: `${lesson.titleFi} · page ${idx}` });
      }
      setBookmarks(await bookmarksRepo.all());
      onBookmarksChange?.();
    } catch (e) {
      setMsg(`Bookmark not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const complete = async () => {
    try {
      const n = await completeLesson(lesson);
      setCompletedAt(Date.now());
      setMsg(n > 0 ? `Lesson marked done. ${n} review cards were added — they will be due from tomorrow.` : 'Lesson marked done. Its review cards already existed.');
    } catch (e) {
      setMsg(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const m = vis.state.mode;
  const total = pages.length;
  const first = book.spreadStart + 1;
  const last = Math.min(total, book.spreadStart + book.perSpread);
  const atStart = book.spreadStart <= 0;
  const atEnd = last >= total;
  const indicator = last > first ? `${first}–${last} / ${total}` : `${first} / ${total}`;
  const ol = getCourse().orderedLessons;
  const next = ol[ol.findIndex((l) => l.id === lessonId) + 1];
  const goTo = (i: number) => {
    const p = pages[i];
    if (p) handle.current?.scrollToPage(p.inkPageId);
  };

  const controls = (
    <div className="reader-controls">
      {toolbar && <div data-slot="ink-toolbar">{toolbar}</div>}
      <button
        type="button" className="btn btn-quiet icon-btn page-menu-btn" data-page-menu-button
        aria-label="Page options" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu((v) => !v)}
      >
        <IconMore />
      </button>
    </div>
  );

  return (
    <VisibilityProvider api={vis}>
      {slot ? createPortal(controls, slot) : controls}
      <div className="reader-book" data-write-mode={writing ? 'true' : 'false'}>
        <Host
          documentId={lesson.id} pages={pages} onVisiblePageChange={onVisible} layout="book" onBookStateChange={setBook}
          initialInkPageId={pageId ? `lesson:${pageId}` : undefined}
        />
        <button type="button" className="book-turn book-turn--prev" aria-label="Previous page" disabled={atStart} onClick={() => handle.current?.prevPage()}>
          <IconChevron dir="left" />
        </button>
        <button
          type="button" className="book-turn book-turn--next" aria-label={atEnd ? 'End of lesson' : 'Next page'}
          onClick={() => (atEnd ? setStrip(true) : handle.current?.nextPage())}
        >
          <IconChevron dir="right" />
        </button>
        <button type="button" className="book-indicator" aria-label={`Page ${indicator.replace('/', 'of')}. Show all pages`} aria-expanded={strip} onClick={() => setStrip((v) => !v)}>
          {indicator}
        </button>

        <div className="reader-toasts" aria-live="polite">
          {msg && <div className="notice" role="status">{msg} <button type="button" className="link-btn" onClick={() => setMsg(null)}>Dismiss</button></div>}
          {writing && !tipSeen && <div className="notice" role="status">Your Apple Pencil writes on the page. Fingers still turn pages. Tap Write again to tap words or use Ask. <button type="button" className="link-btn" onClick={dismissTip}>Got it</button></div>}
        </div>

        {menu && (
          <div ref={menuRef} className="page-menu" role="group" aria-label="Page options">
            <div className="page-menu-label">Translations</div>
            <div className="page-menu-seg" role="group" aria-label="Hide and reveal">
              <button type="button" aria-pressed={m === 'both' && !vis.state.revealAll} onClick={() => vis.setMode('both')}>Show both</button>
              <button type="button" aria-pressed={m === 'hide-fi'} onClick={() => vis.setMode(m === 'hide-fi' ? 'both' : 'hide-fi')}>Hide Finnish</button>
              <button type="button" aria-pressed={m === 'hide-en'} onClick={() => vis.setMode(m === 'hide-en' ? 'both' : 'hide-en')}>Hide English</button>
            </div>
            <div className="page-menu-row">
              <button type="button" className="page-menu-item" onClick={vis.revealAllNow}>Reveal all</button>
              <button type="button" className="page-menu-item" onClick={vis.reset}>Reset</button>
            </div>
            <div className="page-menu-sep" />
            <button type="button" className="page-menu-item" aria-pressed={!!bm} onClick={() => void toggleBookmark()} aria-label={bm ? 'Remove bookmark from this page' : 'Bookmark this page'}>
              <IconBookmark filled={!!bm} /> {bm ? 'Bookmarked' : 'Bookmark'}
            </button>
            {onNewNote && <button type="button" className="page-menu-item" onClick={() => void onNewNote(lessonId, current)}>New note</button>}
            <button type="button" className="page-menu-item" onClick={() => { setMenu(false); setStrip(true); }}>All pages</button>
            <a className="page-menu-item" href={href({ name: 'print', lessonId })}>Print / export pages</a>
          </div>
        )}

        {strip && (
          <>
            <div className="sheet-backdrop" onClick={() => setStrip(false)} aria-hidden="true" />
            <div className="page-strip" role="dialog" aria-modal="true" aria-label="All pages">
              <div className="page-strip-head">
                <div>
                  <div className="page-strip-title">{lesson.titleFi}</div>
                  <div className="muted" style={{ fontSize: 14 }}>{lesson.titleEn} · {total} pages</div>
                </div>
                <button type="button" className="btn btn-quiet icon-btn" aria-label="Close page list" onClick={() => setStrip(false)} autoFocus><IconClose /></button>
              </div>
              <ol className="page-thumbs">
                {pages.map((p, i) => {
                  const on = i >= book.spreadStart && i < book.spreadStart + book.perSpread;
                  return (
                    <li key={p.inkPageId}>
                      <button type="button" className="page-thumb" aria-current={on ? 'page' : undefined} onClick={() => { goTo(i); setStrip(false); }}>
                        <span className="page-thumb-n">{i + 1}</span>
                        <span className="page-thumb-cap">{pageCaption(lesson, i)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <section className="page-strip-end" aria-label="End of lesson">
                <h2>End of lesson</h2>
                <ul>{lesson.objectives.map((o) => <li key={o.id}>{o.canDo}</li>)}</ul>
                {lesson.practiseNext.length > 0 && <p><strong>Practise next:</strong> {lesson.practiseNext.join(' ')}</p>}
                <div className="row">
                  {completedAt ? <span className="ok-text">Done on {new Date(completedAt).toLocaleDateString()}</span>
                    : <button type="button" className="btn btn-primary" onClick={() => void complete()}>Mark lesson done and add to review</button>}
                  {next && <a className="btn" href={href({ name: 'book', lessonId: next.id })}>Next lesson: {next.titleFi}</a>}
                </div>
                <p className="muted" style={{ fontSize: 13 }}>Content status: {lesson.reviewStatus === 'human-reviewed' ? 'reviewed by a human teacher' : lesson.reviewStatus === 'ai-reviewed' ? 'checked by AI review, not yet by a human' : 'draft — not yet reviewed'}.</p>
              </section>
            </div>
          </>
        )}
      </div>
      <SelectionAsk lesson={lesson} />
    </VisibilityProvider>
  );
}
