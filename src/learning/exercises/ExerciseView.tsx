/** Practice renderers for every exercise kind (A5). Exams use a separate renderer (../exam/ExamItem.tsx). */
import { useMemo, useState, type ReactNode } from 'react';
import type { Exercise } from '@/contracts/content';
import type { AttemptResult } from '@/contracts/learning';
import { getCourse, plainText } from '@/content';
import { RichText } from '@/reader/markup';
import { Masked } from '@/reader/visibility';
import { SpeakButtons, useSpeechStatus } from '@/ui/audio/SpeakButtons';
import { NO_VOICE_TEXT, VOICE_HINT } from '@/ui/audio/speech';
import { Recorder } from '@/ui/audio/Recorder';
import { gradeChoice, gradeTyped } from '../grading';
import { seededShuffle } from '../scheduler';
import { ExerciseFrame, usePractice, type ExerciseProps, type Practice } from './common';

type K<T extends Exercise['kind']> = Extract<Exercise, { kind: T }>;
type KindProps<T extends Exercise['kind']> = Omit<ExerciseProps, 'exercise'> & { exercise: K<T> };

const inputProps = {
  autoCapitalize: 'off', autoCorrect: 'off', autoComplete: 'off', spellCheck: false, enterKeyHint: 'done' as const,
};

function CheckButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="btn btn-primary btn-small" onClick={onClick} disabled={disabled}>Check</button>;
}
function RevealButton({ p }: { p: Practice }) {
  if (p.solved || p.revealed) return null;
  return <button type="button" className="btn btn-small" onClick={() => void p.reveal()}>Show answer</button>;
}

/** Text shown only after an attempt; keeps its slot (no reflow) while locked. */
function LockedText({ locked, id, label, children }: { locked: boolean; id: string; label: string; children: ReactNode }) {
  if (!locked) return <span className="mask-slot"><span className="mask-content">{children}</span></span>;
  return <Masked kind="answer" id={id} locked lockedLabel={label}>{children}</Masked>;
}

function NoVoice({ alternative }: { alternative?: ReactNode }) {
  return (
    <div className="unavailable" role="note">
      {NO_VOICE_TEXT}. {VOICE_HINT}
      {alternative && <div style={{ marginTop: 4 }}>{alternative}</div>}
    </div>
  );
}

