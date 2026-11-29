/**
 * DocumentInkController: the non-React brain of one InkDocumentView.
 * Owns page handles, renderers of mounted pages, the undo/redo history and the lasso selection,
 * and implements the router host (gesture → model edits). Pointer moves only touch the active
 * renderer layer; React is notified only for coarse state (undo/redo availability, selection).
 */
import type { Stroke } from '@/contracts/ink';
import {
  clampTranslation,
  copyStrokes,
  deleteStrokes,
  diffStrokes,
  applyChange,
  erasePartial,
  eraseWhole,
  selectByLasso,
  selectionBounds,
  translateStrokes,
} from './core/edits';
import { rectContains, type Rect, type Vec } from './core/geometry';
import { InkHistory, type PageChange } from './core/history';
import { StrokeBuilder, type PageSample } from './core/strokeBuilder';
import type { GestureKind, GestureState, InkRouterHost, PageGeometry, RouterSettings } from './input/router';
import type { PageRenderer } from './render/PageRenderer';
import { acquireInkPage, releaseInkPage, type InkPageHandle, type InkPageSpecLite } from './store/pageRegistry';
import { getToolSettings, isInkTool, styleFor } from './store/toolSettings';

export type InkViewState = {
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  selectionCount: number;
  gesture: GestureState['kind'];
};

type Selection = { pageId: string; ids: Set<string> };

type Active =
  | { kind: 'inking'; pageId: string; builder: StrokeBuilder }
  | { kind: 'erasing'; pageId: string; before: readonly Stroke[]; last: Vec; radius: number; partial: boolean }
  | { kind: 'selecting'; pageId: string; path: Vec[] }
  | { kind: 'moving'; pageId: string; start: Vec; dx: number; dy: number; bounds: Rect; strokes: Stroke[] };

/** Copy offset for lasso copy (logical units). */
export const COPY_OFFSET = 24;

export class DocumentInkController implements InkRouterHost {
  readonly documentId: string;
  readonly history = new InkHistory();
  private handles = new Map<string, InkPageHandle>();
  private handleUnsubs = new Map<string, () => void>();
  private renderers = new Map<string, PageRenderer>();
  private boxes = new Map<string, HTMLElement>();
  private selection: Selection | null = null;
  private active: Active | null = null;
  private activeRendererPage: string | null = null;
  private gesture: GestureState['kind'] = 'idle';
  private listeners = new Set<() => void>();
  private state: InkViewState;
  private settingsOverride: Partial<RouterSettings> = {};
  private disposed = false;
  /** Page the user is looking at (for "clear page"). */
  currentPageId: string | null = null;
  /** Called when a page handle finished loading (revision notice etc.). */
  onPageLoaded?: (pageId: string, handle: InkPageHandle) => void;

  constructor(documentId: string) {
    this.documentId = documentId;
    this.state = this.computeState();
    this.history.subscribe(() => this.emit());
  }

  // ------------------------------------------------------------------ pages

  /** Acquire + load a page model (kept until dispose so undo works after scrolling away). */
  ensurePage(spec: Omit<InkPageSpecLite, 'documentId'>): InkPageHandle {
    let h = this.handles.get(spec.inkPageId);
    if (!h) {
      h = acquireInkPage({ ...spec, documentId: this.documentId });
      this.handles.set(spec.inkPageId, h);
      const handle = h;
      let lastVersion = -1;
      this.handleUnsubs.set(
        spec.inkPageId,
        h.subscribe(() => {
          if (handle.version !== lastVersion) {
            lastVersion = handle.version;
            this.renderers.get(handle.id)?.setStrokes(handle.strokes);
          }
        }),
      );
      h.load().then(
        () => {
          if (!this.disposed) this.onPageLoaded?.(handle.id, handle);
        },
        () => undefined,
      );
    }
    return h;
  }

  getHandle(pageId: string): InkPageHandle | undefined {
    return this.handles.get(pageId);
  }

  attachRenderer(pageId: string, renderer: PageRenderer, box: HTMLElement): void {
    this.renderers.set(pageId, renderer);
    this.boxes.set(pageId, box);
    const h = this.handles.get(pageId);
    if (h) renderer.setStrokes(h.strokes);
    if (this.selection?.pageId === pageId) this.showSelection();
  }

