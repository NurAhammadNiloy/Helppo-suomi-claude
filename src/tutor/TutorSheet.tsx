/**
 * Ask My Finnish Teacher sheet (A5). Overlay only (position: fixed) — never moves page content or ink.
 * Side sheet in wide landscape, bottom sheet otherwise; keyboard-safe; Escape / Close return focus.
 */
import { useEffect, useRef, useState } from 'react';
import type { HelpAnchor, TutorAction, TutorResponse } from '@/contracts/help';
import type { SavedExplanation } from '@/contracts/learning';
import { RichText } from '@/reader/markup';
import { SpeakButtons } from '@/ui/audio/SpeakButtons';
import { IconClose } from '@/ui/icons';
import { useKeyboardInset, useSettings, useWideLandscape, useExamActive } from '@/ui/hooks';
import { getAccessToken } from '@/storage/settings';
import { explanationsRepo } from '@/storage/repos';
import { newId } from '@/storage/db';
import { plainText } from '@/content';
import { appendHistory, attemptsFor, clearHistory, getHistory, type HistoryEntry } from './history';
import { askTutor, onlineAvailable, TutorBlockedError, type TutorConfig } from './service';

export const ACTIONS: { action: TutorAction; label: string }[] = [
  { action: 'meaning', label: 'What does this mean?' },
  { action: 'why', label: 'Why is this ending used?' },
  { action: 'word-by-word', label: 'Explain word by word' },
  { action: 'simpler', label: 'Explain more simply' },
  { action: 'examples', label: 'Show more examples' },
  { action: 'compare', label: 'Compare with a similar word' },
  { action: 'bengali', label: 'Explain in Bengali' },
  { action: 'practice', label: 'Give me a similar exercise' },
];
const labelOf = (a: TutorAction) => ACTIONS.find((x) => x.action === a)?.label ?? 'My question';

export function responseToText(r: TutorResponse): string {
  const lines = [plainText(r.answer)];
  r.breakdown?.forEach((b) => lines.push(`${plainText(b.fi)} = ${b.en}${b.note ? ` (${b.note})` : ''}`));
  r.examples?.forEach((e) => lines.push(`${plainText(e.fi)} — ${e.en}`));
  if (r.check) lines.push(`Practice: ${r.check.question} → ${r.check.answer}`);
  if (r.caveat) lines.push(`Note: ${r.caveat}`);
  return lines.join('\n');
}

function Provenance({ r }: { r: TutorResponse }) {
  if (r.source === 'ai') return <div className="provenance">Online AI teacher — not reviewed. Check important points against the lesson.</div>;
  if (r.source === 'authored') {
    const st = r.reviewStatus === 'human-reviewed' ? 'reviewed by a human teacher' : r.reviewStatus === 'ai-reviewed' ? 'checked by AI review, not yet by a human' : 'draft — not yet reviewed by a human';
    return <div className="provenance">Course help ({st})</div>;
  }
  return <div className="provenance">No answer was generated.</div>;
}

function CheckBox({ check }: { check: { question: string; answer: string } }) {
  const [show, setShow] = useState(false);
  return (
    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
      <div><strong>Try:</strong> {check.question}</div>
      {show ? <div><strong>Answer:</strong> <span lang="fi">{check.answer}</span></div>
        : <button type="button" className="btn btn-small" onClick={() => setShow(true)}>Show answer</button>}
    </div>
  );
}