// ---------- typed kinds ----------
function TypedExercise({ exercise: ex, mode, fixedPanel, onOutcome, maskPrefix }: KindProps<'translate' | 'fill-blank' | 'ending' | 'dictation'>) {
  const p = usePractice(ex, mode, onOutcome);
  const [val, setVal] = useState('');
  const speech = useSpeechStatus();
  const [readingAlt, setReadingAlt] = useState(false);
  const isDictation = ex.kind === 'dictation';
  const noVoice = isDictation && !speech.voice && !speech.loading;
  const check = () => {
    const g = gradeTyped(val, ex);
    if (isDictation && (noVoice || readingAlt)) {
      // Reading alternative: feedback only, NOT recorded as a listening score.
      if (g.status === 'empty') return p.setFeedback({ tone: 'info', node: 'Write an answer first.' });
      p.setFeedback({ tone: g.status === 'correct' ? 'correct' : 'wrong', node: <>{g.status === 'correct' ? 'Correct.' : `Not yet. ${g.diagnostic ?? ''}`} <span className="muted">Not saved as a listening score.</span></> });
      return;
    }
    void p.submitObjective(val, g);
  };
  const input = (cls: string, label: string) => (
    <input
      type="text" className={cls} aria-label={label} value={val} lang={ex.kind === 'translate' && ex.direction === 'fi-en' ? 'en' : 'fi'}
      onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') check(); }} disabled={p.solved} {...inputProps}
    />
  );
  let body: ReactNode;
  if (ex.kind === 'translate') {
    body = (
      <div className="stack" style={{ gap: 6 }}>
        <div className="row">
          {ex.direction === 'fi-en' ? <><SpeakButtons text={plainText(ex.source)} label="the sentence" /><span lang="fi" className="fi" style={{ fontSize: 19 }}><RichText text={ex.source} /></span></>
            : <span style={{ fontSize: 19 }}>{ex.source}</span>}
        </div>
        {input('answer', ex.direction === 'fi-en' ? 'Your English translation' : 'Your Finnish translation')}
      </div>
    );
  } else if (ex.kind === 'fill-blank') {
    const [a, b] = ex.sentence.split('___');
    body = (
      <div className="stack" style={{ gap: 4 }}>
        <div lang="fi" style={{ fontSize: 19 }}>{a}{input('blank', 'Missing word')}{b}</div>
        {ex.translation && <div className="muted"><Masked kind="en" id={`${maskPrefix ?? ex.id}:tr`}>{ex.translation}</Masked></div>}
      </div>
    );
  } else if (ex.kind === 'ending') {
    body = (
      <div className="stack" style={{ gap: 4 }}>
        <div><span lang="fi" className="fi" style={{ fontSize: 19 }}>{ex.base}</span> <span className="muted">→ {ex.cue}</span></div>
        {ex.sentence && ex.sentence.includes('___')
          ? <div lang="fi" style={{ fontSize: 19 }}>{ex.sentence.split('___')[0]}{input('blank', 'The verb form')}{ex.sentence.split('___')[1]}</div>
          : <>{ex.sentence && <div lang="fi">{ex.sentence}</div>}{input('answer', 'The verb form')}</>}
      </div>
    );
  } else {
    body = (
      <div className="stack" style={{ gap: 6 }}>
        {noVoice || readingAlt ? (
          <NoVoice alternative={<>Reading alternative (not scored as listening): write in Finnish: <strong>{ex.translation}</strong></>} />
        ) : (
          <div className="row"><SpeakButtons text={ex.audioFi} label="the dictation" repeat /><span className="muted">Listen, then write what you hear.</span>
            <button type="button" className="link-btn" onClick={() => setReadingAlt(true)}>I can’t listen now</button></div>
        )}
        {input('answer', 'What you heard, in Finnish')}
      </div>
    );
  }
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel} controls={<>{!p.solved && <CheckButton onClick={check} />}<RevealButton p={p} /></>}>
      {body}
    </ExerciseFrame>
  );
}

// ---------- choice ----------
function ChoiceExercise({ exercise: ex, mode, fixedPanel, onOutcome, maskPrefix }: KindProps<'choice'>) {
  const p = usePractice(ex, mode, onOutcome);
  const [sel, setSel] = useState<number | null>(null);
  const [lastWrong, setLastWrong] = useState<number | null>(null);
  const speech = useSpeechStatus();
  const listening = !!ex.audioFi;
  const check = () => {
    const g = gradeChoice(sel, ex.correctIndex);
    if (g.status === 'incorrect') setLastWrong(sel);
    void p.submitObjective(sel === null ? '' : ex.options[sel], g);
  };
  const name = `${maskPrefix ?? ex.id}-opt`;
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel} controls={<>{!p.solved && <CheckButton onClick={check} disabled={sel === null} />}<RevealButton p={p} /></>}>
      {listening && (
        <div className="row" style={{ marginBottom: 4 }}>
          {speech.voice ? <SpeakButtons text={ex.audioFi!} label="the question" repeat /> : <NoVoice />}
        </div>
      )}
      <div style={{ marginBottom: 6 }}>
        {listening
          ? <LockedText locked={!p.attempted && !p.revealed} id={`${maskPrefix ?? ex.id}:q`} label="Question text hidden until you answer">{ex.question}</LockedText>
          : ex.question}
      </div>
      <div className="options" role="radiogroup" aria-label="Options">
        {ex.options.map((o, i) => (
          <label key={i} data-state={p.solved && i === ex.correctIndex ? 'correct' : lastWrong === i ? 'wrong' : undefined}>
            <input type="radio" name={name} checked={sel === i} onChange={() => setSel(i)} disabled={p.solved} />
            <span lang="fi">{o}</span>
          </label>
        ))}
      </div>
    </ExerciseFrame>
  );
}

