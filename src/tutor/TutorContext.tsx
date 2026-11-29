import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { HelpAnchor, TutorAction } from '@/contracts/help';
import { examActive } from '@/learning/examGuard';
import { TutorSheet } from './TutorSheet';

type Api = {
  /** Open the teacher for an anchor. Refuses (returns false) while an exam is unsubmitted. */
  openTutor: (anchor: HelpAnchor, firstAction?: TutorAction) => boolean;
  close: () => void;
  openAnchor: HelpAnchor | null;
};

const Ctx = createContext<Api | null>(null);

export function TutorProviderUI({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ anchor: HelpAnchor; first?: TutorAction; returnFocus: Element | null } | null>(null);
  const openTutor = useCallback((anchor: HelpAnchor, first?: TutorAction) => {
    if (examActive()) return false;
    setState({ anchor, first, returnFocus: typeof document !== 'undefined' ? document.activeElement : null });
    return true;
  }, []);
  const close = useCallback(() => {
    setState((s) => {
      const el = s?.returnFocus as HTMLElement | null;
      if (el?.focus) setTimeout(() => el.focus(), 0);
      return null;
    });
  }, []);
  // The sheet belongs to the lesson it was opened from: close it when the learner navigates elsewhere.
  useEffect(() => {
    if (!state) return;
    const lessonHash = `#/book/${state.anchor.lessonId}`;
    const onHash = () => { if (!window.location.hash.startsWith(lessonHash)) setState(null); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [state]);
  const api = useMemo(() => ({ openTutor, close, openAnchor: state?.anchor ?? null }), [openTutor, close, state]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {state && <TutorSheet key={`${state.anchor.blockId}|${state.anchor.excerpt}`} anchor={state.anchor} firstAction={state.first} onClose={close} />}
    </Ctx.Provider>
  );
}

export function useTutor(): Api {
  const c = useContext(Ctx);
  if (!c) return { openTutor: () => false, close: () => undefined, openAnchor: null };
  return c;
}
