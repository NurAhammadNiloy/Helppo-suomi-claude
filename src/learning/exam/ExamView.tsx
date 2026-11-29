/**
 * Chapter test (A5). Phases: intro → active (exam mode, guard on) → submitted (corrections, score,
 * self-assessment, recommendations, retry). Answers survive navigation in memory while the test is active.
 */
import { useEffect, useState } from 'react';
import type { Exercise } from '@/contracts/content';
import type { AttemptResult, ExamResult } from '@/contracts/learning';
import { getCourse } from '@/content';
import { newId } from '@/storage/db';
import { examsRepo } from '@/storage/repos';
import { endExamGuard, examActive, startExamGuard } from '../examGuard';
import { modelAnswer, promptText, scoreExam } from '../exerciseText';
import { recordAttempt } from '../record';
import { ExamItem } from './ExamItem';
import { RichText } from '@/reader/markup';
import { href } from '@/ui/router';

type Session = { startedAt: number; answers: Record<string, string> };
const sessions = new Map<string, Session>();

/** Abandon an active test (answers discarded, guard released). */
export function abandonExam(testId: string) {
  sessions.delete(testId);
  if (examActive()?.testId === testId) endExamGuard();
}

export type ExamViewProps = {
  testId: string;
  unitId: string;
  title: string;
  exercises: Exercise[];
  now?: () => number;
};

