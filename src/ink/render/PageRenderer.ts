/**
 * Per-page renderer with two canvas layers:
 *  - committed: paper + all saved strokes. Redrawn only when the stroke list changes (an appended
 *    stroke is drawn incrementally) or when the layout scale settles (zoom end / resize).
 *  - active: live stroke preview (incl. predicted points), eraser cursor, lasso path, selection
 *    box and move preview. Redrawn in requestAnimationFrame only when dirty. Its backing store is
 *    allocated lazily and released when another page becomes active (memory).
 * No React involvement: pointer moves never cause React renders.
 */
import type { Stroke } from '@/contracts/ink';
import type { Rect, Vec } from '../core/geometry';
import type { StrokeBuilder } from '../core/strokeBuilder';
import { computeBackingSize, type Backing } from './backing';
import { drawStroke, drawStrokes } from './drawStroke';
import { drawPaper, type Paper } from './paper';

export type Overlay = {
  stroke?: StrokeBuilder | null;
  eraser?: { x: number; y: number; r: number } | null;
  lasso?: Vec[] | null;
  selection?: { bounds: Rect; dx: number; dy: number; strokes?: readonly Stroke[] } | null;
};

const raf: (cb: () => void) => number =
  typeof requestAnimationFrame === 'function'
    ? (cb) => requestAnimationFrame(cb)
    : (cb) => setTimeout(cb, 16) as unknown as number;
const caf: (id: number) => void =
  typeof cancelAnimationFrame === 'function' ? (id) => cancelAnimationFrame(id) : (id) => clearTimeout(id);

function get2d(canvas: HTMLCanvasElement, low = false): CanvasRenderingContext2D | null {
  try {
    return (low ? canvas.getContext('2d', { desynchronized: true }) : canvas.getContext('2d')) as CanvasRenderingContext2D | null;
  } catch {
    return null;
  }
}

export class PageRenderer {
  readonly width: number;
  readonly height: number;
  private paper: Paper;
  private readonly committed: HTMLCanvasElement;
  private readonly active: HTMLCanvasElement;
  private cctx: CanvasRenderingContext2D | null = null;
  private actx: CanvasRenderingContext2D | null = null;
  private strokes: readonly Stroke[] = [];
  private drawn: readonly Stroke[] | null = null;
  private hidden: ReadonlySet<string> | null = null;
  private cssScale = 1;
  private dpr = 1;
  backing: Backing = { width: 1, height: 1, pixelRatio: 1, clamped: false };
  private activeAllocated = false;
  private overlay: Overlay = {};
  private frame: number | null = null;
  private committedDirty = true;
  private activeDirty = false;
  private disposed = false;

  constructor(committed: HTMLCanvasElement, active: HTMLCanvasElement, opts: { width: number; height: number; paper: Paper }) {
    this.committed = committed;
    this.active = active;
    this.width = opts.width;
    this.height = opts.height;
    this.paper = opts.paper;
    this.active.width = 0;
    this.active.height = 0;
  }

  /** Layout settle (mount, zoom end, resize). Re-allocates the committed backing and redraws. */
  setLayout(cssScale: number, dpr: number): void {
    if (this.disposed) return;
    this.cssScale = cssScale;
    this.dpr = dpr;
    this.backing = computeBackingSize(this.width * cssScale, this.height * cssScale, dpr);
    if (this.committed.width !== this.backing.width || this.committed.height !== this.backing.height) {
      this.committed.width = this.backing.width;
      this.committed.height = this.backing.height;
    }
    this.cctx = get2d(this.committed);
    if (this.activeAllocated) this.allocateActive();
    this.committedDirty = true;
    this.renderCommittedNow();
    this.activeDirty = true;
    this.schedule();
  }

  setPaper(paper: Paper): void {
    if (paper === this.paper) return;
    this.paper = paper;
    this.committedDirty = true;
    this.schedule();
  }

  setStrokes(strokes: readonly Stroke[]): void {
    if (this.disposed) return;
    const prev = this.drawn;
    this.strokes = strokes;
    if (prev && !this.committedDirty && !this.hidden && strokes.length > prev.length && this.cctx) {
      let prefix = true;
      for (let i = 0; i < prev.length; i++) {
        if (strokes[i] !== prev[i]) {
          prefix = false;
          break;
        }
      }
      if (prefix) {
        // Incremental append (the common "finished a stroke" case): draw synchronously so there
        // is no blank frame between clearing the live preview and showing the committed stroke.
        this.applyTransform(this.cctx);
        for (let i = prev.length; i < strokes.length; i++) drawStroke(this.cctx, strokes[i]!);
        this.drawn = strokes;
        return;
      }
    }
    if (strokes === prev) return;
    this.committedDirty = true;
    this.schedule();
  }

