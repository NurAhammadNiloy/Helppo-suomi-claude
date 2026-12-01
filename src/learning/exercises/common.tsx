/** Shared practice-exercise machinery (A5): stages, hints, recording, override, feedback panel. */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from '@/contracts/content';
import type { AttemptResult } from '@/contracts/learning';
import { RichText } from '@/reader/markup';
import { KIND_LABEL, modelAnswer, partCount, promptText } from '../exerciseText';
import { overrideAttempt, recordAttempt, type Recorded } from '../record';
import type { GradeResult } from '../grading';

export type PracticeMode = 'practice' | 'review';
export type PracticeOutcome = { result: 'correct' | 'incorrect' | 'self'; hinted: boolean; overridden?: boolean; selfResult?: AttemptResult };

export type ExerciseProps = {
  exercise: Exercise;
  mode: PracticeMode;
  /** Fixed-height feedback panel (stable page layout). Default true. */
  fixedPanel?: boolean;
  onOutcome?: (o: PracticeOutcome) => void;
  /** Prefix for mask ids (block id on a page). */
  maskPrefix?: string;
};

export type Feedback = { tone: 'correct' | 'wrong' | 'info'; node: ReactNode };

export function usePractice(ex: Exercise, mode: PracticeMode, onOutcome?: (o: PracticeOutcome) => void) {
  const [hintsShown, setHintsShown] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [solved, setSolved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [overridden, setOverridden] = useState(false);
  const last = useRef<{ rec: Recorded; answer: string; part?: number } | null>(null);
  const done = useRef(false);
  const wrongRef = useRef(0); // current wrong-try count for memoized callbacks

  const hints = ex.hints ?? [];
  const canHint = hints.length > 0 && hintsShown < hints.length && !solved && !revealed
    && (ex.stage !== 'independent' || wrong > 0);

  const finish = useCallback((o: PracticeOutcome) => {
    if (done.current) return;
    done.current = true;
    onOutcome?.(o);
  }, [onOutcome]);

  const save = useCallback(async (answer: string, result: AttemptResult, part?: number) => {
    try {
      const rec = await recordAttempt({
        exercise: ex, answer, result, hintsUsed: hintsShown, mode, part,
        promptText: promptText(ex, part ?? 0), modelAnswer: modelAnswer(ex, part ?? 0),
      });
      last.current = { rec, answer, part };
      setSaveError(null);
      return rec;
    } catch (e) {
      setSaveError(`Your answer was checked but NOT saved: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }, [ex, hintsShown, mode]);

  /** Record an objective result for the whole item (single-part kinds). */
  const submitObjective = useCallback(async (answer: string, g: GradeResult, extra?: ReactNode) => {
    if (g.status === 'empty') {
      setFeedback({ tone: 'info', node: 'Write an answer first.' });
      return;
    }
    setAttempted(true);
    const ok = g.status === 'correct';
    await save(answer, ok ? 'correct' : 'incorrect');
    if (ok) {
      setSolved(true);
      setFeedback({ tone: 'correct', node: <><span className="fb-correct">Correct</span> <span className="muted">(checked automatically)</span>. {g.diagnostic ? <strong>{g.diagnostic} </strong> : null}<RichText text={ex.explanation} /> {extra}</> });
      finish({ result: 'correct', hinted: hintsShown > 0 });
    } else {
      setWrong((w) => w + 1);
      // UX-01: the first wrong try gets a hint only (no answer); authored feedback (which may contain the
      // answer) appears from the second try, so the learner retrieves before being told.
      const firstTry = wrongRef.current === 0;
      wrongRef.current += 1;
      const firstHint = ex.hints[0];
      setFeedback({
        tone: 'wrong',
        node: firstTry
          ? <><span className="fb-wrong">Not yet. Try once more.</span> {g.diagnostic ?? (firstHint ? `Hint: ${firstHint}` : 'Look at every letter and ending.')}</>
          : <><span className="fb-wrong">Not yet.</span> {g.feedback ?? g.diagnostic ?? 'Compare carefully: every letter and ending matters.'} {extra}</>,
      });
    }
  }, [ex, save, finish, hintsShown]);

  const reveal = useCallback(async () => {
    setRevealed(true);
    if (!attempted) await save('', 'revealed');
    const all = Array.from({ length: partCount(ex) }, (_, i) => modelAnswer(ex, i)).join(' · ');
    setFeedback({ tone: 'info', node: <><strong>Answer:</strong> <span lang="fi">{all}</span>. <RichText text={ex.explanation} /></> });
    finish({ result: 'incorrect', hinted: true });
  }, [attempted, save, ex, finish]);

  const override = useCallback(async () => {
    const l = last.current;
    if (!l || l.rec.attempt.result !== 'incorrect') return;
    try {
      const rec = await overrideAttempt(l.rec, {
        exercise: ex, answer: l.answer, hintsUsed: hintsShown, mode, part: l.part,
        promptText: promptText(ex, l.part ?? 0), modelAnswer: modelAnswer(ex, l.part ?? 0),
      });
      last.current = { ...l, rec };
      setOverridden(true);
      setSolved(true);
      setFeedback({ tone: 'info', node: <>You marked your answer as right. This is <strong>your</strong> judgement, not an automatic check. The course answer is: <span lang="fi">{modelAnswer(ex, l.part ?? 0)}</span>.</> });
      finish({ result: 'correct', hinted: true, overridden: true });
    } catch (e) {
      setSaveError(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [ex, hintsShown, mode, finish]);

  return {
    hints, hintsShown, showHint: () => setHintsShown((h) => Math.min(h + 1, hints.length)), canHint,
    wrong, setWrong, solved, setSolved, revealed, attempted, setAttempted, feedback, setFeedback, saveError, setSaveError,
    overridden, submitObjective, reveal, override, save, finish,
    canOverride: !!last.current && last.current.rec.attempt.result === 'incorrect' && !solved && !overridden && ex.grading === 'objective',
  };
}

export type Practice = ReturnType<typeof usePractice>;

const STAGE_LABEL = { worked: 'Worked example', guided: 'Guided', independent: 'On your own' } as const;

export function ExerciseFrame({ ex, p, fixedPanel = true, children, controls, workedNote }: {
  ex: Exercise; p: Practice; fixedPanel?: boolean; children: ReactNode; controls?: ReactNode; workedNote?: ReactNode;
}) {
  const showWorked = ex.stage === 'worked' && !p.solved && !p.feedback;
  return (
    <div className="ex" data-exercise-id={ex.id} data-kind={ex.kind}>
      <div className="ex-head">
        <span className="badge">{KIND_LABEL[ex.kind]}</span>
        <span className="badge">{STAGE_LABEL[ex.stage]}</span>
        <span className="badge" title={ex.grading === 'objective' ? 'The app checks typed answers' : 'You compare with the model and mark it yourself'}>
          {ex.grading === 'objective' ? 'Automatic check' : 'Self-check'}
        </span>
      </div>
      <div className="ex-prompt">{ex.prompt}</div>
      <div className="ex-body">{children}</div>
      <div className="ex-controls" data-noexcerpt="true">
        {controls}
        {p.canHint && <button type="button" className="btn btn-small" onClick={p.showHint}>Hint {p.hintsShown + 1}/{p.hints.length}</button>}
        {p.canOverride && <button type="button" className="btn btn-small" onClick={() => void p.override()}>I think my answer is right</button>}
      </div>
      <div className="ex-panel" data-fixed={fixedPanel ? 'true' : 'false'} aria-live="polite" data-noexcerpt="true">
        {p.saveError && <div className="error-text">{p.saveError}</div>}
        {p.hintsShown > 0 && !p.solved && (
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            {p.hints.slice(0, p.hintsShown).map((h, i) => <li key={i}>Hint: {h}</li>)}
          </ol>
        )}
        {p.feedback && <div>{p.feedback.node}</div>}
        {showWorked && (workedNote ?? <div><strong>Worked example:</strong> <span lang="fi">{modelAnswer(ex)}</span>{/[.!?]$/.test(modelAnswer(ex)) ? '' : '.'} <RichText text={ex.explanation} /> Now type it yourself.</div>)}
      </div>
    </div>
  );
}
