/**
 * Pointer routing + gesture state machine for the ink document view.
 *
 * States: idle | inking | erasing | selecting | moving | panning | pinching
 *
 * - Capture-phase pointer listeners on the page container.
 * - Ink mode: pen (or touch when fingerDrawing, or mouse for desktop development) starts a gesture
 *   on the page under the pointer; the event is stopped so page content does not react, and the
 *   click that follows is suppressed.
 * - Pen-only mode: touch pointers are NOT captured (state 'panning' is informational) → native
 *   finger scroll and taps on content keep working.
 * - Non-passive touchstart/touchmove listener: preventDefault() for `touchType === 'stylus'`
 *   touches in ink mode (stops Safari scrolling while the Pencil writes). It also prevents
 *   default for (a) our own two-finger pinch, (b) an active finger-drawing stroke and (c) palm
 *   touches WHILE a pen gesture is active (so a resting palm cannot scroll the page under the pen).
 * - While a gesture is active, other pointers (palm touches, a second pen) are ignored.
 * - pointercancel → discard the live gesture (no stray line). lostpointercapture without pointerup,
 *   window blur and visibilitychange(hidden) → commit what was really drawn. Nothing can stay stuck.
 * - Points are clamped to the page where the gesture began (strokes never cross pages).
 * - Coordinates: page box getBoundingClientRect() / logical width (never offsetX/offsetY).
 * - Feature detection only: getCoalescedEvents / getPredictedEvents used when present.
 */
import type { EditTool, InkMode } from '@/contracts/ink';
import type { Vec } from '../core/geometry';
import type { PageSample } from '../core/strokeBuilder';
import { safeCoalesced, safePredicted } from './capabilities';
import { clampToPage, clientToPage, type RectLike } from './transform';

export type GestureKind = 'inking' | 'erasing' | 'selecting' | 'moving';
export type PointerGesture = { kind: GestureKind; pointerId: number; pointerType: string; pageId: string };
export type GestureState =
  | { kind: 'idle' }
  | PointerGesture
  | { kind: 'panning'; pointerId: number }
  | { kind: 'pinching' };

export type RouterSettings = { mode: InkMode; tool: EditTool; fingerDrawing: boolean };

export type PageGeometry = { rect: RectLike; width: number; height: number };

export interface InkRouterHost {
  getSettings(): RouterSettings;
  /** Page under a client point (only pages that can currently be edited). */
  pageAt(clientX: number, clientY: number): string | null;
  pageGeometry(pageId: string): PageGeometry | null;
  isInSelection(pageId: string, p: Vec): boolean;
  /** Return false to refuse (e.g. page not loaded yet). */
  begin(kind: GestureKind, pageId: string, sample: PageSample, info: { pointerType: string; scale: number }): boolean;
  move(samples: PageSample[], predicted: PageSample[], info: { scale: number }): void;
  end(commit: boolean): void;
  pinchStart?(centroid: Vec, distance: number): void;
  pinchMove?(centroid: Vec, distance: number): void;
  pinchEnd?(commit: boolean): void;
  onStateChange?(state: GestureState): void;
}

const GESTURE_KINDS: ReadonlySet<string> = new Set(['inking', 'erasing', 'selecting', 'moving']);
export function isPointerGesture(s: GestureState): s is PointerGesture {
  return GESTURE_KINDS.has(s.kind);
}

type TouchWithType = Touch & { touchType?: string };
function isStylus(t: Touch): boolean {
  return (t as TouchWithType).touchType === 'stylus';
}
function fingers(list: TouchList): Touch[] {
  const out: Touch[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t && !isStylus(t)) out.push(t);
  }
  return out;
}
function anyStylus(list: TouchList): boolean {
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t && isStylus(t)) return true;
  }
  return false;
}

export function pinchMetrics(a: { clientX: number; clientY: number }, b: { clientX: number; clientY: number }): { centroid: Vec; distance: number } {
  return {
    centroid: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
    distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  };
}

export class InkPointerRouter {
  state: GestureState = { kind: 'idle' };
  private suppressClickUntil = 0;
  private readonly el: HTMLElement;
  private readonly host: InkRouterHost;
  private readonly now: () => number;

  constructor(el: HTMLElement, host: InkRouterHost, now: () => number = () => performance.now()) {
    this.el = el;
    this.host = host;
    this.now = now;
  }