export function ExamView({ testId, unitId, title, exercises, now = Date.now }: ExamViewProps) {
  const existing = sessions.get(testId);
  const [phase, setPhase] = useState<'intro' | 'active' | 'submitted'>(existing ? 'active' : 'intro');
  const [answers, setAnswers] = useState<Record<string, string>>(existing?.answers ?? {});
  const [result, setResult] = useState<ExamResult | null>(null);
  const [selfRes, setSelfRes] = useState<Record<string, AttemptResult>>({});
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (phase === 'active') startExamGuard(testId);
  }, [phase, testId]);

  const start = () => {
    sessions.set(testId, { startedAt: now(), answers: {} });
    setAnswers({});
    setResult(null);
    setSelfRes({});
    setPhase('active');
  };
  const setAnswer = (k: string, v: string) => {
    setAnswers((a) => {
      const next = { ...a, [k]: v };
      const s = sessions.get(testId);
      if (s) s.answers = next;
      return next;
    });
  };
  const submit = async () => {
    setConfirming(false);
    const s = sessions.get(testId);
    const sc = scoreExam(exercises, answers);
    const res: ExamResult = {
      id: newId('exam'), testId, unitId, startedAt: s?.startedAt ?? now(), submittedAt: now(),
      objectiveCorrect: sc.objectiveCorrect, objectiveTotal: sc.objectiveTotal, selfAssessed: [],
      answers: Object.fromEntries(Object.entries(answers).filter(([k]) => !k.endsWith('#tiles'))),
    };
    sessions.delete(testId);
    endExamGuard();
    setResult(res);
    setPhase('submitted');
    try {
      await examsRepo.add(res);
      for (const it of sc.items) {
        for (const p of it.parts) {
          if (p.correct === null) continue;
          await recordAttempt({
            exercise: it.ex, answer: p.answer, result: p.correct ? 'correct' : 'incorrect', hintsUsed: 0, mode: 'exam',
            part: p.part, promptText: promptText(it.ex, p.part ?? 0), modelAnswer: p.model, now: res.submittedAt,
          });
        }
      }
    } catch (e) {
      setErr(`Your result is shown but could not be saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const selfAssess = async (ex: Exercise, r: AttemptResult) => {
    if (!result) return;
    const next = { ...selfRes, [ex.id]: r };
    setSelfRes(next);
    const upd: ExamResult = { ...result, selfAssessed: Object.entries(next).map(([exerciseId, result]) => ({ exerciseId, result })) };
    setResult(upd);
    try {
      await examsRepo.add(upd);
      await recordAttempt({ exercise: ex, answer: answers[ex.id] ?? '', result: r, hintsUsed: 0, mode: 'exam', promptText: promptText(ex), modelAnswer: modelAnswer(ex) });
    } catch (e) {
      setErr(`Self-check not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (exercises.length === 0) return <div className="card"><h1 style={{ marginTop: 0 }}>{title}</h1><p>Test not available yet.</p></div>;

  if (phase === 'intro') {
    return (
      <div className="card stack">
        <h1 style={{ margin: 0 }}>{title}</h1>
        <p>{exercises.length} questions. During the test there are <strong>no hints, no answers, no translations and no teacher</strong>. You see your corrections after you submit. There is no timer.</p>
        <div><button type="button" className="btn btn-primary" onClick={start}>Start the test</button></div>
      </div>
    );
  }

  if (phase === 'active') {
    const answered = exercises.filter((ex) => Object.keys(answers).some((k) => (k === ex.id || k.startsWith(`${ex.id}#`)) && answers[k] !== '')).length;
    return (
      <div data-exam-mode="active">
        <div className="exam-banner" role="status">Test mode: hints, answers, translations and the teacher are off until you submit.</div>
        <h1 style={{ marginTop: 0 }}>{title}</h1>
        {exercises.map((ex, i) => <ExamItem key={ex.id} exercise={ex} index={i} answers={answers} setAnswer={setAnswer} />)}
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span>{answered} of {exercises.length} answered</span>
          {!confirming
            ? <span className="row">
              <button type="button" className="btn" onClick={() => { abandonExam(testId); setPhase('intro'); }}>Leave test (discard answers)</button>
              <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)}>Submit</button>
            </span>
            : <span className="row"><span>Submit now? You cannot change answers afterwards.</span>
              <button type="button" className="btn" onClick={() => setConfirming(false)}>Not yet</button>
              <button type="button" className="btn btn-primary" onClick={() => void submit()}>Yes, submit</button></span>}
        </div>
      </div>
    );
  }

  // submitted
  const sc = scoreExam(exercises, result?.answers ?? answers);
  const idx = getCourse();
  const recs = [...sc.wrongSkills.entries()].sort((a, b) => b[1] - a[1]).map(([skill, n]) => {
    const lessons = [...new Set(exercises.filter((e) => e.skillIds.includes(skill)).map((e) => e.lessonId))];
    return { skill, n, lessons };
  });
  return (
    <div data-exam-mode="submitted" className="stack">
      <h1 style={{ margin: 0 }}>{title} — results</h1>
      {err && <p className="error-text">{err}</p>}
      <div className="card">
        <div style={{ fontSize: 22, fontWeight: 650 }}>{sc.objectiveCorrect} / {sc.objectiveTotal} correct (checked automatically)</div>
        <p className="muted" style={{ margin: '4px 0 0' }}>Handwriting and speaking are not scored by the app: check them yourself below. This test practises the course; it is not a certificate.</p>
      </div>
      {recs.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: 18 }}>What to practise</h2>
          <ul>
            {recs.map((r) => (
              <li key={r.skill}><strong>{r.skill}</strong>: {r.n} wrong.{' '}
                {r.lessons.map((l) => <a key={l} href={href({ name: 'book', lessonId: l })} style={{ marginRight: 8 }}>Review {idx.lessons.get(l)?.titleFi ?? l}</a>)}
                <a href={href({ name: 'review', tab: 'mistakes' })}>Practise your mistakes</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sc.items.map(({ ex, parts }, i) => (
        <section key={ex.id} className="card" data-correction={ex.id}>
          <h2 style={{ fontSize: 17, margin: '0 0 6px' }}>{i + 1}. {ex.prompt}</h2>
          {parts.map((p) => (
            <div key={p.key} style={{ marginBottom: 6 }}>
              {parts.length > 1 && <div className="muted">{p.prompt}</div>}
              {p.correct !== null ? (
                <>
                  <div>Your answer: <span lang="fi">{p.answer || '(no answer)'}</span> — {p.correct ? <span className="ok-text">correct</span> : <span className="error-text">not right</span>}</div>
                  {!p.correct && <div>Correct answer: <strong lang="fi">{p.model}</strong>{p.feedback ? <span className="muted"> · {p.feedback}</span> : null}</div>}
                </>
              ) : (
                <>
                  {p.answer && <div>You wrote: <span lang="fi">{p.answer}</span></div>}
                  <div>Model answer: <strong lang="fi">{p.model}</strong></div>
                  {'rubric' in ex && <ul>{ex.rubric.map((r, ri) => <li key={ri}>{r}</li>)}</ul>}
                  {selfRes[ex.id] ? <div className="muted">You marked this: {selfRes[ex.id] === 'self-correct' ? 'right' : selfRes[ex.id] === 'self-partial' ? 'partly' : 'not yet'} (self-check)</div> : (
                    <div className="row">
                      <span className="muted">Check yourself:</span>
                      <button type="button" className="btn btn-small" onClick={() => void selfAssess(ex, 'self-correct')}>Right</button>
                      <button type="button" className="btn btn-small" onClick={() => void selfAssess(ex, 'self-partial')}>Partly</button>
                      <button type="button" className="btn btn-small" onClick={() => void selfAssess(ex, 'self-incorrect')}>Not yet</button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          <div className="muted" style={{ fontSize: 15 }}><RichText text={ex.explanation} /></div>
        </section>
      ))}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={start}>Retry the test</button>
        <span className="muted" style={{ fontSize: 14 }}>The retry uses the same questions; new examples arrive with new lessons.</span>
      </div>
    </div>
  );
}
