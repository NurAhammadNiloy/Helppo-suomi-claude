/** Lesson reader (A5): visibility strip, toolbar slot, pages via PageHost, bookmarks, position, completion. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { InkPageSpec } from '@/contracts/ink';
import type { Bookmark } from '@/contracts/learning';
import { getCourse } from '@/content';
import { LessonPageContent } from './LessonPageContent';
import { PageHost } from './PageHost';
import { SelectionAsk } from './SelectionAsk';
import { VisibilityProvider, useVisibilityStore } from './visibility';
import { bookmarksRepo, completedLessonsRepo, positionRepo } from '@/storage/repos';
import { newId, kvGet, kvSet } from '@/storage/db';
import { useToolSettings } from '@/ink/store/toolSettings';
import { completeLesson } from '@/learning/record';
import { href } from '@/ui/router';
import { IconBookmark } from '@/ui/icons';

export type ReaderViewProps = {
  lessonId: string;
  pageId?: string;
  /** Lead: InkToolbar goes here (e.g. <ReaderToolbarSlot documentId=…/>). */
  toolbar?: ReactNode;
  /** Lead: wire to A4 createNoteFromLesson. The "New note" button is shown only when provided. */
  onNewNote?: (lessonId: string, pageId: string) => void | Promise<void>;
  /** Lead: replace with a custom host (InkDocumentView) — defaults to PageHost. */
  Host?: (p: { documentId: string; pages: InkPageSpec[]; onVisiblePageChange?: (id: string) => void }) => ReactNode;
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

export function ReaderView({ lessonId, pageId, toolbar, onNewNote, Host = PageHost, onBookmarksChange }: ReaderViewProps) {
  const lesson = getCourse().lessons.get(lessonId);
  const vis = useVisibilityStore(lessonId);
  const pages = useMemo(() => lessonPageSpecs(lessonId), [lessonId]);
  const [current, setCurrent] = useState<string>(pageId ?? lesson?.pages[0]?.id ?? '');
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [completedAt, setCompletedAt] = useState<number | undefined>();
  const [msg, setMsg] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const [{ mode: toolMode }] = useToolSettings();
  const [tipSeen, setTipSeen] = useState(true);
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

  useEffect(() => {
    if (!pageId) {
      window.scrollTo?.({ top: 0 });
      return;
    }
    const t = setTimeout(() => document.getElementById(`page-lesson:${pageId}`)?.scrollIntoView?.({ block: 'start' }), 50);
    return () => clearTimeout(t);
  }, [lessonId, pageId]);

  useEffect(() => {
    void positionRepo.set({ lastLessonId: lessonId, lastPageId: pageId ?? lesson?.pages[0]?.id }).catch(() => undefined);
  }, [lessonId, pageId, lesson]);

  const onVisible = useCallback((inkPageId: string) => {
    const pid = inkPageId.replace(/^lesson:/, '');
    setCurrent(pid);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void positionRepo.set({ lastLessonId: lessonId, lastPageId: pid }).catch(() => undefined), 600);
  }, [lessonId]);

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

  return (
    <VisibilityProvider api={vis}>
      <div className="reader-strip" role="toolbar" aria-label="Reading tools">
        {toolbar && <><div className="group" data-slot="ink-toolbar">{toolbar}</div><span className="sep" /></>}
        {writing && <span className="mode-chip" role="status">Writing mode — Pencil writes on the page</span>}
        <div className="group" role="group" aria-label="Hide and reveal">
          <button type="button" className="btn btn-small" aria-pressed={m === 'hide-fi'} onClick={() => vis.setMode(m === 'hide-fi' ? 'both' : 'hide-fi')}>Hide Finnish</button>
          <button type="button" className="btn btn-small" aria-pressed={m === 'hide-en'} onClick={() => vis.setMode(m === 'hide-en' ? 'both' : 'hide-en')}>Hide English</button>
          <button type="button" className="btn btn-small" aria-pressed={m === 'both' && !vis.state.revealAll} onClick={() => vis.setMode('both')}>Show both</button>
          <button type="button" className="btn btn-small" onClick={vis.revealAllNow}>Reveal all</button>
          <button type="button" className="btn btn-small" onClick={vis.reset}>Reset</button>
        </div>
        <span className="sep" />
        <div className="group">
          <button type="button" className="btn btn-small" aria-pressed={!!bm} onClick={() => void toggleBookmark()} aria-label={bm ? 'Remove bookmark from this page' : 'Bookmark this page'}>
            <IconBookmark filled={!!bm} /> {bm ? 'Bookmarked' : 'Bookmark'}
          </button>
          {onNewNote && <button type="button" className="btn btn-small" onClick={() => void onNewNote(lessonId, current)}>New note</button>}
          <a className="btn btn-small" href={href({ name: 'print', lessonId })}>Print / export pages</a>
        </div>
      </div>
      {msg && <div className="notice" role="status" style={{ marginBottom: 10 }}>{msg} <button type="button" className="link-btn" onClick={() => setMsg(null)}>Dismiss</button></div>}
      {writing && !tipSeen && <div className="notice" role="status" style={{ marginBottom: 10 }}>Tip: in Writing mode your Apple Pencil writes on the page. Switch back to Reading mode to tap words or use Ask. <button type="button" className="link-btn" onClick={dismissTip}>Got it</button></div>}
      <div className={writing ? 'write-mode-wrap' : undefined} data-write-mode={writing ? 'true' : 'false'}>
        <Host documentId={lesson.id} pages={pages} onVisiblePageChange={onVisible} />
      </div>
      <SelectionAsk lesson={lesson} />
      <section className="card" style={{ maxWidth: 768, margin: '24px auto 0' }} aria-label="End of lesson">
        <h2 style={{ marginTop: 0, fontSize: 20 }}>End of lesson</h2>
        <ul>{lesson.objectives.map((o) => <li key={o.id}>{o.canDo}</li>)}</ul>
        {lesson.practiseNext.length > 0 && <p><strong>Practise next:</strong> {lesson.practiseNext.join(' ')}</p>}
        <div className="row">
          {completedAt ? <span className="ok-text">Done on {new Date(completedAt).toLocaleDateString()}</span>
            : <button type="button" className="btn btn-primary" onClick={() => void complete()}>Mark lesson done and add to review</button>}
          {(() => {
            const ol = getCourse().orderedLessons;
            const i = ol.findIndex((l) => l.id === lessonId);
            const next = ol[i + 1];
            return next ? <a className="btn" href={href({ name: 'book', lessonId: next.id })}>Next lesson: {next.titleFi}</a> : null;
          })()}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Content status: {lesson.reviewStatus === 'human-reviewed' ? 'reviewed by a human teacher' : lesson.reviewStatus === 'ai-reviewed' ? 'checked by AI review, not yet by a human' : 'draft — not yet reviewed'}.</p>
      </section>
    </VisibilityProvider>
  );
}