function ResponseView({ r, onSave, saved }: { r: TutorResponse; onSave?: () => void; saved?: boolean }) {
  return (
    <div className="msg msg-teacher">
      <div><RichText text={r.answer} /></div>
      {r.breakdown && r.breakdown.length > 0 && (
        <table className="tb" style={{ marginTop: 6 }}>
          <tbody>
            {r.breakdown.map((b, i) => (
              <tr key={i}>
                <td lang="fi"><RichText text={b.fi} className="teach" /></td>
                <td>{b.en}</td>
                <td className="muted" lang={/[ঀ-৿]/.test(b.note ?? '') ? 'bn' : undefined}>{b.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.examples && r.examples.length > 0 && (
        <ul className="example-list">
          {r.examples.map((e, i) => (
            <li key={i}>
              <SpeakButtons text={plainText(e.fi)} label={`example ${i + 1}`} />
              <span lang="fi" className="fi"><RichText text={e.fi} /></span>
              <span className="muted">— {e.en}</span>
            </li>
          ))}
        </ul>
      )}
      {r.check && <CheckBox check={r.check} />}
      {r.caveat && <div className="muted" style={{ fontSize: 14, marginTop: 6 }}>{r.caveat}</div>}
      <Provenance r={r} />
      {onSave && (
        <div style={{ marginTop: 6 }}>
          {saved ? <span className="ok-text">Saved on this iPad</span> : <button type="button" className="btn btn-small" onClick={onSave}>Save explanation</button>}
        </div>
      )}
    </div>
  );
}

export function TutorSheet({ anchor, firstAction, onClose }: { anchor: HelpAnchor; firstAction?: TutorAction; onClose: () => void }) {
  const wide = useWideLandscape();
  const kb = useKeyboardInset();
  const settings = useSettings();
  const exam = useExamActive();
  const [token, setToken] = useState('');
  const [hist, setHist] = useState<HistoryEntry[]>(() => getHistory(anchor));
  const [busy, setBusy] = useState<AbortController | null>(null);
  const [question, setQuestion] = useState('');
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const didFirst = useRef(false);

  useEffect(() => {
    void getAccessToken().then(setToken).catch(() => setToken(''));
  }, []);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    if (exam) onClose(); // an exam started: close immediately
  }, [exam, onClose]);
  useEffect(() => {
    bodyRef.current?.scrollTo?.({ top: bodyRef.current.scrollHeight });
  }, [hist]);

  const config: TutorConfig = {
    enabled: settings.onlineTutorEnabled, consented: !!settings.tutorConsentAt,
    endpoint: settings.tutorEndpoint, token, language: settings.tutorLanguage,
  };
  const online = onlineAvailable(config);

  const run = async (action: TutorAction, q?: string, preferOnline = false) => {
    if (busy) return;
    setErr(null);
    const ctrl = new AbortController();
    setBusy(ctrl);
    const learnerText = action === 'question' ? (q ?? '') : labelOf(action);
    const historyMsgs = getHistory(anchor).map((h) => h.role === 'learner'
      ? { role: 'learner' as const, text: h.text }
      : { role: 'teacher' as const, text: responseToText(h.response), source: h.response.source === 'ai' ? 'ai' as const : 'authored' as const });
    try {
      const reply = await askTutor({ anchor, action, question: q, attempt: attemptsFor(anchor, action), history: historyMsgs, config, preferOnline, signal: ctrl.signal });
      setHist(appendHistory(anchor, { role: 'learner', action, text: learnerText }, ...reply.responses.map((r) => ({ role: 'teacher' as const, action, response: r }))));
    } catch (e) {
      setErr(e instanceof TutorBlockedError ? e.message : 'Something went wrong. Course help is still available.');
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (firstAction && !didFirst.current) {
      didFirst.current = true;
      void run(firstAction);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstAction]);

  const save = async (i: number, r: TutorResponse, action: TutorAction) => {
    const learner = [...hist.slice(0, i)].reverse().find((h) => h.role === 'learner');
    const rec: SavedExplanation = {
      id: newId('expl'), lessonId: anchor.lessonId, blockId: anchor.blockId, excerpt: anchor.excerpt, action,
      question: action === 'question' && learner?.role === 'learner' ? learner.text : undefined,
      text: responseToText(r), source: r.source === 'ai' ? 'ai' : 'authored',
      reviewStatus: r.source === 'ai' ? 'ai-generated-unreviewed' : ((r.reviewStatus as SavedExplanation['reviewStatus']) ?? 'draft'),
      contentRevision: anchor.contentRevision, createdAt: Date.now(),
    };
    try {
      await explanationsRepo.add(rec);
      setSaved((s) => new Set([...s, i]));
    } catch (e) {
      setErr(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const layout = wide ? 'side' : 'bottom';
  const lastTeacher = [...hist].reverse().find((h) => h.role === 'teacher');
  const showOnlineInstead = online && lastTeacher?.role === 'teacher' && lastTeacher.response.source === 'none' && lastTeacher.action !== 'question';

  return (
    <>
      {!wide && <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />}
      <div
        className="sheet" data-layout={layout} role="dialog" aria-modal={!wide} aria-labelledby="tutor-title"
        style={layout === 'bottom' && kb > 0 ? { bottom: kb, maxHeight: `calc(100dvh - ${kb}px - 40px)` } : undefined}
        data-testid="tutor-sheet"
      >
        <div className="sheet-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="tutor-title" style={{ margin: 0, fontSize: 18 }}>Ask my teacher</h2>
            <div className="muted" style={{ fontSize: 14 }}>{anchor.lessonTitle}</div>
          </div>
          <button ref={closeRef} type="button" className="btn icon-btn" aria-label="Close and return to the lesson" onClick={onClose}><IconClose /></button>
        </div>
        <div className="sheet-body" ref={bodyRef}>
          <div className="quote" lang="fi">
            {anchor.excerpt || <span className="muted">(nothing visible to quote)</span>}
          </div>
          <div className="muted" style={{ fontSize: 13, margin: '4px 0 10px' }}>{anchor.fromSelection ? 'From your selection' : 'This part of the page'} · only visible text is used</div>
          <div className="action-grid" role="group" aria-label="Quick questions">
            {ACTIONS.map((a) => (
              <button key={a.action} type="button" className="btn btn-small" disabled={!!busy} onClick={() => void run(a.action)}>{a.label}</button>
            ))}
          </div>
          <div aria-live="polite">
            {hist.map((h, i) => h.role === 'learner'
              ? <div key={i} className="msg msg-learner">{h.text}</div>
              : <ResponseView key={i} r={h.response} saved={saved.has(i)} onSave={h.response.source === 'none' ? undefined : () => void save(i, h.response, h.action)} />)}
            {busy && (
              <div className="msg row"><span className="muted">{online ? 'Thinking…' : 'Looking up course help…'}</span>
                <button type="button" className="btn btn-small" onClick={() => busy.abort()}>Cancel</button></div>
            )}
            {err && <div className="error-text msg">{err}</div>}
            {showOnlineInstead && !busy && (
              <button type="button" className="btn btn-small" onClick={() => void run(lastTeacher!.action, undefined, true)}>Ask the online teacher instead</button>
            )}
          </div>
        </div>
        <div className="sheet-foot">
          <form
            className="stack" style={{ gap: 6 }}
            onSubmit={(e) => {
              e.preventDefault();
              const q = question.trim();
              if (!q) return;
              setQuestion('');
              void run('question', q);
            }}
          >
            <label htmlFor="tutor-q" className="muted" style={{ fontSize: 14 }}>
              {online ? 'Type your own question (sent to the online teacher with the quoted text only)' : 'Online teacher is off — typed questions get the closest course help. Turn it on in Settings.'}
            </label>
            <textarea id="tutor-q" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} rows={2} style={{ minHeight: 60 }} />
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={!!busy || !question.trim()}>Ask</button>
              <button type="button" className="btn" disabled={!hist.length} onClick={() => { clearHistory(anchor); setHist([]); setSaved(new Set()); }}>Clear history</button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