  attach(): () => void {
    const el = this.el;
    const cap = { capture: true } as const;
    const nonPassive = { capture: true, passive: false } as const;
    el.addEventListener('pointerdown', this.onDown, cap);
    el.addEventListener('pointermove', this.onMove, cap);
    el.addEventListener('pointerup', this.onUp, cap);
    el.addEventListener('pointercancel', this.onCancel, cap);
    el.addEventListener('lostpointercapture', this.onLostCapture, cap);
    el.addEventListener('click', this.onClick, cap);
    el.addEventListener('contextmenu', this.onContextMenu, cap);
    el.addEventListener('touchstart', this.onTouchStart, nonPassive);
    el.addEventListener('touchmove', this.onTouchMove, nonPassive);
    el.addEventListener('touchend', this.onTouchEnd, cap);
    el.addEventListener('touchcancel', this.onTouchEnd, cap);
    // Safety nets (bubble phase): only act if the element never saw the end of the gesture.
    window.addEventListener('pointerup', this.onWindowUp);
    window.addEventListener('pointercancel', this.onWindowCancel);
    window.addEventListener('blur', this.onInterrupt);
    document.addEventListener('visibilitychange', this.onVisibility);
    return () => {
      this.interrupt(true);
      el.removeEventListener('pointerdown', this.onDown, cap);
      el.removeEventListener('pointermove', this.onMove, cap);
      el.removeEventListener('pointerup', this.onUp, cap);
      el.removeEventListener('pointercancel', this.onCancel, cap);
      el.removeEventListener('lostpointercapture', this.onLostCapture, cap);
      el.removeEventListener('click', this.onClick, cap);
      el.removeEventListener('contextmenu', this.onContextMenu, cap);
      el.removeEventListener('touchstart', this.onTouchStart, nonPassive);
      el.removeEventListener('touchmove', this.onTouchMove, nonPassive);
      el.removeEventListener('touchend', this.onTouchEnd, cap);
      el.removeEventListener('touchcancel', this.onTouchEnd, cap);
      window.removeEventListener('pointerup', this.onWindowUp);
      window.removeEventListener('pointercancel', this.onWindowCancel);
      window.removeEventListener('blur', this.onInterrupt);
      document.removeEventListener('visibilitychange', this.onVisibility);
    };
  }

  /** End any live gesture (commit=true keeps what was really drawn). */
  interrupt(commit: boolean): void {
    const s = this.state;
    if (isPointerGesture(s)) this.finish(commit);
    else if (s.kind === 'pinching') {
      this.setState({ kind: 'idle' });
      this.host.pinchEnd?.(commit);
    } else if (s.kind === 'panning') this.setState({ kind: 'idle' });
  }

  // ------------------------------------------------------------------ pointer events