// ---------- word order (tap to place; drag also works) ----------
export function shuffledWords(ex: K<'word-order'>): { w: string; i: number }[] {
  const items = ex.words.map((w, i) => ({ w, i }));
  let s = seededShuffle(items, ex.id);
  if (s.every((x, k) => x.i === k) && s.length > 1) s = [...s.slice(1), s[0]];
  return s;
}

function WordOrderExercise({ exercise: ex, mode, fixedPanel, onOutcome }: KindProps<'word-order'>) {
  const p = usePractice(ex, mode, onOutcome);
  const tiles = useMemo(() => shuffledWords(ex), [ex]);
  const [placed, setPlaced] = useState<number[]>([]); // indices into tiles
  const answer = placed.map((k) => tiles[k].w).join(' ');
  const place = (k: number) => !p.solved && !placed.includes(k) && setPlaced([...placed, k]);
  const remove = (pos: number) => !p.solved && setPlaced(placed.filter((_, j) => j !== pos));
  const dropAt = (k: number, pos: number) => {
    if (p.solved) return;
    const rest = placed.filter((x) => x !== k);
    rest.splice(Math.min(pos, rest.length), 0, k);
    setPlaced(rest);
  };
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel} controls={<>
      {!p.solved && <CheckButton onClick={() => void p.submitObjective(answer, gradeTyped(answer, ex))} disabled={!placed.length} />}
      {!p.solved && <button type="button" className="btn btn-small" onClick={() => setPlaced([])} disabled={!placed.length}>Clear</button>}
      <RevealButton p={p} />
    </>}>
      <div className="muted" style={{ marginBottom: 4 }}><Masked kind="en" id={`${ex.id}:tr`}>{ex.translation}</Masked></div>
      <div
        className="tiles answer-line" aria-label="Your sentence" role="list"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const k = Number(e.dataTransfer.getData('text/plain')); if (!Number.isNaN(k)) dropAt(k, placed.length); }}
      >
        {placed.length === 0 && <span className="muted" style={{ alignSelf: 'center', padding: '0 6px' }}>Tap the words in the right order.</span>}
        {placed.map((k, pos) => (
          <button
            key={k} type="button" className="tile" role="listitem" lang="fi" draggable={!p.solved}
            aria-label={`${tiles[k].w}, position ${pos + 1}. Tap to remove.`}
            onDragStart={(e) => e.dataTransfer.setData('text/plain', String(k))}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const kk = Number(e.dataTransfer.getData('text/plain')); if (!Number.isNaN(kk)) dropAt(kk, pos); }}
            onClick={() => remove(pos)}
          >{tiles[k].w}</button>
        ))}
      </div>
      <div className="tiles" aria-label="Words to use">
        {tiles.map((t, k) => (
          <button
            key={k} type="button" className="tile" lang="fi" aria-disabled={placed.includes(k)} draggable={!placed.includes(k) && !p.solved}
            onDragStart={(e) => e.dataTransfer.setData('text/plain', String(k))}
            onClick={() => place(k)} aria-label={placed.includes(k) ? `${t.w} (used)` : `Add ${t.w}`}
          >{t.w}</button>
        ))}
      </div>
    </ExerciseFrame>
  );
}

