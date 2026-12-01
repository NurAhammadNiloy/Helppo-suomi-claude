import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, loadSettings, subscribeSettings, type AppSettings } from '@/storage/settings';
import { examActive, subscribeExamGuard } from '@/learning/examGuard';

export function useSettings(): AppSettings & { loaded: boolean } {
  const [s, setS] = useState<AppSettings & { loaded: boolean }>({ ...DEFAULT_SETTINGS, loaded: false });
  useEffect(() => {
    let alive = true;
    void loadSettings().then((x) => alive && setS({ ...x, loaded: true })).catch(() => alive && setS((p) => ({ ...p, loaded: true })));
    const off = subscribeSettings((x) => setS({ ...x, loaded: true }));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return s;
}

export function useExamActive(): { testId: string } | null {
  const [a, setA] = useState(examActive());
  useEffect(() => {
    setA(examActive());
    return subscribeExamGuard(setA);
  }, []);
  return a;
}

export function useMediaQuery(q: string): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(q).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [q]);
  return m;
}

/** Landscape with enough room for a persistent sidebar / side sheet. */
export function useWideLandscape(): boolean {
  return useMediaQuery('(orientation: landscape) and (min-width: 900px)');
}

/** Height covered by the software keyboard (iPad visualViewport), for keyboard-safe bottom sheets. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    on();
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    return () => {
      vv.removeEventListener('resize', on);
      vv.removeEventListener('scroll', on);
    };
  }, []);
  return inset;
}

/** Bengali translations are hidden unless the learner turns them on in Settings. */
export function useShowBengali(): boolean {
  return !!useSettings().showBengali;
}
