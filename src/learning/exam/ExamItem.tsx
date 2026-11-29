/**
 * Exam-mode item renderer (A5) — a SEPARATE render state from practice: no hints, no reveal, no translations,
 * no tutor, no correctness and no model answers in the DOM until the test is submitted.
 */
import { useMemo, type ReactNode } from 'react';
import type { Exercise } from '@/contracts/content';
import { getCourse, plainText } from '@/content';
import { SpeakButtons, useSpeechStatus } from '@/ui/audio/SpeakButtons';
import { NO_VOICE_TEXT } from '@/ui/audio/speech';
import { Recorder } from '@/ui/audio/Recorder';
import { answerKey } from '../exerciseText';
import { shuffledWords } from '../exercises/ExerciseView';

const inputProps = { autoCapitalize: 'off', autoCorrect: 'off', autoComplete: 'off', spellCheck: false } as const;

type Props = {
  exercise: Exercise;
  index: number;
  answers: Record<string, string>;
  setAnswer: (key: string, value: string) => void;
};

function TypedInput({ k, label, answers, setAnswer, lang = 'fi' }: { k: string; label: string; answers: Props['answers']; setAnswer: Props['setAnswer']; lang?: string }) {
  return <input type="text" className="answer" style={{ width: '100%' }} aria-label={label} lang={lang} value={answers[k] ?? ''} onChange={(e) => setAnswer(k, e.target.value)} {...inputProps} />;
}

function WordOrderExam({ exercise: ex, answers, setAnswer }: Props & { exercise: Extract<Exercise, { kind: 'word-order' }> }) {
  const tiles = useMemo(() => shuffledWords(ex), [ex]);
  const placed = (answers[`${ex.id}#tiles`] ?? '').split(',').filter(Boolean).map(Number);
  const update = (next: number[]) => {
    setAnswer(`${ex.id}#tiles`, next.join(','));
    setAnswer(ex.id, next.map((k) => tiles[k].w).join(' '));
  };
  return (
    <>
      <div>Make this sentence in Finnish: <strong>{ex.translation}</strong></div>
      <div className="tiles answer-line" role="list" aria-label="Your sentence">
        {placed.map((k, pos) => (
          <button key={k} type="button" className="tile" role="listitem" lang="fi" onClick={() => update(placed.filter((_, j) => j !== pos))} aria-label={`${tiles[k].w}, position ${pos + 1}. Tap to remove.`}>{tiles[k].w}</button>
        ))}
      </div>
      <div className="tiles">
        {tiles.map((t, k) => (
          <button key={k} type="button" className="tile" lang="fi" aria-disabled={placed.includes(k)} onClick={() => !placed.includes(k) && update([...placed, k])}>{t.w}</button>
        ))}
      </div>
    </>
  );
}

