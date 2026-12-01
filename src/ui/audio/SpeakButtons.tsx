import { useEffect, useState } from 'react';
import { getSpeechStatus, NO_VOICE_TEXT, RATE_NATURAL, RATE_SLOW, repeatLast, speakFi, subscribeSpeech, type SpeechStatus } from './speech';
import { IconRepeat, IconSlow, IconSpeaker } from '../icons';

export function useSpeechStatus(): SpeechStatus {
  const [s, setS] = useState<SpeechStatus>(getSpeechStatus());
  useEffect(() => {
    const off = subscribeSpeech(setS);
    setS(getSpeechStatus());
    return () => {
      off();
    };
  }, []);
  return s;
}

type Props = {
  /** Exact Finnish text to speak (markup already stripped). */
  text: string;
  /** Short visible-safe description for screen readers, e.g. "line 2". Never contains hidden text. */
  label?: string;
  slow?: boolean;
  repeat?: boolean;
};

/** Listen (natural), Slow and Repeat buttons. Disabled with an honest reason when no Finnish voice exists. */
export function SpeakButtons({ text, label, slow = true, repeat = false }: Props) {
  const st = useSpeechStatus();
  const ok = !!st.voice;
  const why = st.loading ? 'Loading Finnish voice…' : NO_VOICE_TEXT;
  const suffix = label ? ` ${label}` : '';
  return (
    <span className="speak-group" data-noexcerpt="true">
      <button
        type="button" className="btn btn-quiet" disabled={!ok} title={ok ? 'Listen' : why}
        aria-label={ok ? `Listen${suffix}` : `Listen${suffix} — unavailable: ${why}`}
        onClick={() => speakFi(text, RATE_NATURAL)}
      >
        <IconSpeaker />
      </button>
      {slow && (
        <button
          type="button" className="btn btn-quiet has-slow" disabled={!ok} title={ok ? 'Listen slowly' : why}
          aria-label={ok ? `Listen slowly${suffix}` : `Listen slowly${suffix} — unavailable: ${why}`}
          onClick={() => speakFi(text, RATE_SLOW)}
        >
          <IconSlow /><span className="slow-badge" aria-hidden="true">Slow</span>
        </button>
      )}
      {repeat && (
        <button
          type="button" className="btn btn-quiet" disabled={!ok} title={ok ? 'Repeat' : why}
          aria-label={ok ? `Repeat${suffix}` : `Repeat${suffix} — unavailable: ${why}`}
          onClick={() => repeatLast(text)}
        >
          <IconRepeat />
        </button>
      )}
    </span>
  );
}
