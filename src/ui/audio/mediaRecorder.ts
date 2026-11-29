/**
 * Microphone recorder helpers (A5). getUserMedia is only called from a learner tap.
 * Recordings stay in memory unless the learner taps Save (Recording store). Never uploaded.
 */
export const MIME_CANDIDATES = ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

export function isRecordingSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** First supported mime type (Safari: audio/mp4). '' = let the browser choose. */
export function pickMimeType(isTypeSupported: (t: string) => boolean = (t) => MediaRecorder.isTypeSupported?.(t) ?? false): string {
  for (const t of MIME_CANDIDATES) {
    try {
      if (isTypeSupported(t)) return t;
    } catch {
      /* ignore */
    }
  }
  return '';
}

export type ActiveRecording = { stop: () => Promise<Blob>; cancel: () => void; mimeType: string };

export async function startRecording(): Promise<ActiveRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickMimeType();
  const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  rec.start();
  return {
    mimeType: rec.mimeType || mimeType || 'audio/mp4',
    stop: () =>
      new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          stopTracks();
          resolve(new Blob(chunks, { type: rec.mimeType || mimeType || 'audio/mp4' }));
        };
        if (rec.state !== 'inactive') rec.stop();
        else {
          stopTracks();
          resolve(new Blob(chunks, { type: rec.mimeType || mimeType }));
        }
      }),
    cancel: () => {
      try {
        if (rec.state !== 'inactive') rec.stop();
      } catch {
        /* ignore */
      }
      stopTracks();
    },
  };
}