  detachRenderer(pageId: string, renderer: PageRenderer): void {
    if (this.active?.pageId === pageId) this.end(true);
    if (this.renderers.get(pageId) === renderer) {
      this.renderers.delete(pageId);
      this.boxes.delete(pageId);
    }
    if (this.activeRendererPage === pageId) this.activeRendererPage = null;
    renderer.dispose();
    void this.handles.get(pageId)?.flush(); // flush pending edits before eviction
  }

  /** Release page models no longer in the document (e.g. a notebook page was deleted). */
  prunePages(keep: ReadonlySet<string>): void {
    for (const id of [...this.handles.keys()]) {
      if (!keep.has(id) && !this.renderers.has(id)) {
        this.handleUnsubs.get(id)?.();
        this.handleUnsubs.delete(id);
        this.handles.delete(id);
        releaseInkPage(id);
        if (this.selection?.pageId === id) this.selection = null;
      }
    }
  }

  private disposeTimer: ReturnType<typeof setTimeout> | null = null;

  scheduleDispose(): void {
    if (this.disposeTimer) clearTimeout(this.disposeTimer);
    this.disposeTimer = setTimeout(() => {
      this.disposeTimer = null;
      this.dispose();
    }, 0);
  }

  cancelDispose(): void {
    if (this.disposeTimer) clearTimeout(this.disposeTimer);
    this.disposeTimer = null;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) return;
    if (this.active) this.end(true);
    this.disposed = true;
    for (const [id, r] of this.renderers) {
      r.dispose();
      this.renderers.delete(id);
    }
    for (const u of this.handleUnsubs.values()) u();
    this.handleUnsubs.clear();
    for (const id of this.handles.keys()) releaseInkPage(id); // release flushes pending writes
    this.handles.clear();
    this.listeners.clear();
  }

  // ------------------------------------------------------------------ view state

  getState(): InkViewState {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private computeState(): InkViewState {
    return {
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      hasSelection: !!this.selection && this.selection.ids.size > 0,
      selectionCount: this.selection?.ids.size ?? 0,
      gesture: this.gesture,
    };
  }

  private emit() {
    const next = this.computeState();
    const s = this.state;
    if (
      next.canUndo === s.canUndo &&
      next.canRedo === s.canRedo &&
      next.hasSelection === s.hasSelection &&
      next.selectionCount === s.selectionCount &&
      next.gesture === s.gesture
    )
      return;
    this.state = next;
    for (const l of this.listeners) l();
  }

  setSettingsOverride(o: Partial<RouterSettings>): void {
    this.settingsOverride = o;
  }

  // ------------------------------------------------------------------ edits

  /** Commit an edit as ONE undoable transaction and persist. */
  commit(pageId: string, before: readonly Stroke[], after: readonly Stroke[], label: string): boolean {
    const h = this.handles.get(pageId);
    if (!h || !h.loaded) return false;
    const change = diffStrokes(before, after);
    if (!change.added.length && !change.removed.length) {
      if (h.strokes !== before) h.setStrokes(before, false);
      return false;
    }
    h.setStrokes(after as Stroke[]);
    this.history.push({ label, changes: [{ pageId, change }] });
    return true;
  }

  private applyChanges(changes: PageChange[]): void {
    for (const c of changes) {
      const h = this.handles.get(c.pageId);
      if (!h || !h.loaded) continue;
      h.setStrokes(applyChange(h.strokes, c.change));
    }
  }

  undo(): boolean {
    if (this.active) return false;
    const changes = this.history.undo();
    if (!changes) return false;
    this.clearSelection();
    this.applyChanges(changes);
    return true;
  }

  redo(): boolean {
    if (this.active) return false;
    const changes = this.history.redo();
    if (!changes) return false;
    this.clearSelection();
    this.applyChanges(changes);
    return true;
  }

  clearPage(pageId: string | null = this.currentPageId): boolean {
    if (!pageId) return false;
    const h = this.handles.get(pageId);
    if (!h || !h.loaded || !h.strokes.length) return false;
    if (this.selection?.pageId === pageId) this.clearSelection();
    return this.commit(pageId, h.strokes, [], 'Clear page');
  }

  // ------------------------------------------------------------------ selection

  getSelection(): { pageId: string; ids: string[] } | null {
    return this.selection ? { pageId: this.selection.pageId, ids: [...this.selection.ids] } : null;
  }

  setSelection(pageId: string, ids: string[]): void {
    this.selection = ids.length ? { pageId, ids: new Set(ids) } : null;
    this.showSelection();
    this.emit();
  }

  clearSelection(): void {
    if (!this.selection) return;
    const pageId = this.selection.pageId;
    this.selection = null;
    this.renderers.get(pageId)?.setOverlay({ selection: null });
    this.emit();
  }

  deleteSelection(): boolean {
    const sel = this.selection;
    if (!sel) return false;
    const h = this.handles.get(sel.pageId);
    if (!h) return false;
    this.clearSelection();
    return this.commit(sel.pageId, h.strokes, deleteStrokes(h.strokes, sel.ids), 'Delete selection');
  }

  copySelection(): boolean {
    const sel = this.selection;
    if (!sel) return false;
    const h = this.handles.get(sel.pageId);
    if (!h) return false;
    const b = selectionBounds(h.strokes, sel.ids);
    if (!b) return false;
    const t = clampTranslation(b, COPY_OFFSET, COPY_OFFSET, h.spec.width, h.spec.height);
    const { strokes, newIds } = copyStrokes(h.strokes, sel.ids, t.x, t.y);
    const ok = this.commit(sel.pageId, h.strokes, strokes, 'Copy selection');
    if (ok) this.setSelection(sel.pageId, newIds);
    return ok;
  }

  private showSelection() {
    const sel = this.selection;
    if (!sel) return;
    const h = this.handles.get(sel.pageId);
    const r = this.renderers.get(sel.pageId);
    if (!h || !r) return;
    const bounds = selectionBounds(h.strokes, sel.ids);
    if (!bounds) {
      this.selection = null;
      r.setOverlay({ selection: null });
      return;
    }
    this.activateRenderer(sel.pageId);
    r.setOverlay({ selection: { bounds, dx: 0, dy: 0 } });
  }

  // ------------------------------------------------------------------ router host

  getSettings(): RouterSettings {
    const s = getToolSettings();
    return { mode: this.settingsOverride.mode ?? s.mode, tool: s.tool, fingerDrawing: s.fingerDrawing };
  }

  pageAt(clientX: number, clientY: number): string | null {
    for (const [id, box] of this.boxes) {
      const r = box.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const h = this.handles.get(id);
        if (h?.loaded) return id;
      }
    }
    return null;
  }

  pageGeometry(pageId: string): PageGeometry | null {
    const box = this.boxes.get(pageId);
    const h = this.handles.get(pageId);
    if (!box || !h) return null;
    const r = box.getBoundingClientRect();
    return { rect: { left: r.left, top: r.top, width: r.width, height: r.height }, width: h.spec.width, height: h.spec.height };
  }

  isInSelection(pageId: string, p: Vec): boolean {
    const sel = this.selection;
    if (!sel || sel.pageId !== pageId) return false;
    const h = this.handles.get(pageId);
    if (!h) return false;
    const b = selectionBounds(h.strokes, sel.ids);
    if (!b) return false;
    const pad = 8;
    return rectContains({ minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }, p);
  }

  private activateRenderer(pageId: string) {
    if (this.activeRendererPage && this.activeRendererPage !== pageId) {
      const prev = this.renderers.get(this.activeRendererPage);
      prev?.releaseActive();
      if (this.selection && this.selection.pageId === this.activeRendererPage) {
        this.selection = null;
        this.emit();
      }
    }
    this.activeRendererPage = pageId;
  }

  begin(kind: GestureKind, pageId: string, sample: PageSample, info: { pointerType: string; scale: number }): boolean {
    if (this.disposed || this.active) return false;
    const h = this.handles.get(pageId);
    const r = this.renderers.get(pageId);
    if (!h || !h.loaded || !r) return false;
    const settings = getToolSettings();
    const p = { x: sample.x, y: sample.y };
    if (kind !== 'moving' && kind !== 'selecting') this.clearSelection();
    this.activateRenderer(pageId);
    switch (kind) {
      case 'inking': {
        const tool = isInkTool(settings.tool) ? settings.tool : 'pen';
        const builder = new StrokeBuilder(styleFor(settings, tool), info.pointerType);
        builder.add(sample);
        this.active = { kind, pageId, builder };
        r.setOverlay({ stroke: builder });
        break;
      }
      case 'erasing': {
        const radius = Math.max(1, settings.eraserSize / 2 / Math.max(0.05, info.scale));
        this.active = { kind, pageId, before: h.strokes, last: p, radius, partial: settings.tool === 'eraser-partial' };
        this.eraseTo(p);
        break;
      }
      case 'selecting': {
        this.clearSelection();
        this.active = { kind, pageId, path: [p] };
        r.setOverlay({ lasso: [p] });
        break;
      }
      case 'moving': {
        const sel = this.selection;
        if (!sel || sel.pageId !== pageId) return false;
        const bounds = selectionBounds(h.strokes, sel.ids);
        if (!bounds) return false;
        const strokes = h.strokes.filter((s) => sel.ids.has(s.id));
        this.active = { kind, pageId, start: p, dx: 0, dy: 0, bounds, strokes };
        r.setHidden(sel.ids);
        r.setOverlay({ selection: { bounds, dx: 0, dy: 0, strokes } });
        break;
      }
    }
    this.gesture = kind;
    this.emit();
    return true;
  }

  move(samples: PageSample[], predicted: PageSample[]): void {
    const a = this.active;
    if (!a) return;
    const r = this.renderers.get(a.pageId);
    switch (a.kind) {
      case 'inking': {
        for (const s of samples) a.builder.add(s);
        a.builder.setPredicted(predicted);
        r?.requestActiveFrame();
        break;
      }
      case 'erasing': {
        for (const s of samples) this.eraseTo({ x: s.x, y: s.y });
        break;
      }
      case 'selecting': {
        for (const s of samples) {
          const last = a.path[a.path.length - 1]!;
          if (Math.hypot(s.x - last.x, s.y - last.y) >= 1) a.path.push({ x: s.x, y: s.y });
        }
        r?.setOverlay({ lasso: a.path });
        break;
      }
      case 'moving': {
        const s = samples[samples.length - 1];
        if (!s) break;
        const h = this.handles.get(a.pageId);
        if (!h) break;
        const t = clampTranslation(a.bounds, s.x - a.start.x, s.y - a.start.y, h.spec.width, h.spec.height);
        a.dx = t.x;
        a.dy = t.y;
        r?.setOverlay({ selection: { bounds: a.bounds, dx: a.dx, dy: a.dy, strokes: a.strokes } });
        break;
      }
    }
  }

  private eraseTo(p: Vec) {
    const a = this.active;
    if (!a || a.kind !== 'erasing') return;
    const h = this.handles.get(a.pageId);
    if (!h) return;
    const next = a.partial ? erasePartial(h.strokes, a.last, p, a.radius) : eraseWhole(h.strokes, a.last, p, a.radius);
    a.last = p;
    if (next !== h.strokes) h.setStrokes(next, false); // live; persisted at gesture end
    this.renderers.get(a.pageId)?.setOverlay({ eraser: { x: p.x, y: p.y, r: a.radius } });
  }

  end(commit: boolean): void {
    const a = this.active;
    if (!a) return;
    this.active = null;
    const h = this.handles.get(a.pageId);
    const r = this.renderers.get(a.pageId);
    switch (a.kind) {
      case 'inking': {
        const stroke = commit ? a.builder.finish() : null;
        if (stroke && h) this.commit(a.pageId, h.strokes, [...h.strokes, stroke], 'Draw');
        r?.setOverlay({ stroke: null });
        r?.clearOverlay();
        break;
      }
      case 'erasing': {
        if (h) {
          if (commit) this.commit(a.pageId, a.before, h.strokes, a.partial ? 'Erase part' : 'Erase');
          else if (h.strokes !== a.before) h.setStrokes(a.before, false); // cancelled: restore exactly
        }
        r?.setOverlay({ eraser: null });
        r?.clearOverlay();
        break;
      }
      case 'selecting': {
        r?.setOverlay({ lasso: null });
        r?.clearOverlay();
        if (commit && h && a.path.length >= 3) {
          const ids = selectByLasso(h.strokes, a.path);
          this.setSelection(a.pageId, ids);
        }
        break;
      }
      case 'moving': {
        r?.setHidden(null);
        const sel = this.selection;
        if (commit && h && sel && (a.dx !== 0 || a.dy !== 0)) {
          this.commit(a.pageId, h.strokes, translateStrokes(h.strokes, sel.ids, a.dx, a.dy), 'Move selection');
        }
        this.showSelection();
        break;
      }
    }
    this.gesture = 'idle';
    this.emit();
  }

  onStateChange(state: GestureState): void {
    this.gesture = state.kind;
    this.emit();
  }

  /** Live stroke being drawn (diagnostics/tests). */
  get activeGesture(): Active['kind'] | null {
    return this.active?.kind ?? null;
  }
}
