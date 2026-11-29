/**
 * Synthetic routing tests. jsdom has no PointerEvent, so a minimal polyfill is installed here.
 * These prove the state machine and routing rules only — NOT real Apple Pencil behaviour.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentInkController } from '@/ink/controller';
import { InkPointerRouter } from '@/ink/input/router';
import { PageRenderer } from '@/ink/render/PageRenderer';
import { setToolSettings, _resetToolSettingsForTests } from '@/ink/store/toolSettings';
import type { InkPageHandle } from '@/ink/store/pageRegistry';

type PInit = MouseEventInit & {
  pointerId?: number;
  pointerType?: string;
  pressure?: number;
  tiltX?: number;
  tiltY?: number;
  coalesced?: PointerEvent[];
};

class FakePointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  pressure: number;
  tiltX: number;
  tiltY: number;
  private coalesced: PointerEvent[];
  constructor(type: string, init: PInit = {}) {
    super(type, { bubbles: true, cancelable: true, composed: true, ...init });
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'pen';
    this.pressure = init.pressure ?? 0.5;
    this.tiltX = init.tiltX ?? 0;
    this.tiltY = init.tiltY ?? 0;
    this.coalesced = init.coalesced ?? [];
  }
  getCoalescedEvents(): PointerEvent[] {
    return this.coalesced;
  }
}

beforeAll(() => {
  (globalThis as unknown as { PointerEvent: unknown }).PointerEvent = FakePointerEvent;
  // jsdom has no canvas backend; the renderer must cope with a null context.
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

const SCALE = 1.5;
const RECT = { left: 100, top: 50, width: 768 * SCALE, height: 1024 * SCALE };

let seq = 0;
let container: HTMLDivElement;
let box: HTMLDivElement;
let controller: DocumentInkController;
let router: InkPointerRouter;
let detach: () => void;
let handle: InkPageHandle;
let pageId: string;

function rectOf(r: typeof RECT): DOMRect {
  return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
}

function pe(type: string, x: number, y: number, init: PInit = {}) {
  const e = new FakePointerEvent(type, { clientX: RECT.left + x * SCALE, clientY: RECT.top + y * SCALE, buttons: type === 'pointerup' ? 0 : 1, ...init });
  box.dispatchEvent(e);
  return e;
}

function touchEvent(type: string, touches: { clientX: number; clientY: number; touchType?: string }[], changed = touches) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'touches', { value: touches });
  Object.defineProperty(e, 'changedTouches', { value: changed });
  box.dispatchEvent(e);
  return e;
}

beforeEach(async () => {
  _resetToolSettingsForTests();
  setToolSettings({ mode: 'ink', tool: 'pen', fingerDrawing: false });
  pageId = `r:p${++seq}`;
  container = document.createElement('div');
  box = document.createElement('div');
  container.appendChild(box);
  document.body.appendChild(container);
  box.getBoundingClientRect = () => rectOf(RECT);
  controller = new DocumentInkController(`doc-r${seq}`);
  handle = controller.ensurePage({ inkPageId: pageId, width: 768, height: 1024, templateVersion: 1 });
  await handle.load();
  const r = new PageRenderer(document.createElement('canvas'), document.createElement('canvas'), { width: 768, height: 1024, paper: 'none' });
  controller.attachRenderer(pageId, r, box);
  router = new InkPointerRouter(container, controller);
  detach = router.attach();
});

afterEach(async () => {
  detach();
  await handle.flush();
  controller.dispose();
  container.remove();
});

describe('pointer routing', () => {
  it('pen draws a stroke mapped to logical page units and stops propagation', () => {
    const contentSpy = vi.fn();
    box.addEventListener('pointerdown', contentSpy);
    pe('pointerdown', 100, 200, { pressure: 0.3 });
    expect(router.state.kind).toBe('inking');
    pe('pointermove', 110, 205, { pressure: 0.5 });
    pe('pointermove', 120, 210, { pressure: 0.7 });
    pe('pointerup', 120, 210);
    expect(router.state.kind).toBe('idle');
    expect(contentSpy).not.toHaveBeenCalled();
    expect(handle.strokes).toHaveLength(1);
    const s = handle.strokes[0]!;
    expect(s.points[0]!.x).toBeCloseTo(100);
    expect(s.points[0]!.y).toBeCloseTo(200);
    expect(s.points.at(-1)!.x).toBeCloseTo(120);
    expect(s.hasPressure).toBe(true);
    expect(controller.history.canUndo).toBe(true);
  });

  it('consumes coalesced events', () => {
    pe('pointerdown', 10, 10);
    const sub = [1, 2, 3, 4].map((i) => new FakePointerEvent('pointermove', { clientX: RECT.left + (10 + i * 2) * SCALE, clientY: RECT.top + 10 * SCALE }));
    pe('pointermove', 18, 10, { coalesced: sub as unknown as PointerEvent[] });
    pe('pointerup', 18, 10);
    expect(handle.strokes[0]!.points.length).toBe(5);
  });

  it('a tap with no movement produces a visible 1-point dot', () => {
    pe('pointerdown', 300, 300);
    pe('pointerup', 300, 300);
    expect(handle.strokes).toHaveLength(1);
    expect(handle.strokes[0]!.points).toHaveLength(1);
  });

  it('touch is ignored for ink in pen-only mode (native scroll/taps still reach content)', () => {
    const contentSpy = vi.fn();
    box.addEventListener('pointerdown', contentSpy);
    pe('pointerdown', 100, 100, { pointerType: 'touch', pointerId: 5 });
    expect(router.state.kind).toBe('panning');
    pe('pointermove', 150, 150, { pointerType: 'touch', pointerId: 5 });
    pe('pointerup', 150, 150, { pointerType: 'touch', pointerId: 5 });
    expect(contentSpy).toHaveBeenCalledTimes(1);
    expect(handle.strokes).toHaveLength(0);
    expect(router.state.kind).toBe('idle');
  });

  it('touch draws when finger drawing is on', () => {
    setToolSettings({ fingerDrawing: true });
    pe('pointerdown', 100, 100, { pointerType: 'touch', pointerId: 7 });
    pe('pointermove', 140, 100, { pointerType: 'touch', pointerId: 7 });
    pe('pointerup', 140, 100, { pointerType: 'touch', pointerId: 7 });
    expect(handle.strokes).toHaveLength(1);
  });

  it('read mode never inks; events reach content', () => {
    setToolSettings({ mode: 'read' });
    const contentSpy = vi.fn();
    box.addEventListener('pointerdown', contentSpy);
    pe('pointerdown', 100, 100);
    pe('pointerup', 100, 100);
    expect(contentSpy).toHaveBeenCalled();
    expect(handle.strokes).toHaveLength(0);
  });

  it('pointercancel mid-stroke discards the live stroke and leaves no stuck state', () => {
    pe('pointerdown', 100, 100);
    pe('pointermove', 200, 100);
    pe('pointercancel', 200, 100);
    expect(router.state.kind).toBe('idle');
    expect(controller.activeGesture).toBeNull();
    expect(handle.strokes).toHaveLength(0);
    // the next stroke works normally
    pe('pointerdown', 100, 300);
    pe('pointermove', 150, 300);
    pe('pointerup', 150, 300);
    expect(handle.strokes).toHaveLength(1);
  });

  it('window blur / visibility hidden commits what was drawn without stuck state', () => {
    pe('pointerdown', 100, 100);
    pe('pointermove', 180, 100);
    window.dispatchEvent(new Event('blur'));
    expect(router.state.kind).toBe('idle');
    expect(handle.strokes).toHaveLength(1);
    pe('pointermove', 300, 300); // stray move after interruption: ignored
    expect(handle.strokes).toHaveLength(1);
  });

  it('a second pen pointer and palm touches are ignored while a stroke is active', () => {
    pe('pointerdown', 100, 100, { pointerId: 1 });
    const palm = pe('pointerdown', 400, 600, { pointerType: 'touch', pointerId: 9 });
    expect(palm.defaultPrevented).toBe(true);
    pe('pointerdown', 50, 50, { pointerId: 2 });
    pe('pointermove', 60, 60, { pointerId: 2 });
    pe('pointerup', 60, 60, { pointerId: 2 });
    expect(router.state.kind).toBe('inking');
    pe('pointermove', 150, 100, { pointerId: 1 });
    pe('pointerup', 150, 100, { pointerId: 1 });
    expect(handle.strokes).toHaveLength(1);
    expect(handle.strokes[0]!.points.every((p) => p.x >= 100)).toBe(true);
  });

  it('clamps points to the page where the stroke began', () => {
    pe('pointerdown', 700, 1000);
    pe('pointermove', 900, 1300);
    pe('pointerup', 900, 1300);
    const last = handle.strokes[0]!.points.at(-1)!;
    expect(last.x).toBe(768);
    expect(last.y).toBe(1024);
  });

  it('suppresses the click that follows an ink gesture', () => {
    const clickSpy = vi.fn();
    box.addEventListener('click', clickSpy);
    pe('pointerdown', 10, 10);
    pe('pointerup', 10, 10);
    box.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('stylus touchmove is preventDefault-ed in ink mode only; finger touchmove is not', () => {
    expect(touchEvent('touchmove', [{ clientX: 1, clientY: 1, touchType: 'stylus' }]).defaultPrevented).toBe(true);
    expect(touchEvent('touchmove', [{ clientX: 1, clientY: 1, touchType: 'direct' }]).defaultPrevented).toBe(false);
    setToolSettings({ mode: 'read' });
    expect(touchEvent('touchmove', [{ clientX: 1, clientY: 1, touchType: 'stylus' }]).defaultPrevented).toBe(false);
  });

  it('two fingers start a pinch (default prevented), ending returns to idle', () => {
    const pinchStart = vi.fn();
    const pinchEnd = vi.fn();
    const r2 = new InkPointerRouter(container, {
      getSettings: () => controller.getSettings(),
      pageAt: () => null,
      pageGeometry: () => null,
      isInSelection: () => false,
      begin: () => false,
      move: () => undefined,
      end: () => undefined,
      pinchStart,
      pinchMove: vi.fn(),
      pinchEnd,
    });
    detach();
    detach = r2.attach();
    const t = [
      { clientX: 100, clientY: 100, touchType: 'direct' },
      { clientX: 200, clientY: 200, touchType: 'direct' },
    ];
    expect(touchEvent('touchstart', t).defaultPrevented).toBe(true);
    expect(r2.state.kind).toBe('pinching');
    expect(pinchStart).toHaveBeenCalled();
    expect(touchEvent('touchmove', t).defaultPrevented).toBe(true);
    touchEvent('touchend', [t[0]!], [t[1]!]);
    expect(r2.state.kind).toBe('idle');
    expect(pinchEnd).toHaveBeenCalledWith(true);
  });
});

describe('controller edits through routing', () => {
  it('whole-stroke eraser, partial eraser, undo restores exactly, redo', () => {
    pe('pointerdown', 100, 100);
    for (let x = 105; x <= 300; x += 5) pe('pointermove', x, 100);
    pe('pointerup', 300, 100);
    const original = handle.strokes[0]!;
    setToolSettings({ tool: 'eraser-partial', eraserSize: 12 });
    pe('pointerdown', 200, 60);
    pe('pointermove', 200, 140);
    pe('pointerup', 200, 140);
    expect(handle.strokes).toHaveLength(2);
    expect(handle.strokes.some((s) => s.id === original.id)).toBe(false);
    controller.undo();
    expect(handle.strokes).toEqual([original]);
    expect(handle.strokes[0]).toBe(original);
    controller.redo();
    expect(handle.strokes).toHaveLength(2);
    setToolSettings({ tool: 'eraser-stroke' });
    pe('pointerdown', 150, 100);
    pe('pointerup', 150, 100);
    expect(handle.strokes).toHaveLength(1);
  });

  it('lasso select → move (one undo) → copy (unique ids) → delete', () => {
    pe('pointerdown', 100, 100);
    pe('pointermove', 140, 100);
    pe('pointerup', 140, 100);
    pe('pointerdown', 100, 400);
    pe('pointermove', 140, 400);
    pe('pointerup', 140, 400);
    setToolSettings({ tool: 'lasso' });
    // lasso around the first stroke only
    pe('pointerdown', 80, 80);
    pe('pointermove', 180, 80);
    pe('pointermove', 180, 130);
    pe('pointermove', 80, 130);
    pe('pointerup', 80, 120);
    expect(controller.getSelection()?.ids).toEqual([handle.strokes[0]!.id]);
    const beforeMove = handle.strokes.slice();
    // drag inside the selection → move
    pe('pointerdown', 120, 100);
    expect(router.state.kind).toBe('moving');
    pe('pointermove', 170, 150);
    pe('pointerup', 170, 150);
    expect(handle.strokes[0]!.id).toBe(beforeMove[0]!.id);
    expect(handle.strokes[0]!.points[0]!.x).toBeCloseTo(150);
    expect(handle.strokes[1]).toBe(beforeMove[1]);
    controller.undo();
    expect(handle.strokes).toEqual(beforeMove);
    controller.redo();
    controller.setSelection(pageId, [handle.strokes[0]!.id]);
    controller.copySelection();
    expect(handle.strokes).toHaveLength(3);
    expect(new Set(handle.strokes.map((s) => s.id)).size).toBe(3);
    controller.deleteSelection(); // deletes the copy (selection moved to the copy)
    expect(handle.strokes).toHaveLength(2);
    controller.undo();
    expect(handle.strokes).toHaveLength(3);
  });

  it('clear page is undoable', () => {
    pe('pointerdown', 100, 100);
    pe('pointermove', 140, 100);
    pe('pointerup', 140, 100);
    controller.currentPageId = pageId;
    controller.clearPage();
    expect(handle.strokes).toHaveLength(0);
    controller.undo();
    expect(handle.strokes).toHaveLength(1);
  });
});
