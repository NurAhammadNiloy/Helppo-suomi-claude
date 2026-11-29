/**
 * Minimal hash router (A5). Hash routes survive refresh and work with the PWA navigateFallback.
 *   #/today · #/book · #/book/<lessonId>[/<pageId>] · #/print/<lessonId> · #/notebook
 *   #/review[/mistakes|/progress] · #/tests[/<unitId>] · #/settings
 */
import { useEffect, useState } from 'react';

export type Route =
  | { name: 'today' }
  | { name: 'book'; lessonId?: string; pageId?: string }
  | { name: 'print'; lessonId: string }
  | { name: 'notebook' }
  | { name: 'review'; tab: 'due' | 'mistakes' | 'progress' | 'saved' }
  | { name: 'tests'; unitId?: string }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  switch (parts[0]) {
    case 'book': return { name: 'book', lessonId: parts[1], pageId: parts[2] };
    case 'print': return parts[1] ? { name: 'print', lessonId: parts[1] } : { name: 'book' };
    case 'notebook': return { name: 'notebook' };
    case 'review': return { name: 'review', tab: parts[1] === 'mistakes' ? 'mistakes' : parts[1] === 'progress' ? 'progress' : parts[1] === 'saved' ? 'saved' : 'due' };
    case 'tests': return { name: 'tests', unitId: parts[1] };
    case 'settings': return { name: 'settings' };
    default: return { name: 'today' };
  }
}

export function routeToHash(r: Route): string {
  switch (r.name) {
    case 'today': return '#/today';
    case 'book': return `#/book${r.lessonId ? `/${encodeURIComponent(r.lessonId)}` : ''}${r.lessonId && r.pageId ? `/${encodeURIComponent(r.pageId)}` : ''}`;
    case 'print': return `#/print/${encodeURIComponent(r.lessonId)}`;
    case 'notebook': return '#/notebook';
    case 'review': return r.tab === 'due' ? '#/review' : `#/review/${r.tab}`;
    case 'tests': return `#/tests${r.unitId ? `/${encodeURIComponent(r.unitId)}` : ''}`;
    case 'settings': return '#/settings';
  }
}

type Listener = (r: Route) => void;
const listeners = new Set<Listener>();
const beforeLeave = new Set<() => void>();

/** Register work to run before every route change (e.g. cancel speech, flush ink). */
export function onBeforeRouteChange(fn: () => void): () => void {
  beforeLeave.add(fn);
  return () => beforeLeave.delete(fn);
}

let wired = false;
function wire() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener('hashchange', () => {
    beforeLeave.forEach((f) => f());
    const r = parseHash(window.location.hash);
    listeners.forEach((l) => l(r));
  });
}

export function navigate(r: Route, opts: { replace?: boolean } = {}): void {
  const h = routeToHash(r);
  if (window.location.hash === h) return;
  if (opts.replace) {
    beforeLeave.forEach((f) => f());
    window.history.replaceState(null, '', h);
    listeners.forEach((l) => l(r));
  } else {
    window.location.hash = h;
  }
}

export function useRoute(): Route {
  wire();
  const [r, setR] = useState<Route>(() => parseHash(typeof window === 'undefined' ? '' : window.location.hash));
  useEffect(() => {
    const l: Listener = (x) => setR(x);
    listeners.add(l);
    setR(parseHash(window.location.hash));
    return () => {
      listeners.delete(l);
    };
  }, []);
  return r;
}

export function href(r: Route): string {
  return routeToHash(r);
}
