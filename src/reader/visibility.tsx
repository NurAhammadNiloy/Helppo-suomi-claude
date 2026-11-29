/**
 * Hide / reveal state for one lesson (A5). Kept in memory per lesson (survives navigation, not reloads).
 * Masked content keeps its exact slot: the content is rendered with visibility:hidden (+ aria-hidden,
 * user-select:none) and an equally sized cover button sits on top. Layout never reflows.
 * The cover's label never contains the hidden text.
 */
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

export type VisMode = 'both' | 'hide-fi' | 'hide-en';
export type MaskKind = 'fi' | 'en' | 'answer';

export type VisState = {
  mode: VisMode;
  revealAll: boolean;
  revealed: ReadonlySet<string>;
  blockHidden: Readonly<Record<string, { fi?: boolean; en?: boolean }>>;
};

const initial = (): VisState => ({ mode: 'both', revealAll: false, revealed: new Set(), blockHidden: {} });

// ---- module store: lessonId → state ----
const states = new Map<string, VisState>();
const subs = new Map<string, Set<() => void>>();
function getState(lessonId: string): VisState {
  let s = states.get(lessonId);
  if (!s) {
    s = initial();
    states.set(lessonId, s);
  }
  return s;
}
function setState(lessonId: string, fn: (s: VisState) => VisState) {
  states.set(lessonId, fn(getState(lessonId)));
  subs.get(lessonId)?.forEach((f) => f());
}
function subscribe(lessonId: string, f: () => void) {
  let set = subs.get(lessonId);
  if (!set) {
    set = new Set();
    subs.set(lessonId, set);
  }
  set.add(f);
  return () => set!.delete(f);
}

export function isHiddenIn(s: VisState, kind: MaskKind, id: string, blockId?: string): boolean {
  if (s.revealed.has(id)) return false;
  if (kind === 'answer') return true;
  if (s.revealAll) return false;
  if (kind === 'fi' && s.mode === 'hide-fi') return true;
  if (kind === 'en' && s.mode === 'hide-en') return true;
  const b = blockId ? s.blockHidden[blockId] : undefined;
  return !!b?.[kind];
}

export type VisApi = {
  state: VisState;
  isHidden: (kind: MaskKind, id: string, blockId?: string) => boolean;
  setMode: (m: VisMode) => void;
  revealAllNow: () => void;
  reset: () => void;
  reveal: (id: string) => void;
  toggleBlock: (blockId: string, kind: 'fi' | 'en') => void;
};

const Ctx = createContext<VisApi | null>(null);

export function useVisibilityStore(lessonId: string): VisApi {
  const state = useSyncExternalStore(
    useCallback((f) => subscribe(lessonId, f), [lessonId]),
    () => getState(lessonId),
  );
  return useMemo<VisApi>(() => ({
    state,
    isHidden: (kind, id, blockId) => isHiddenIn(state, kind, id, blockId),
    setMode: (mode) => setState(lessonId, (s) => ({ ...s, mode, revealAll: false, revealed: new Set() })),
    revealAllNow: () => setState(lessonId, (s) => ({ ...s, revealAll: true })),
    reset: () => setState(lessonId, (s) => ({ ...s, revealAll: false, revealed: new Set(), blockHidden: {} })),
    reveal: (id) => setState(lessonId, (s) => ({ ...s, revealed: new Set([...s.revealed, id]) })),
    toggleBlock: (blockId, kind) => setState(lessonId, (s) => {
      const cur = s.blockHidden[blockId] ?? {};
      const revealed = new Set([...s.revealed].filter((k) => !k.startsWith(`${blockId}:`)));
      return { ...s, revealed, blockHidden: { ...s.blockHidden, [blockId]: { ...cur, [kind]: !cur[kind] } } };
    }),
  }), [state, lessonId]);
}

export function VisibilityProvider({ api, children }: { api: VisApi; children: ReactNode }) {
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useVisibility(): VisApi | null {
  return useContext(Ctx);
}

/** Test hook. */
export function _resetVisibility() {
  states.clear();
}

const LABELS: Record<MaskKind, { aria: string; short: string }> = {
  fi: { aria: 'Hidden Finnish — tap to reveal', short: 'Finnish' },
  en: { aria: 'Hidden English — tap to reveal', short: 'English' },
  answer: { aria: 'Hidden answer — tap to show', short: 'Show' },
};

type MaskedProps = {
  kind: MaskKind;
  /** Stable id unique within the lesson, conventionally `${blockId}:<path>`. */
  id: string;
  blockId?: string;
  children: ReactNode;
  /** Render as a block element (for block-level children). */
  block?: boolean;
  /** Locked: hidden and not revealable by tapping (e.g. listening transcript before an attempt). */
  locked?: boolean;
  lockedLabel?: string;
  /** Override cover texts (must never contain the hidden content). */
  ariaLabel?: string;
  shortLabel?: string;
  onReveal?: () => void;
};

export function Masked({ kind, id, blockId, children, block, locked, lockedLabel, ariaLabel, shortLabel, onReveal }: MaskedProps) {
  const vis = useVisibility();
  const [localRevealed, setLocalRevealed] = useState(false);
  const hidden = locked ? true : vis ? vis.isHidden(kind, id, blockId) : kind === 'answer' && !localRevealed;
  const Tag = block ? 'div' : 'span';
  const lab = LABELS[kind];
  const reveal = () => {
    if (locked) return;
    if (vis) vis.reveal(id);
    else setLocalRevealed(true);
    onReveal?.();
  };
  return (
    <Tag className="mask-slot" data-mask-id={id} data-masked={hidden ? 'true' : 'false'} style={block ? { display: 'block' } : undefined}>
      <Tag className="mask-content" data-hidden={hidden ? 'true' : 'false'} aria-hidden={hidden ? true : undefined} style={block ? { display: 'block' } : undefined}>
        {children}
      </Tag>
      {hidden && (
        <button
          type="button" className="mask-cover" data-noexcerpt="true"
          aria-label={locked ? (lockedLabel ?? 'Hidden until you answer') : (ariaLabel ?? lab.aria)}
          aria-disabled={locked ? true : undefined}
          onClick={(e) => {
            e.stopPropagation();
            reveal();
          }}
        >
          <span aria-hidden="true">{locked ? 'Hidden' : (shortLabel ?? lab.short)}</span>
        </button>
      )}
    </Tag>
  );
}
