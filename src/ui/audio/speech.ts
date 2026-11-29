/**
 * Finnish speech synthesis wrapper (A5).
 * - Voices load asynchronously (voiceschanged + a short poll for Safari).
 * - Only a voice whose lang starts with "fi" is ever used. NEVER falls back to an English/default voice:
 *   with no Finnish voice, speak() refuses and the UI shows "No Finnish voice on this device".
 * - Slow = rate 0.7, natural = rate 1.0; repeat replays the last utterance; cancel on navigation.
 */

export const RATE_SLOW = 0.7;
export const RATE_NATURAL = 1.0;
export const NO_VOICE_TEXT = 'No Finnish voice on this device';
export const VOICE_HINT = 'On iPad: Settings → Accessibility → Spoken Content → Voices → Finnish. Then reopen the app.';

export type SpeechStatus = {
  supported: boolean;
  loading: boolean;
  voice?: { name: string; lang: string; localService: boolean };
};

type Listener = (s: SpeechStatus) => void;
const listeners = new Set<Listener>();
let status: SpeechStatus = { supported: false, loading: true };
let chosen: SpeechSynthesisVoice | null = null;
let started = false;
let last: { text: string; rate: number } | null = null;

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function pickFinnishVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const fi = voices.filter((v) => /^fi([-_]|$)/i.test(v.lang));
  if (!fi.length) return null;
  const score = (v: SpeechSynthesisVoice) => (/^fi[-_]fi$/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0);
  return [...fi].sort((a, b) => score(b) - score(a))[0];
}

function setStatus(s: SpeechStatus) {
  status = s;
  listeners.forEach((l) => l(s));
}

function refresh(final: boolean) {
  const s = synth();
  if (!s) return setStatus({ supported: false, loading: false });
  const voices = s.getVoices();
  chosen = pickFinnishVoice(voices);
  if (chosen) {
    setStatus({ supported: true, loading: false, voice: { name: chosen.name, lang: chosen.lang, localService: chosen.localService } });
  } else {
    setStatus({ supported: true, loading: !final && voices.length === 0 });
  }
}

export function initSpeech(): void {
  if (started) return;
  started = true;
  const s = synth();
  if (!s) return setStatus({ supported: false, loading: false });
  refresh(false);
  s.addEventListener?.('voiceschanged', () => refresh(true));
  // Safari sometimes never fires voiceschanged: poll briefly, then settle.
  let tries = 0;
  const iv = setInterval(() => {
    tries++;
    refresh(tries >= 10);
    if (chosen || tries >= 10) clearInterval(iv);
  }, 300);
}

export function getSpeechStatus(): SpeechStatus {
  return status;
}

export function subscribeSpeech(l: Listener): () => void {
  initSpeech();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function canSpeakFinnish(): boolean {
  return !!chosen && !!synth();
}

/** Speak Finnish text. Returns false (and says nothing) if no Finnish voice exists. */
export function speakFi(text: string, rate: number = RATE_NATURAL): boolean {
  const s = synth();
  if (!s || !chosen || !text.trim()) return false;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = chosen;
  u.lang = chosen.lang;
  u.rate = rate;
  last = { text, rate };
  s.speak(u);
  return true;
}

export function repeatLast(fallbackText: string): boolean {
  if (last && last.text === fallbackText) return speakFi(last.text, last.rate);
  return speakFi(fallbackText, RATE_NATURAL);
}

export function cancelSpeech(): void {
  synth()?.cancel();
}

/** Test hook. */
export function _resetSpeechForTests() {
  started = false;
  chosen = null;
  last = null;
  status = { supported: false, loading: true };
}