  private onDown = (e: PointerEvent) => {
    const settings = this.host.getSettings();
    const s = this.state;
    if (s.kind === 'pinching') {
      if (e.pointerType === 'touch') e.stopPropagation();
      return;
    }
    if (isPointerGesture(s)) {
      // Palm or second pen while a gesture is active: ignore, keep content from reacting.
      if (e.pointerId !== s.pointerId) {
        e.stopPropagation();
        if (e.pointerType === 'touch') e.preventDefault();
      }
      return;
    }
    if (settings.mode !== 'ink') return;
    const type = e.pointerType || 'mouse';
    if (type === 'mouse' && e.button !== 0) return;
    const draws = type === 'pen' || type === 'mouse' || (type === 'touch' && settings.fingerDrawing);
    if (!draws) {
      if (type === 'touch') this.setState({ kind: 'panning', pointerId: e.pointerId });
      return;
    }
    const pageId = this.host.pageAt(e.clientX, e.clientY);
    if (!pageId) return;
    const geo = this.host.pageGeometry(pageId);
    if (!geo) return;
    const mapped = clientToPage(e.clientX, e.clientY, geo.rect, geo.width);
    const p = clampToPage(mapped, geo.width, geo.height);
    const tool = settings.tool;
    const kind: GestureKind =
      tool === 'lasso'
        ? this.host.isInSelection(pageId, p)
          ? 'moving'
          : 'selecting'
        : tool === 'eraser-stroke' || tool === 'eraser-partial'
          ? 'erasing'
          : 'inking';
    if (!this.host.begin(kind, pageId, toSample(e, p), { pointerType: type, scale: mapped.scale })) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      if (typeof this.el.setPointerCapture === 'function') this.el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already released pointer */
    }
    this.setState({ kind, pointerId: e.pointerId, pointerType: type, pageId });
  };

  private onMove = (e: PointerEvent) => {
    const s = this.state;
    if (!isPointerGesture(s)) return;
    if (e.pointerId !== s.pointerId) {
      e.stopPropagation();
      return;
    }
    e.stopPropagation();
    if (s.pointerType === 'mouse' && e.buttons === 0) {
      // Button released outside the window: treat as up.
      this.finish(true);
      return;
    }
    const geo = this.host.pageGeometry(s.pageId);
    if (!geo) {
      this.finish(false);
      return;
    }
    const events = safeCoalesced(e);
    const list = events.length ? events : [e];
    const samples: PageSample[] = [];
    let scale = 1;
    for (const ev of list) {
      const m = clientToPage(ev.clientX, ev.clientY, geo.rect, geo.width);
      scale = m.scale;
      samples.push(toSample(ev, clampToPage(m, geo.width, geo.height)));
    }
    const predicted = safePredicted(e).map((ev) =>
      toSample(ev, clampToPage(clientToPage(ev.clientX, ev.clientY, geo.rect, geo.width), geo.width, geo.height)),
    );
    this.host.move(samples, predicted, { scale });
  };

  private onUp = (e: PointerEvent) => {
    const s = this.state;
    if (s.kind === 'panning' && e.pointerId === s.pointerId) {
      this.setState({ kind: 'idle' });
      return;
    }
    if (!isPointerGesture(s)) return;
    e.stopPropagation();
    if (e.pointerId !== s.pointerId) return;
    e.preventDefault();
    this.suppressClickUntil = this.now() + 450;
    this.finish(true);
  };

  private onCancel = (e: PointerEvent) => {
    const s = this.state;
    if (s.kind === 'panning' && e.pointerId === s.pointerId) {
      this.setState({ kind: 'idle' });
      return;
    }
    if (!isPointerGesture(s) || e.pointerId !== s.pointerId) return;
    e.stopPropagation();
    this.finish(false);
  };

  private onLostCapture = (e: PointerEvent) => {
    const s = this.state;
    if (isPointerGesture(s) && e.pointerId === s.pointerId) this.finish(true);
  };

  private onWindowUp = (e: PointerEvent) => {
    const s = this.state;
    if (isPointerGesture(s) && e.pointerId === s.pointerId) this.finish(true);
    else if (s.kind === 'panning' && e.pointerId === s.pointerId) this.setState({ kind: 'idle' });
  };

  private onWindowCancel = (e: PointerEvent) => {
    const s = this.state;
    if (isPointerGesture(s) && e.pointerId === s.pointerId) this.finish(false);
    else if (s.kind === 'panning' && e.pointerId === s.pointerId) this.setState({ kind: 'idle' });
  };

  private onClick = (e: MouseEvent) => {
    if (this.now() < this.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      this.suppressClickUntil = 0;
    }
  };

  private onContextMenu = (e: Event) => {
    if (this.host.getSettings().mode === 'ink' || isPointerGesture(this.state)) e.preventDefault();
  };

  private onInterrupt = () => this.interrupt(true);
  private onVisibility = () => {
    if (document.visibilityState === 'hidden') this.interrupt(true);
  };

  // ------------------------------------------------------------------ touch events

  private onTouchStart = (e: TouchEvent) => {
    const settings = this.host.getSettings();
    const s = this.state;
    if (settings.mode === 'ink' && anyStylus(e.changedTouches)) e.preventDefault();
    const f = fingers(e.touches);
    if (f.length >= 2 && s.kind !== 'pinching') {
      if (isPointerGesture(s)) {
        if (s.pointerType !== 'touch') return; // pen active: second finger is palm, ignore
        this.finish(false); // finger stroke turns into a pinch: discard the partial line
      }
      const m = pinchMetrics(f[0]!, f[1]!);
      e.preventDefault();
      this.setState({ kind: 'pinching' });
      this.host.pinchStart?.(m.centroid, m.distance);
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    const s = this.state;
    if (s.kind === 'pinching') {
      e.preventDefault();
      const f = fingers(e.touches);
      if (f.length >= 2) {
        const m = pinchMetrics(f[0]!, f[1]!);
        this.host.pinchMove?.(m.centroid, m.distance);
      }
      return;
    }
    const settings = this.host.getSettings();
    if (settings.mode === 'ink' && anyStylus(e.changedTouches)) {
      e.preventDefault();
      return;
    }
    if (isPointerGesture(s)) e.preventDefault(); // finger-drawing stroke or palm during pen stroke
  };

  private onTouchEnd = (e: TouchEvent) => {
    if (this.state.kind === 'pinching' && fingers(e.touches).length < 2) {
      this.setState({ kind: 'idle' });
      this.host.pinchEnd?.(true);
    }
  };

  // ------------------------------------------------------------------ helpers

  private finish(commit: boolean) {
    const s = this.state;
    if (!isPointerGesture(s)) return;
    this.setState({ kind: 'idle' });
    try {
      if (typeof this.el.hasPointerCapture === 'function' && this.el.hasPointerCapture(s.pointerId)) {
        this.el.releasePointerCapture(s.pointerId);
      }
    } catch {
      /* ignore */
    }
    this.host.end(commit);
  }

  private setState(s: GestureState) {
    this.state = s;
    this.host.onStateChange?.(s);
  }
}

function toSample(e: PointerEvent, p: Vec): PageSample {
  const s: PageSample = { x: p.x, y: p.y, time: e.timeStamp };
  if (typeof e.pressure === 'number') s.pressure = e.pressure;
  if (e.pointerType === 'pen' && typeof e.tiltX === 'number' && typeof e.tiltY === 'number') {
    s.tiltX = e.tiltX;
    s.tiltY = e.tiltY;
  }
  return s;
}