// ---------- image match (typed; neutral alt text) ----------
function ImageMatchExercise({ exercise: ex, mode, fixedPanel, onOutcome }: KindProps<'image-match'>) {
  const p = usePractice(ex, mode, onOutcome);
  const ills = getCourse().illustrations;
  const [vals, setVals] = useState<string[]>(() => ex.items.map(() => ''));
  const [state, setState] = useState<(boolean | null)[]>(() => ex.items.map(() => null));
  const check = async () => {
    if (vals.every((v) => !v.trim())) return p.setFeedback({ tone: 'info', node: 'Write at least one answer first.' });
    p.setAttempted(true);
    const res = ex.items.map((it, i) => gradeTyped(vals[i], { acceptedAnswers: [it.answer, ...(it.alsoAccept ?? [])], mistakes: ex.mistakes }));
    setState(res.map((r) => (r.status === 'empty' ? null : r.status === 'correct')));
    for (let i = 0; i < ex.items.length; i++) {
      if (res[i].status !== 'empty') await p.save(vals[i], res[i].status === 'correct' ? 'correct' : 'incorrect', i);
    }
    const allOk = res.every((r) => r.status === 'correct');
    if (allOk) {
      p.setSolved(true);
      p.setFeedback({ tone: 'correct', node: <><span className="fb-correct">All correct</span> <span className="muted">(checked automatically)</span>. <RichText text={ex.explanation} /></> });
      p.finish({ result: 'correct', hinted: p.hintsShown > 0 });
    } else {
      p.setWrong((w) => w + 1);
      const diag = res.find((r) => r.status === 'incorrect' && (r.feedback || r.diagnostic));
      p.setFeedback({ tone: 'wrong', node: <><span className="fb-wrong">Some answers are not right yet.</span> {diag?.feedback ?? diag?.diagnostic ?? ''}</> });
    }
  };
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel} controls={<>{!p.solved && <CheckButton onClick={() => void check()} />}<RevealButton p={p} /></>}>
      <div className="img-match">
        {ex.items.map((it, i) => {
          const il = ills.get(it.illustrationId);
          const alt = il?.altNeutral ?? `Picture ${i + 1}`;
          return (
            <div className="item" key={i}>
              {il?.url ? <img src={il.url} alt={alt} /> : <div className="unavailable">Missing picture ({it.illustrationId})</div>}
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input
                  type="text" aria-label={`Finnish word for ${alt}`} value={vals[i]} lang="fi" style={{ width: '100%', borderColor: state[i] === true ? 'var(--ok)' : state[i] === false ? 'var(--danger)' : undefined }}
                  onChange={(e) => setVals(vals.map((v, j) => (j === i ? e.target.value : v)))} disabled={p.solved} {...inputProps}
                />
                <span aria-live="polite" style={{ width: 22, flex: 'none' }}>{state[i] === true ? '✓' : state[i] === false ? '✗' : ''}<span className="visually-hidden">{state[i] === true ? 'correct' : state[i] === false ? 'not right yet' : ''}</span></span>
              </div>
            </div>
          );
        })}
      </div>
    </ExerciseFrame>
  );
}

