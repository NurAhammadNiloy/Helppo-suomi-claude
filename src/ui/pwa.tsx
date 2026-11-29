/**
 * PWA update/offline state (A5). main.tsx wires `virtual:pwa-register` into this store; components only
 * read it (so tests never import the virtual module). Updates are NEVER applied automatically: the learner
 * is told to finish writing first and taps "Update now".
 */
import { useEffect, useState } from 'react';

type PwaState = { needRefresh: boolean; offlineReady: boolean; registered: boolean; error?: string };
let state: PwaState = { needRefresh: false, offlineReady: false, registered: false };
let applyUpdate: (() => Promise<void>) | null = null;
const listeners = new Set<(s: PwaState) => void>();

export function setPwaState(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}
export function setUpdateHandler(fn: () => Promise<void>) {
  applyUpdate = fn;
}
export function usePwa(): PwaState {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

/** Hook for the lead: return false while ink is unsaved to block the update button. */
let canUpdateNow: () => boolean = () => true;
export function setUpdateGuard(fn: () => boolean) {
  canUpdateNow = fn;
}

export function UpdateBanner() {
  const s = usePwa();
  const [dismissed, setDismissed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  if (!s.needRefresh || dismissed) return null;
  return (
    <div className="update-banner" role="status">
      <div><strong>A new version of Helppo Suomi is ready.</strong> Finish what you are writing first — your saved work is kept.</div>
      {blocked && <div className="error-text">Some writing is still saving. Wait for “Saved”, then try again.</div>}
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-primary" onClick={() => {
          if (!canUpdateNow()) return setBlocked(true);
          void applyUpdate?.();
        }}>Update now</button>
        <button type="button" className="btn" onClick={() => setDismissed(true)}>Later</button>
      </div>
    </div>
  );
}

export function OfflineBadge() {
  const s = usePwa();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  if (!online) return <span className="badge badge-warn offline-badge" title="No connection. Lessons and your work stay available if offline setup finished.">Offline</span>;
  if (s.offlineReady) return <span className="badge badge-ok offline-badge" title="The app and lessons are stored on this iPad and work without internet.">Offline ready</span>;
  return null;
}
