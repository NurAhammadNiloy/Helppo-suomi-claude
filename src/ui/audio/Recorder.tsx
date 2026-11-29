import { useEffect, useRef, useState } from 'react';
import { isRecordingSupported, startRecording, type ActiveRecording } from './mediaRecorder';
import { newId, putRecord } from '@/storage/db';
import { IconMic, IconPlay, IconStop } from '../icons';

type State =
  | { s: 'idle' }
  | { s: 'requesting' }
  | { s: 'recording' }
  | { s: 'recorded'; blob: Blob; url: string; mimeType: string; saved: boolean }
  | { s: 'denied' }
  | { s: 'error'; message: string };

/** Record / stop / replay / discard / save. Microphone permission is requested only on tap. */
export function Recorder({ exerciseId }: { exerciseId: string }) {
  const [st, setSt] = useState<State>({ s: 'idle' });
  const active = useRef<ActiveRecording | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  useEffect(() => () => {
    active.current?.cancel();
  }, []);
  const url = st.s === 'recorded' ? st.url : null;
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  if (!isRecordingSupported()) {
    return <p className="unavailable" role="note">Recording is not supported in this browser. You can still answer out loud.</p>;
  }

  const record = async () => {
    setSaveErr(null);
    setSt({ s: 'requesting' });
    try {
      active.current = await startRecording();
      setSt({ s: 'recording' });
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setSt({ s: 'denied' });
      else setSt({ s: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };
  const stop = async () => {
    const a = active.current;
    if (!a) return;
    active.current = null;
    const blob = await a.stop();
    setSt({ s: 'recorded', blob, url: URL.createObjectURL(blob), mimeType: a.mimeType, saved: false });
  };
  const save = async () => {
    if (st.s !== 'recorded') return;
    try {
      await putRecord('recordings', { id: newId('rec'), exerciseId, createdAt: Date.now(), mimeType: st.mimeType, blob: st.blob });
      setSt({ ...st, saved: true });
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : 'Could not save the recording.');
    }
  };

  return (
    <div className="row" data-noexcerpt="true" aria-live="polite">
      {(st.s === 'idle' || st.s === 'error' || st.s === 'denied') && (
        <button type="button" className="btn" onClick={record}><IconMic /> Record my answer</button>
      )}
      {st.s === 'requesting' && <span className="muted">Waiting for microphone permission…</span>}
      {st.s === 'recording' && (
        <button type="button" className="btn btn-danger" onClick={stop}><IconStop /> Stop recording</button>
      )}
      {st.s === 'recorded' && (
        <>
          <audio ref={audio} src={st.url} preload="auto" />
          <button type="button" className="btn" onClick={() => { void audio.current?.play(); }}><IconPlay /> Play my recording</button>
          <button type="button" className="btn" onClick={() => setSt({ s: 'idle' })}>Discard</button>
          {st.saved ? <span className="ok-text">Saved on this iPad</span> : <button type="button" className="btn" onClick={save}>Save</button>}
        </>
      )}
      {st.s === 'denied' && <span className="unavailable">Microphone permission was denied. Allow it in Settings → Safari → Microphone to record.</span>}
      {st.s === 'error' && <span className="error-text">Recording failed: {st.message}</span>}
      {saveErr && <span className="error-text">{saveErr}</span>}
    </div>
  );
}
