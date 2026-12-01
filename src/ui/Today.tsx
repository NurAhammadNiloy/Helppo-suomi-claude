/** Today (A5): continue last lesson, due reviews, recent mistakes. Real data only — no fake percentages. */
import { useEffect, useState } from 'react';
import type { Mistake, Position } from '@/contracts/learning';
import { getCourse } from '@/content';
import { cardsRepo, mistakesRepo, positionRepo } from '@/storage/repos';
import { dueCards } from '@/learning/scheduler';
import { href } from './router';
import { RecentNotesSlot } from './slots';
import { useSpeechStatus } from './audio/SpeakButtons';
import { RATE_SLOW, speakFi } from './audio/speech';

function FinnishVoiceCard() {
  const st = useSpeechStatus();
  return (
    <section className="card" aria-label="Finnish voice">
      <h2 style={{ marginTop: 0, fontSize: 19 }}>Finnish voice</h2>
      {st.voice ? (
        <div className="row">
          <span className="ok-text">Finnish voice ready</span>
          <button type="button" className="btn" onClick={() => speakFi('Hei! Minä olen opiskelija.', RATE_SLOW)}>Test voice</button>
        </div>
      ) : st.loading ? <p className="muted" style={{ margin: 0 }}>Looking for a Finnish voice…</p> : (
        <>
          <p style={{ margin: '0 0 4px' }}>No Finnish voice found on this device. Listening tasks need it. To add one:</p>
          <ol className="voice-steps"><li>iPad Settings → Accessibility → Spoken Content → Voices → Finnish (Satu)</li><li>Download the voice, then reopen this app.</li></ol>
        </>
      )}
    </section>
  );
}

export function Today() {
  const idx = getCourse();
  const [pos, setPos] = useState<Position | undefined>();
  const [due, setDue] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState<Mistake[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([positionRepo.get(), cardsRepo.all(), mistakesRepo.all()])
      .then(([p, c, m]) => {
        setPos(p);
        setDue(dueCards(c, Date.now()).length);
        setMistakes(m.filter((x) => !x.retriedCorrectAt).slice(0, 3));
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const last = pos?.lastLessonId ? idx.lessons.get(pos.lastLessonId) : undefined;
  const first = idx.orderedLessons[0];
  const lesson = last ?? first;
  const pageNo = last && pos?.lastPageId ? last.pages.findIndex((p) => p.id === pos.lastPageId) + 1 : 0;

  return (
    <div className="main-narrow stack">
      <h1 style={{ margin: 0 }}>Today</h1>
      {err && <p className="error-text">Could not read your saved data: {err}</p>}
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: 19 }}>{last ? 'Continue' : 'Start here'}</h2>
        {lesson ? (
          <>
            <p style={{ margin: '0 0 8px' }}><span lang="fi" style={{ fontSize: 20, fontWeight: 600 }}>{lesson.titleFi}</span> <span className="muted">— {lesson.titleEn}{pageNo > 0 ? ` · page ${pageNo} of ${lesson.pages.length}` : ''}</span></p>
            <a className="btn btn-primary" href={href({ name: 'book', lessonId: lesson.id, pageId: last ? pos?.lastPageId : undefined })}>{last ? 'Continue lesson' : 'Open the first lesson'}</a>
          </>
        ) : <p>No lessons are available yet.</p>}
      </section>
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Review</h2>
        {due === null ? <p className="muted">Loading…</p> : due === 0
          ? <p style={{ margin: 0 }}>Nothing is due today. Finish a lesson to add words to your review.</p>
          : <><p style={{ margin: '0 0 8px' }}><strong>{due}</strong> {due === 1 ? 'card is' : 'cards are'} due today.</p><a className="btn btn-primary" href={href({ name: 'review', tab: 'due' })}>Start review</a></>}
      </section>
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Recent mistakes</h2>
        {mistakes.length === 0 ? <p style={{ margin: 0 }} className="muted">No open mistakes.</p> : (
          <ul className="list-plain" style={{ gap: 6 }}>
            {mistakes.map((m) => <li key={m.id}><strong>{m.prompt}</strong><br /><span className="muted">You wrote “{m.learnerAnswer || '—'}” · answer: </span><span lang="fi">{m.modelAnswer}</span></li>)}
          </ul>
        )}
        {mistakes.length > 0 && <p style={{ marginBottom: 0 }}><a href={href({ name: 'review', tab: 'mistakes' })}>All mistakes</a></p>}
      </section>
      <FinnishVoiceCard />
      <RecentNotesSlot />
    </div>
  );
}