export function ExamItem(props: Props) {
  const { exercise: ex, index, answers, setAnswer } = props;
  const speech = useSpeechStatus();
  const voice = !!speech.voice;
  let body: ReactNode;
  switch (ex.kind) {
    case 'translate':
      body = (
        <>
          <div lang={ex.direction === 'fi-en' ? 'fi' : 'en'} style={{ fontSize: 19 }}>{plainText(ex.source)}</div>
          <TypedInput k={ex.id} label="Your answer" answers={answers} setAnswer={setAnswer} lang={ex.direction === 'fi-en' ? 'en' : 'fi'} />
        </>
      );
      break;
    case 'fill-blank': {
      const [a, b] = ex.sentence.split('___');
      body = <div lang="fi" style={{ fontSize: 19 }}>{a}<input type="text" className="blank" aria-label="Missing word" value={answers[ex.id] ?? ''} onChange={(e) => setAnswer(ex.id, e.target.value)} {...inputProps} style={{ width: 180 }} />{b}</div>;
      break;
    }
    case 'ending':
      body = (
        <>
          <div><span lang="fi" className="fi">{ex.base}</span> → {ex.cue}{ex.sentence ? <> · <span lang="fi">{ex.sentence}</span></> : null}</div>
          <TypedInput k={ex.id} label="The verb form" answers={answers} setAnswer={setAnswer} />
        </>
      );
      break;
    case 'dictation':
      body = (
        <>
          {voice ? <SpeakButtons text={ex.audioFi} label="the dictation" repeat /> : <p className="unavailable">{NO_VOICE_TEXT}. This item cannot be done without audio; leave it empty.</p>}
          <TypedInput k={ex.id} label="What you heard" answers={answers} setAnswer={setAnswer} />
        </>
      );
      break;
    case 'choice':
      body = (
        <>
          {ex.audioFi ? (voice ? <SpeakButtons text={ex.audioFi} label="the question" repeat /> : <p className="unavailable">{NO_VOICE_TEXT}.</p>) : <div>{ex.question}</div>}
          <div className="options" role="radiogroup" aria-label="Options">
            {ex.options.map((o, i) => (
              <label key={i}><input type="radio" name={`exam-${ex.id}`} checked={answers[ex.id] === String(i)} onChange={() => setAnswer(ex.id, String(i))} /> <span lang="fi">{o}</span></label>
            ))}
          </div>
        </>
      );
      break;
    case 'word-order':
      body = <WordOrderExam {...props} exercise={ex} />;
      break;
    case 'image-match': {
      const ills = getCourse().illustrations;
      body = (
        <div className="img-match">
          {ex.items.map((it, i) => {
            const il = ills.get(it.illustrationId);
            const alt = il?.altNeutral ?? `Picture ${i + 1}`;
            return (
              <div className="item" key={i}>
                {il?.url && <img src={il.url} alt={alt} />}
                <TypedInput k={answerKey(ex.id, i)} label={`Finnish word for ${alt}`} answers={answers} setAnswer={setAnswer} />
              </div>
            );
          })}
        </div>
      );
      break;
    }
    case 'comprehension':
      body = (
        <>
          {ex.mode === 'listen'
            ? (voice ? <SpeakButtons text={ex.passage.map((l) => plainText(l.audio ?? l.fi)).join(' ')} label="the recording" repeat /> : <p className="unavailable">{NO_VOICE_TEXT}. This listening item cannot be done here.</p>)
            : <div lang="fi">{ex.passage.map((l, i) => <div key={i}>{l.speaker ? <strong>{l.speaker}: </strong> : null}{plainText(l.fi)}</div>)}</div>}
          {ex.questions.map((q, qi) => (
            <fieldset key={qi} style={{ border: 'none', padding: 0, margin: '6px 0' }}>
              <legend style={{ fontWeight: 600, padding: 0 }}>{q.q}</legend>
              <div className="options">
                {q.options.map((o, oi) => (
                  <label key={oi}><input type="radio" name={`exam-${ex.id}-${qi}`} checked={answers[answerKey(ex.id, qi)] === String(oi)} onChange={() => setAnswer(answerKey(ex.id, qi), String(oi))} /> <span lang="fi">{o}</span></label>
                ))}
              </div>
            </fieldset>
          ))}
        </>
      );
      break;
    case 'handwritten':
      body = (
        <>
          <div className="writing-lines" style={{ height: ex.height }} role="img" aria-label="Writing area — write on paper or in your Notebook" />
          <label className="muted" style={{ fontSize: 14 }}>Optional: type what you wrote
            <textarea value={answers[ex.id] ?? ''} onChange={(e) => setAnswer(ex.id, e.target.value)} lang="fi" rows={2} {...inputProps} />
          </label>
        </>
      );
      break;
    case 'oral':
      body = (
        <>
          {voice ? <SpeakButtons text={ex.questionFi} label="the question" repeat /> : <p lang="fi"><span className="unavailable">{NO_VOICE_TEXT} — read instead: </span>{ex.questionFi}</p>}
          <Recorder exerciseId={ex.id} />
        </>
      );
      break;
  }
  return (
    <section className="card exam-item" data-exam-item={ex.id} aria-labelledby={`exq-${ex.id}`}>
      <h2 id={`exq-${ex.id}`} style={{ fontSize: 17, margin: '0 0 6px' }}>{index + 1}. {ex.prompt}</h2>
      {body}
    </section>
  );
}