// ---------- comprehension (listen: transcript hidden until submitted) ----------
function ComprehensionExercise({ exercise: ex, mode, fixedPanel, onOutcome, maskPrefix }: KindProps<'comprehension'>) {
  const p = usePractice(ex, mode, onOutcome);
  const speech = useSpeechStatus();
  const [sel, setSel] = useState<(number | null)[]>(() => ex.questions.map(() => null));
  const [state, setState] = useState<(boolean | null)[]>(() => ex.questions.map(() => null));
  const [readingAlt, setReadingAlt] = useState(false);
  const listen = ex.mode === 'listen' && !readingAlt;
  const noVoice = ex.mode === 'listen' && !speech.voice && !speech.loading;
  const allText = ex.passage.map((l) => plainText(l.audio ?? l.fi)).join(' ');
  const pre = maskPrefix ?? ex.id;
  const check = async () => {
    if (sel.some((s) => s === null)) return p.setFeedback({ tone: 'info', node: 'Answer every question first.' });
    p.setAttempted(true);
    const res = ex.questions.map((q, i) => gradeChoice(sel[i], q.correctIndex).status === 'correct');
    setState(res);
    if (!readingAlt) {
      for (let i = 0; i < res.length; i++) await p.save(ex.questions[i].options[sel[i]!], res[i] ? 'correct' : 'incorrect', i);
    }
    const note = readingAlt ? <span className="muted"> Not saved as a listening score.</span> : null;
    if (res.every(Boolean)) {
      p.setSolved(true);
      p.setFeedback({ tone: 'correct', node: <><span className="fb-correct">Correct</span>. <RichText text={ex.explanation} />{note}</> });
      if (!readingAlt) p.finish({ result: 'correct', hinted: p.hintsShown > 0 });
    } else {
      p.setWrong((w) => w + 1);
      p.setFeedback({ tone: 'wrong', node: <><span className="fb-wrong">Not all answers are right.</span> Read the transcript now and try again.{note}</> });
    }
  };
  const transcriptLocked = listen && !p.attempted && !p.revealed;
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel} controls={<>{!p.solved && <CheckButton onClick={() => void check()} />}<RevealButton p={p} /></>}>
      {ex.mode === 'listen' && (
        <div className="row" style={{ marginBottom: 4 }}>
          {noVoice && !readingAlt ? <NoVoice alternative={<button type="button" className="link-btn" onClick={() => setReadingAlt(true)}>Read the text instead (not scored as listening)</button>} />
            : listen ? <><SpeakButtons text={allText} label="the recording" repeat /><span className="muted">Listen first. The text appears after you answer.</span>
              <button type="button" className="link-btn" onClick={() => setReadingAlt(true)}>I can’t listen now</button></>
              : <span className="muted">Reading alternative — not scored as listening.</span>}
        </div>
      )}
      <div style={{ marginBottom: 6 }}>
        {transcriptLocked ? (
          <Masked kind="answer" id={`${pre}:transcript`} block locked lockedLabel="Transcript hidden until you answer">
            {ex.passage.map((l, i) => (
              <div key={i} className="row" style={{ gap: 6 }}>
                {l.speaker && <strong>{l.speaker}:</strong>}<span lang="fi">{plainText(l.fi)}</span><span className="muted">{l.en}</span>
              </div>
            ))}
          </Masked>
        ) : (
          <div className="mask-slot" style={{ display: 'block' }}>
            {ex.passage.map((l, i) => (
              <div key={i} className="row" style={{ gap: 6 }}>
                {l.speaker && <strong>{l.speaker}:</strong>}
                <span lang="fi"><Masked kind="fi" id={`${pre}:p${i}fi`}><RichText text={l.fi} /></Masked></span>
                <span className="muted"><Masked kind="en" id={`${pre}:p${i}en`}>{l.en}</Masked></span>
              </div>
            ))}
          </div>
        )}
      </div>
      {ex.questions.map((q, qi) => (
        <fieldset key={qi} style={{ border: 'none', padding: 0, margin: '0 0 6px' }}>
          <legend style={{ padding: 0, fontWeight: 600 }}>{q.q} {state[qi] === true ? <span className="ok-text">✓</span> : state[qi] === false ? <span className="error-text">✗</span> : null}</legend>
          <div className="options">
            {q.options.map((o, oi) => (
              <label key={oi}>
                <input type="radio" name={`${pre}-q${qi}`} checked={sel[qi] === oi} disabled={p.solved}
                  onChange={() => setSel(sel.map((s, j) => (j === qi ? oi : s)))} />
                <span lang="fi">{o}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </ExerciseFrame>
  );
}

// ---------- self-assessed: handwritten + oral ----------
function SelfAssess({ p, ex, ready }: { p: Practice; ex: Exercise; ready: boolean }) {
  const [checks, setChecks] = useState<boolean[]>(() => ('rubric' in ex ? ex.rubric.map(() => false) : []));
  const [done, setDone] = useState<AttemptResult | null>(null);
  if (!('rubric' in ex)) return null;
  const mark = async (r: AttemptResult) => {
    p.setAttempted(true);
    const met = ex.rubric.filter((_, i) => checks[i]);
    await p.save(met.length ? `Self-check: ${met.join('; ')}` : 'Self-check', r);
    setDone(r);
    p.setSolved(true);
    p.setFeedback({ tone: 'info', node: <>You marked this as <strong>{r === 'self-correct' ? 'right' : r === 'self-partial' ? 'partly right' : 'not yet right'}</strong> (self-check — the app does not read handwriting or grade speech). <RichText text={ex.explanation} /></> });
    p.finish({ result: 'self', hinted: false, selfResult: r });
  };
  return (
    <div data-noexcerpt="true">
      <ul className="rubric" aria-label="Check your answer">
        {ex.rubric.map((r, i) => (
          <li key={i}><label><input type="checkbox" checked={checks[i]} onChange={() => setChecks(checks.map((c, j) => (j === i ? !c : c)))} /> {r}</label></li>
        ))}
      </ul>
      {!done && (
        <div className="row">
          <span className="muted" style={{ fontSize: 14 }}>{ready ? 'How did it go?' : 'Look at the model answer first.'}</span>
          <button type="button" className="btn btn-small" disabled={!ready} onClick={() => void mark('self-correct')}>Right</button>
          <button type="button" className="btn btn-small" disabled={!ready} onClick={() => void mark('self-partial')}>Partly</button>
          <button type="button" className="btn btn-small" disabled={!ready} onClick={() => void mark('self-incorrect')}>Not yet</button>
        </div>
      )}
    </div>
  );
}

function HandwrittenExercise({ exercise: ex, mode, fixedPanel, onOutcome, maskPrefix }: KindProps<'handwritten'>) {
  const p = usePractice(ex, mode, onOutcome);
  const [modelShown, setModelShown] = useState(false);
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel}>
      <div className="writing-lines" style={{ height: Math.max(ex.height ?? 0, 160) }} aria-label="Handwriting area — write with Apple Pencil" role="img" data-writing-area={ex.id} />
      {mode === 'review' && <div className="muted" style={{ fontSize: 14 }}>Write on paper or in your Notebook, then compare.</div>}
      <div style={{ margin: '6px 0' }}>
        <strong>Model answer: </strong>
        <Masked kind="answer" id={`${maskPrefix ?? ex.id}:model`} ariaLabel="Model answer hidden — tap to show" shortLabel="Show model answer" onReveal={() => setModelShown(true)}>
          <span lang="fi">{ex.modelAnswer}</span>
        </Masked>
      </div>
      <SelfAssess p={p} ex={ex} ready={modelShown} />
    </ExerciseFrame>
  );
}

function OralExercise({ exercise: ex, mode, fixedPanel, onOutcome, maskPrefix }: KindProps<'oral'>) {
  const p = usePractice(ex, mode, onOutcome);
  const speech = useSpeechStatus();
  const [modelShown, setModelShown] = useState(false);
  const pre = maskPrefix ?? ex.id;
  return (
    <ExerciseFrame ex={ex} p={p} fixedPanel={fixedPanel}>
      <div className="row">
        {speech.voice ? <SpeakButtons text={ex.questionFi} label="the question" repeat /> : <NoVoice />}
        <span lang="fi" className="fi" style={{ fontSize: 19 }}>
          <Masked kind="answer" id={`${pre}:qfi`} ariaLabel="Finnish question text hidden — tap to show" shortLabel="Show question text">{ex.questionFi}</Masked>
        </span>
      </div>
      <div className="muted"><Masked kind="answer" id={`${pre}:qen`} ariaLabel="English meaning hidden — tap to show" shortLabel="Show English">{ex.questionEn}</Masked></div>
      <div style={{ margin: '6px 0' }}><Recorder exerciseId={ex.id} /></div>
      <div style={{ margin: '4px 0' }}>
        <strong>Model answers: </strong>
        <Masked kind="answer" id={`${pre}:model`} ariaLabel="Model answers hidden — tap to show" shortLabel="Show model answers" onReveal={() => setModelShown(true)}>
          <span lang="fi">{ex.modelAnswers.join(' / ')}</span>
        </Masked>
      </div>
      <SelfAssess p={p} ex={ex} ready={modelShown} />
    </ExerciseFrame>
  );
}

export function ExerciseView(props: ExerciseProps) {
  const ex = props.exercise;
  switch (ex.kind) {
    case 'translate': case 'fill-blank': case 'ending': case 'dictation':
      return <TypedExercise {...props} exercise={ex} />;
    case 'choice': return <ChoiceExercise {...props} exercise={ex} />;
    case 'word-order': return <WordOrderExercise {...props} exercise={ex} />;
    case 'image-match': return <ImageMatchExercise {...props} exercise={ex} />;
    case 'comprehension': return <ComprehensionExercise {...props} exercise={ex} />;
    case 'handwritten': return <HandwrittenExercise {...props} exercise={ex} />;
    case 'oral': return <OralExercise {...props} exercise={ex} />;
  }
}
