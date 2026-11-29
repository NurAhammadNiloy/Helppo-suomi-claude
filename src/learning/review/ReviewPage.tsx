/** Review destination (A5): due cards session, mistake notebook, honest progress counts. */
import { useEffect, useMemo, useState } from 'react';
import type { Exercise } from '@/contracts/content';
import type { Attempt, Mistake, Rating, ReviewCard } from '@/contracts/learning';
import { getCourse } from '@/content';
import { attemptsRepo, cardsRepo, explanationsRepo, mistakesRepo } from '@/storage/repos';
import type { SavedExplanation } from '@/contracts/learning';
import { allowedRatings, dueCards, rateCard, seededShuffle, systemClock, type Clock } from '../scheduler';
import { markMistakeRetried } from '../record';
import { ExerciseView } from '../exercises/ExerciseView';
import type { PracticeOutcome } from '../exercises/common';
import { SpeakButtons } from '@/ui/audio/SpeakButtons';
import { href } from '@/ui/router';

const RATING_LABEL: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
const RATING_HELP: Record<Rating, string> = {
  again: 'I did not know it — show it again in 10 minutes',
  hard: 'I knew it with effort — same interval',
  good: 'I knew it — next step',
  easy: 'Very easy — skip a step',
};

function RatingRow({ allowed, onRate }: { allowed: Rating[]; onRate: (r: Rating) => void }) {
  return (
    <div className="rating-row" role="group" aria-label="How well did you know it?">
      {(['again', 'hard', 'good', 'easy'] as Rating[]).map((r) => (
        <button key={r} type="button" className={`btn${r === 'good' ? ' btn-primary' : ''}`} disabled={!allowed.includes(r)} title={RATING_HELP[r]} onClick={() => onRate(r)}>
          {RATING_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

function VocabRecall({ card, onRate }: { card: ReviewCard; onRate: (r: Rating, hinted: boolean) => void }) {
  const v = getCourse().vocab.get(card.itemId);
  const [shown, setShown] = useState(false);
  const [hint, setHint] = useState(false);
  if (!v) return <div className="card">This word is no longer in the course. <button type="button" className="btn" onClick={() => onRate('good', false)}>Skip</button></div>;
  const fiFirst = card.direction === 'fi-en';
  const prompt = fiFirst ? v.fi : v.en;
  const answer = fiFirst ? v.en : v.fi;
  const hintText = fiFirst ? (v.example ? `Example: ${v.example.fi}` : `Part of speech: ${v.pos}`) : `Starts with “${v.fi.slice(0, 1)}”, ${v.fi.length} letters${v.syllables ? ` · ${v.syllables.split('-').length} syllables` : ''}`;
  return (
    <div className="card recall-card" data-card-id={card.id}>
      <div className="muted">{fiFirst ? 'Finnish → English' : 'English → Finnish'} · say or write the answer, then check</div>
      <div className="prompt" lang={fiFirst ? 'fi' : 'en'}>{prompt}</div>
      {fiFirst && <SpeakButtons text={v.fi} label="the word" repeat />}
      <div className="answer-slot" aria-live="polite">
        {shown ? <span lang={fiFirst ? 'en' : 'fi'}>{answer}{!fiFirst && <> <SpeakButtons text={v.fi} label="the answer" /></>}</span> : hint ? <span className="muted" style={{ fontSize: 16 }}>{hintText}</span> : null}
      </div>
      {!shown ? (
        <div className="rating-row">
          {!hint && <button type="button" className="btn" onClick={() => setHint(true)}>Hint</button>}
          <button type="button" className="btn btn-primary" onClick={() => setShown(true)}>Show answer</button>
        </div>
      ) : (
        <>
          {hint && <p className="muted" style={{ fontSize: 14 }}>You used a hint, so the best rating is “Hard”.</p>}
          <RatingRow allowed={allowedRatings('self', hint)} onRate={(r) => onRate(r, hint)} />
        </>
      )}
    </div>
  );
}

function ExerciseRecall({ card, onRate }: { card: ReviewCard; onRate: (r: Rating, hinted: boolean) => void }) {
  const ex = getCourse().exercises.get(card.itemId);
  const [out, setOut] = useState<PracticeOutcome | null>(null);
  if (!ex) return <div className="card">This exercise is no longer in the course. <button type="button" className="btn" onClick={() => onRate('good', false)}>Skip</button></div>;
  const allowed = out ? allowedRatings(out.result === 'self' ? (out.selfResult === 'self-correct' ? 'self' : 'incorrect') : out.result, out.hinted) : [];
  return (
    <div data-card-id={card.id} className="stack">
      <ExerciseView exercise={ex} mode="review" fixedPanel={false} onOutcome={setOut} />
      {out && (
        <div className="card">
          {out.result === 'incorrect' && <p className="muted">Not right this time, so it comes back soon.</p>}
          {out.overridden && <p className="muted">You marked it right yourself, so the best rating is “Hard”.</p>}
          <RatingRow allowed={allowed} onRate={(r) => onRate(r, out.hinted)} />
        </div>
      )}
    </div>
  );
}

export function DueSession({ clock = systemClock }: { clock?: Clock }) {
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [doneCount, setDoneCount] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [seed] = useState(() => String(clock()));

  useEffect(() => {
    void cardsRepo.all().then((all) => setQueue(dueCards(all, clock()))).catch((e) => setErr(String(e)));
  }, [clock]);
  const ordered = useMemo(() => (queue && shuffle ? seededShuffle(queue, seed) : queue), [queue, shuffle, seed]);

  if (err) return <p className="error-text">Could not load reviews: {err}</p>;
  if (!ordered) return <p className="muted">Loading…</p>;
  if (ordered.length === 0) {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Nothing is due today</h2>
        <p>{doneCount > 0 ? `You reviewed ${doneCount} cards. ` : ''}Cards appear here after you finish a lesson (“Mark lesson done”) or practise its exercises.</p>
        <p><a href={href({ name: 'book' })}>Go to the book</a></p>
      </div>
    );
  }
  const card = ordered[0];
  const rate = async (r: Rating, hinted: boolean) => {
    const next = rateCard(card, r, clock(), { hinted });
    try {
      await cardsRepo.put(next);
      setDoneCount((n) => n + 1);
      setQueue((q) => {
        const rest = (q ?? []).filter((c) => c.id !== card.id);
        return r === 'again' ? [...rest, next] : rest; // same-session retry
      });
    } catch (e) {
      setErr(`Rating not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span>{ordered.length} due now{doneCount ? ` · ${doneCount} done this session` : ''}</span>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={shuffle} onChange={() => setShuffle(!shuffle)} /> Shuffle</label>
      </div>
      {card.itemType === 'vocab'
        ? <VocabRecall key={`${card.id}-${card.reps}`} card={card} onRate={(r, h) => void rate(r, h)} />
        : <ExerciseRecall key={`${card.id}-${card.reps}`} card={card} onRate={(r, h) => void rate(r, h)} />}
    </div>
  );
}

function sameSkillAlternative(m: Mistake): Exercise | undefined {
  return [...getCourse().exercises.values()].find((e) => e.id !== m.exerciseId && e.skillIds.includes(m.category));
}

export function MistakeList() {
  const [list, setList] = useState<Mistake[] | null>(null);
  const [open, setOpen] = useState<{ id: string; exId: string } | null>(null);
  const [showFixed, setShowFixed] = useState(false);
  useEffect(() => {
    void mistakesRepo.all().then(setList).catch(() => setList([]));
  }, []);
  if (!list) return <p className="muted">Loading…</p>;
  const shown = list.filter((m) => showFixed || !m.retriedCorrectAt);
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Mistakes are saved when you check a wrong answer, or mark your own work “partly” or “not yet”. Looking at an answer without trying is never counted.</p>
      <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={showFixed} onChange={() => setShowFixed(!showFixed)} /> Also show mistakes I fixed</label>
      {shown.length === 0 && <div className="card">No open mistakes. Well done — or nothing practised yet.</div>}
      <ul className="list-plain">
        {shown.map((m) => {
          const alt = sameSkillAlternative(m);
          const ex = getCourse().exercises.get(m.exerciseId);
          return (
            <li key={m.id} className="card" data-mistake-id={m.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{m.prompt}</strong>
                <span className="row" style={{ gap: 4 }}>
                  <span className="badge">{m.grading === 'objective' ? 'Checked automatically' : 'Your self-check'}</span>
                  <span className="badge">{m.category}</span>
                  {m.retriedCorrectAt && <span className="badge badge-ok">Fixed</span>}
                </span>
              </div>
              <div>Your answer: <span lang="fi">{m.learnerAnswer || '(empty)'}</span></div>
              <div>Model answer: <span lang="fi"><strong>{m.modelAnswer}</strong></span></div>
              <div className="muted">{m.explanation}</div>
              <div className="muted" style={{ fontSize: 13 }}>{new Date(m.at).toLocaleString()}</div>
              <div className="row" style={{ marginTop: 6 }}>
                {ex && <button type="button" className="btn btn-small" onClick={() => setOpen({ id: m.id, exId: m.exerciseId })}>Retry</button>}
                {alt && <button type="button" className="btn btn-small" onClick={() => setOpen({ id: m.id, exId: alt.id })}>Try a different exercise (same skill)</button>}
                {!alt && <span className="muted" style={{ fontSize: 13 }}>No other exercise for this skill yet.</span>}
              </div>
              {open?.id === m.id && (() => {
                const e = getCourse().exercises.get(open.exId);
                if (!e) return null;
                return (
                  <div style={{ marginTop: 8 }}>
                    <ExerciseView
                      key={open.exId} exercise={e} mode="review" fixedPanel={false}
                      onOutcome={(o) => {
                        if (o.result === 'correct' && !o.overridden) {
                          void markMistakeRetried(m).then((u) => setList((l) => (l ?? []).map((x) => (x.id === u.id ? u : x))));
                        }
                      }}
                    />
                  </div>
                );
              })()}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type ProgressCounts = {
  attempted: number; correctAutomatic: number; incorrectAutomatic: number; overridden: number;
  selfCorrect: number; selfPartial: number; selfIncorrect: number; revealed: number;
  cards: number; dueToday: number; openMistakes: number;
};

export function computeProgress(attempts: Attempt[], cards: ReviewCard[], mistakes: Mistake[], now: number, tz?: number): ProgressCounts {
  const c = (f: (a: Attempt) => boolean) => attempts.filter(f).length;
  return {
    attempted: c((a) => a.result !== 'revealed'),
    correctAutomatic: c((a) => a.grading === 'objective' && a.result === 'correct' && !a.overridden),
    incorrectAutomatic: c((a) => a.grading === 'objective' && a.result === 'incorrect'),
    overridden: c((a) => !!a.overridden),
    selfCorrect: c((a) => a.result === 'self-correct'),
    selfPartial: c((a) => a.result === 'self-partial'),
    selfIncorrect: c((a) => a.result === 'self-incorrect'),
    revealed: c((a) => a.result === 'revealed'),
    cards: cards.length,
    dueToday: dueCards(cards, now, tz).length,
    openMistakes: mistakes.filter((m) => !m.retriedCorrectAt).length,
  };
}

export function ProgressView() {
  const [p, setP] = useState<ProgressCounts | null>(null);
  useEffect(() => {
    void Promise.all([attemptsRepo.all(), cardsRepo.all(), mistakesRepo.all()])
      .then(([a, c, m]) => setP(computeProgress(a, c, m, Date.now()))).catch(() => undefined);
  }, []);
  if (!p) return <p className="muted">Loading…</p>;
  const stat = (n: number, label: string) => <div className="stat"><div className="n">{n}</div><div className="muted">{label}</div></div>;
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Real counts from this iPad. No “mastery” percentages: recognising a word once does not mean you know it.</p>
      <h2 style={{ fontSize: 17, margin: '6px 0 0' }}>Answers checked by the app</h2>
      <div className="stat-grid">{stat(p.attempted, 'answers given')}{stat(p.correctAutomatic, 'correct (automatic)')}{stat(p.incorrectAutomatic, 'not right yet (automatic)')}{stat(p.overridden, 'marked right by you')}</div>
      <h2 style={{ fontSize: 17, margin: '6px 0 0' }}>Your self-checks (handwriting, speaking)</h2>
      <div className="stat-grid">{stat(p.selfCorrect, 'right')}{stat(p.selfPartial, 'partly')}{stat(p.selfIncorrect, 'not yet')}</div>
      <h2 style={{ fontSize: 17, margin: '6px 0 0' }}>Review</h2>
      <div className="stat-grid">{stat(p.dueToday, 'cards due today')}{stat(p.cards, 'cards in total')}{stat(p.openMistakes, 'open mistakes')}{stat(p.revealed, 'answers looked at without trying')}</div>
    </div>
  );
}

/** Saved teacher explanations (HELP-09): find, open at the original block, delete. Local only. */
function SavedExplanations() {
  const [list, setList] = useState<SavedExplanation[] | null>(null);
  const load = () => void explanationsRepo.all().then(setList).catch(() => setList([]));
  useEffect(load, []);
  if (!list) return <div className="card">Loading…</div>;
  if (list.length === 0) return <div className="card">No saved explanations yet. In a lesson, tap <b>Ask my teacher</b> and then <b>Save</b>.</div>;
  const lessons = getCourse().lessons;
  return (
    <ul className="plain-list" aria-label="Saved explanations">
      {list.map((e) => {
        const lesson = lessons.get(e.lessonId);
        const loc = getCourse().blocks.get(e.blockId);
        const open = `#/book/${e.lessonId}${loc ? `/${loc.pageId}` : ''}`;
        return (
          <li key={e.id} className="card">
            <p style={{ marginTop: 0 }}><b>“{e.excerpt}”</b> <span className="muted">· {lesson ? `${lesson.titleFi} — ${lesson.titleEn}` : e.lessonId}</span></p>
            {e.question && <p className="muted">Your question: {e.question}</p>}
            <p style={{ whiteSpace: 'pre-wrap' }}>{e.text}</p>
            <p className="muted" style={{ fontSize: 14 }}>
              {e.source === 'ai' ? 'AI-generated (not reviewed)' : `Course help (${e.reviewStatus})`} · saved {new Date(e.createdAt).toLocaleDateString()}
              {lesson && e.contentRevision !== lesson.revision ? ' · the lesson has changed since you saved this' : ''}
            </p>
            <div className="row" style={{ gap: 8 }}>
              <a className="btn" href={open}>Open in lesson</a>
              <button type="button" className="btn" onClick={() => { if (window.confirm('Delete this saved explanation?')) void explanationsRepo.remove(e.id).then(load); }}>Delete</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ReviewPage({ tab }: { tab: 'due' | 'mistakes' | 'progress' | 'saved' }) {
  return (
    <div className="main-narrow">
      <h1 style={{ marginTop: 0 }}>Review</h1>
      <nav className="tabs" aria-label="Review sections">
        <a className="btn" aria-current={tab === 'due' ? 'page' : undefined} href={href({ name: 'review', tab: 'due' })}>Due today</a>
        <a className="btn" aria-current={tab === 'mistakes' ? 'page' : undefined} href={href({ name: 'review', tab: 'mistakes' })}>Mistakes</a>
        <a className="btn" aria-current={tab === 'progress' ? 'page' : undefined} href={href({ name: 'review', tab: 'progress' })}>Progress</a>
        <a className="btn" aria-current={tab === 'saved' ? 'page' : undefined} href={href({ name: 'review', tab: 'saved' })}>Saved explanations</a>
      </nav>
      {tab === 'due' && <DueSession />}
      {tab === 'mistakes' && <MistakeList />}
      {tab === 'progress' && <ProgressView />}
      {tab === 'saved' && <SavedExplanations />}
    </div>
  );
}
