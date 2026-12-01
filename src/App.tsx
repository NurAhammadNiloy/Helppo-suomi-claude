/**
 * App shell (A5). Five destinations (Today, Book, Notebook, Review, Tests) + Settings in the top bar.
 * Landscape (≥ 900 px): persistent sidebar with chapters/lessons. Portrait: collapsible drawer.
 * INTEGRATION (lead): see src/ui/slots.tsx for NotebookSlot / ReaderToolbarSlot / newNoteFromLesson and
 * src/reader/PageHost.tsx (swap for InkDocumentView).
 */
import { useEffect, useState } from 'react';
import { href, onBeforeRouteChange, useRoute, type Route } from './ui/router';
import { useExamActive, useWideLandscape } from './ui/hooks';
import { BookNav } from './ui/BookNav';
import { Today } from './ui/Today';
import { SettingsPage } from './ui/SettingsPage';
import { NotebookSlot, ReaderToolbarSlot, newNoteFromLesson } from './ui/slots';
import { OfflineBadge, UpdateBanner } from './ui/pwa';
import { IconClose, IconMenu, IconSettings } from './ui/icons';
import { cancelSpeech, initSpeech } from './ui/audio/speech';
import { ReaderView } from './reader/ReaderView';
import { BookIndex } from './reader/BookIndex';
import { PrintView } from './reader/PrintView';
import { PrintInkLayer } from './reader/PrintInkLayer';
import { ReviewPage } from './learning/review/ReviewPage';
import { TestsPage } from './learning/exam/TestsPage';
import { abandonExam } from './learning/exam/ExamView';
import { TutorProviderUI } from './tutor/TutorContext';
import { completedLessonsRepo } from './storage/repos';
import { getCourse } from './content';

const DESTS: { name: Route['name']; label: string; to: Route }[] = [
  { name: 'today', label: 'Today', to: { name: 'today' } },
  { name: 'book', label: 'Book', to: { name: 'book' } },
  { name: 'notebook', label: 'Notebook', to: { name: 'notebook' } },
  { name: 'review', label: 'Review', to: { name: 'review', tab: 'due' } },
  { name: 'tests', label: 'Tests', to: { name: 'tests' } },
];

function ExamInProgressBanner({ route }: { route: Route }) {
  const exam = useExamActive();
  if (!exam || route.name === 'tests') return null;
  const unit = getCourse().course.units.find((u) => u.test?.id === exam.testId);
  return (
    <div className="exam-banner row" role="status">
      <span>A test is in progress: the teacher, hints and reveal are off until you submit it.</span>
      {unit && <a className="btn btn-small" href={href({ name: 'tests', unitId: unit.id })}>Continue test</a>}
      <button type="button" className="btn btn-small" onClick={() => abandonExam(exam.testId)}>Leave test (discard answers)</button>
    </div>
  );
}

function Main({ route, bumpBookmarks }: { route: Route; bumpBookmarks: () => void }) {
  const [completed, setCompleted] = useState<Record<string, number>>({});
  useEffect(() => {
    if (route.name === 'book' && !route.lessonId) void completedLessonsRepo.all().then(setCompleted).catch(() => undefined);
  }, [route]);
  switch (route.name) {
    case 'today': return <Today />;
    case 'book':
      return route.lessonId
        ? <ReaderView key={route.lessonId} lessonId={route.lessonId} pageId={route.pageId}
            toolbar={<ReaderToolbarSlot documentId={route.lessonId} />} onNewNote={newNoteFromLesson} onBookmarksChange={bumpBookmarks} />
        : <BookIndex completed={completed} />;
    case 'print': return <PrintView lessonId={route.lessonId} renderExtraLayer={(page, inkPageId) => <PrintInkLayer inkPageId={inkPageId} width={page.width} height={page.height} />} />;
    case 'notebook': return <div className="main-narrow"><NotebookSlot /></div>;
    case 'review': return <ReviewPage tab={route.tab} />;
    case 'tests': return <TestsPage key={route.unitId ?? 'all'} unitId={route.unitId} />;
    case 'settings': return <SettingsPage />;
  }
}

export function App() {
  const route = useRoute();
  const wide = useWideLandscape();
  const [drawer, setDrawer] = useState(false);
  const [bmKey, setBmKey] = useState(0);

  useEffect(() => {
    initSpeech();
    return onBeforeRouteChange(() => cancelSpeech());
  }, []);
  useEffect(() => {
    setDrawer(false);
  }, [route]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const printing = route.name === 'print';
  // The open book uses the whole width (two-page spread in landscape); chapters stay in the drawer.
  const reading = route.name === 'book' && !!route.lessonId;
  const showSidebar = wide && !printing && !reading;
  return (
    <TutorProviderUI>
      <div className={`shell${reading ? ' shell--reading' : ''}`}>
        <header className="topbar no-print">
          {!showSidebar && !printing && (
            <button type="button" className="btn btn-quiet icon-btn" aria-label="Open chapters and lessons" aria-expanded={drawer} onClick={() => setDrawer(true)}><IconMenu /></button>
          )}
          <span className="brand">Helppo Suomi</span>
          <nav aria-label="Main">
            {DESTS.map((d) => (
              <a key={d.name} href={href(d.to)} aria-current={route.name === d.name || (d.name === 'book' && route.name === 'print') ? 'page' : undefined}>{d.label}</a>
            ))}
          </nav>
          {reading && <div id="topbar-reader-slot" className="topbar-reader" />}
          <OfflineBadge />
          <a className="btn btn-quiet icon-btn" href={href({ name: 'settings' })} aria-label="Settings" aria-current={route.name === 'settings' ? 'page' : undefined}><IconSettings /></a>
        </header>
        <div className="shell-body">
          {showSidebar && <aside className="sidebar no-print"><BookNav route={route} refreshKey={bmKey} /></aside>}
          <main className={`main${reading ? ' main--book' : ''}`} id="main">
            <ExamInProgressBanner route={route} />
            <Main route={route} bumpBookmarks={() => setBmKey((k) => k + 1)} />
          </main>
        </div>
        {drawer && !showSidebar && (
          <>
            <div className="drawer-backdrop" onClick={() => setDrawer(false)} aria-hidden="true" />
            <div className="drawer" role="dialog" aria-modal="true" aria-label="Chapters and lessons">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>Chapters</strong>
                <button type="button" className="btn btn-quiet icon-btn" aria-label="Close chapters" onClick={() => setDrawer(false)} autoFocus><IconClose /></button>
              </div>
              <BookNav route={route} refreshKey={bmKey} onNavigate={() => setDrawer(false)} />
            </div>
          </>
        )}
        <UpdateBanner />
      </div>
    </TutorProviderUI>
  );
}

export default App;