  setHidden(ids: ReadonlySet<string> | null): void {
    this.hidden = ids && ids.size ? ids : null;
    this.committedDirty = true;
    this.schedule();
  }

  setOverlay(patch: Overlay): void {
    this.overlay = { ...this.overlay, ...patch };
    const wantsActive = !!(this.overlay.stroke || this.overlay.eraser || this.overlay.lasso || this.overlay.selection);
    if (wantsActive && !this.activeAllocated) this.allocateActive();
    this.activeDirty = true;
    this.schedule();
  }

  /** Mark the live overlay dirty (e.g. the active stroke got new points). */
  requestActiveFrame(): void {
    this.activeDirty = true;
    this.schedule();
  }

  clearOverlay(): void {
    this.overlay = {};
    this.activeDirty = true;
    if (this.actx) this.drawActive(); // clear synchronously
    this.activeDirty = false;
  }

  /** Free the active layer memory (another page is being drawn on). Keeps the selection overlay off. */
  releaseActive(): void {
    this.overlay = {};
    this.activeAllocated = false;
    this.actx = null;
    this.active.width = 0;
    this.active.height = 0;
  }

  renderCommittedNow(): void {
    const ctx = this.cctx;
    if (!ctx) {
      this.drawn = this.strokes;
      this.committedDirty = false;
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.committed.width, this.committed.height);
    this.applyTransform(ctx);
    drawPaper(ctx, this.paper, this.width, this.height);
    drawStrokes(ctx, this.strokes, this.hidden);
    this.drawn = this.hidden ? null : this.strokes;
    this.committedDirty = false;
  }

  dispose(): void {
    this.disposed = true;
    if (this.frame !== null) caf(this.frame);
    this.frame = null;
    this.releaseActive();
    // Release backing memory promptly (Safari keeps canvas memory until GC otherwise).
    this.committed.width = 0;
    this.committed.height = 0;
    this.cctx = null;
  }

  // ------------------------------------------------------------------ internals

  private allocateActive() {
    this.active.width = this.backing.width;
    this.active.height = this.backing.height;
    this.actx = get2d(this.active, true);
    this.activeAllocated = true;
  }

  private applyTransform(ctx: CanvasRenderingContext2D) {
    const k = this.backing.width / this.width;
    ctx.setTransform(k, 0, 0, this.backing.height / this.height, 0, 0);
  }

  private schedule() {
    if (this.frame !== null || this.disposed) return;
    this.frame = raf(() => {
      this.frame = null;
      if (this.disposed) return;
      if (this.committedDirty) this.renderCommittedNow();
      if (this.activeDirty) {
        this.activeDirty = false;
        this.drawActive();
      }
    });
  }

  private drawActive() {
    const ctx = this.actx;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.active.width, this.active.height);
    this.applyTransform(ctx);
    const o = this.overlay;
    const px = 1 / Math.max(0.01, this.cssScale); // one CSS px in logical units
    if (o.selection) {
      const { bounds, dx, dy, strokes } = o.selection;
      if (strokes) {
        ctx.save();
        ctx.translate(dx, dy);
        for (const s of strokes) drawStroke(ctx, s);
        ctx.restore();
      }
      ctx.save();
      ctx.strokeStyle = '#2f6fb3';
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([6 * px, 4 * px]);
      ctx.strokeRect(bounds.minX + dx - 4 * px, bounds.minY + dy - 4 * px, bounds.maxX - bounds.minX + 8 * px, bounds.maxY - bounds.minY + 8 * px);
      ctx.restore();
    }
    if (o.lasso && o.lasso.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#2f6fb3';
      ctx.fillStyle = 'rgba(47,111,179,0.06)';
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([5 * px, 4 * px]);
      ctx.beginPath();
      ctx.moveTo(o.lasso[0]!.x, o.lasso[0]!.y);
      for (let i = 1; i < o.lasso.length; i++) ctx.lineTo(o.lasso[i]!.x, o.lasso[i]!.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (o.stroke) {
      const b = o.stroke;
      const pts = b.previewPoints();
      if (pts.length) {
        const pressure = b.hasPressure();
        drawStroke(ctx, { ...b.style, hasPressure: pressure }, pressure ? pts : pts.map((p) => ({ x: p.x, y: p.y, t: p.t })), true);
      }
    }
    if (o.eraser) {
      ctx.save();
      ctx.strokeStyle = 'rgba(60,60,60,0.7)';
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1 * px;
      ctx.beginPath();
      ctx.arc(o.eraser.x, o.eraser.y, o.eraser.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  /** For diagnostics/calibration. */
  get scale(): number {
    return this.cssScale;
  }
  get devicePixelRatio(): number {
    return this.dpr;
  }
}
