/**
 * Builds a Stroke from pointer samples that are ALREADY mapped to logical page units.
 *
 * Rules
 * - Samples with a timestamp older than the last accepted sample are dropped (out-of-order).
 * - Samples closer than MIN_POINT_DISTANCE to the previous accepted point are de-duplicated
 *   (the higher pressure is kept).
 * - `t` is ms since the first sample, monotonic non-decreasing.
 * - Predicted samples are kept separately for preview only; `finish()` never includes them.
 * - Pressure is stored only if the device reported meaningful pressure (see detectMeaningfulPressure).
 */
import type { InkPoint, InkTool, Stroke } from '@/contracts/ink';
import { newStrokeId, type IdGenerator } from './ids';

export const MIN_POINT_DISTANCE = 0.05;

export type PageSample = {
  x: number;
  y: number;
  /** Event timestamp (ms, any monotonic clock — e.g. PointerEvent.timeStamp). */
  time: number;
  pressure?: number;
  tiltX?: number;
  tiltY?: number;
};

export type StrokeStyle = { tool: InkTool; color: string; width: number; opacity: number };

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Safari reports pressure 0.5 for mouse buttons and touches without force, and 0 for hover.
 * Pressure is "meaningful" when:
 *  - pointerType is not 'mouse', and
 *  - at least one non-zero value exists, and
 *  - the values are not all exactly 0.5, and
 *  - for 'pen': the above is enough; for 'touch' (and unknown types): values must also vary (> 0.02).
 */
export function detectMeaningfulPressure(pointerType: string, pressures: readonly number[]): boolean {
  if (pointerType === 'mouse') return false;
  const nonZero = pressures.filter((p) => Number.isFinite(p) && p > 0);
  if (nonZero.length === 0) return false;
  if (nonZero.every((p) => Math.abs(p - 0.5) < 1e-6)) return false;
  if (pointerType === 'pen') return true;
  let min = Infinity;
  let max = -Infinity;
  for (const p of nonZero) {
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return max - min > 0.02;
}

type Internal = InkPoint;

export class StrokeBuilder {
  readonly style: StrokeStyle;
  readonly pointerType: string;
  readonly createdAt: number;
  private readonly pts: Internal[] = [];
  private predictedPts: InkPoint[] = [];
  private startTime: number | null = null;
  private lastTime = -Infinity;
  private pressures: number[] = [];
  private tiltSeen = false;
  /** Bumped on every accepted change: renderer uses it to know when to redraw. */
  version = 0;

  constructor(style: StrokeStyle, pointerType: string, createdAt: number = Date.now()) {
    this.style = style;
    this.pointerType = pointerType;
    this.createdAt = createdAt;
  }

  get pointCount(): number {
    return this.pts.length;
  }

  /** Accepted (real) points. Do not mutate. */
  get points(): readonly InkPoint[] {
    return this.pts;
  }

  /** Real points followed by disposable predicted points, for live preview only. */
  previewPoints(): InkPoint[] {
    return this.predictedPts.length ? [...this.pts, ...this.predictedPts] : this.pts.slice();
  }

  /** Returns true when the sample was accepted as a new point. */
  add(s: PageSample): boolean {
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.time)) return false;
    if (s.time < this.lastTime) return false; // out of order (e.g. coalesced replay)
    if (this.startTime === null) this.startTime = s.time;
    const last = this.pts[this.pts.length - 1];
    const pressure = s.pressure !== undefined && Number.isFinite(s.pressure) ? clamp01(s.pressure) : undefined;
    if (pressure !== undefined) this.pressures.push(pressure);
    if (last) {
      const dx = s.x - last.x;
      const dy = s.y - last.y;
      if (dx * dx + dy * dy < MIN_POINT_DISTANCE * MIN_POINT_DISTANCE) {
        if (pressure !== undefined && (last.pressure === undefined || pressure > last.pressure)) {
          last.pressure = pressure;
          this.version++;
        }
        this.lastTime = s.time;
        return false;
      }
    }
    const t = Math.max(last ? last.t : 0, s.time - this.startTime);
    const p: Internal = { x: s.x, y: s.y, t };
    if (pressure !== undefined) p.pressure = pressure;
    if (s.tiltX !== undefined && s.tiltY !== undefined && Number.isFinite(s.tiltX) && Number.isFinite(s.tiltY)) {
      if (s.tiltX !== 0 || s.tiltY !== 0) this.tiltSeen = true;
      p.tiltX = s.tiltX;
      p.tiltY = s.tiltY;
    }
    this.pts.push(p);
    this.lastTime = s.time;
    this.predictedPts = [];
    this.version++;
    return true;
  }

  /** Replace predicted (disposable) points. Never persisted. */
  setPredicted(samples: readonly PageSample[]): void {
    const last = this.pts[this.pts.length - 1];
    if (!last || this.startTime === null) {
      this.predictedPts = [];
      return;
    }
    const out: InkPoint[] = [];
    let t = last.t;
    for (const s of samples) {
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
      t = Math.max(t, s.time - this.startTime);
      out.push({ x: s.x, y: s.y, t, pressure: last.pressure });
    }
    this.predictedPts = out;
    this.version++;
  }

  /** Whether pressure seen so far is meaningful (used for live preview). */
  hasPressure(): boolean {
    return detectMeaningfulPressure(this.pointerType, this.pressures);
  }

  /** Points as they will be stored (pressure only when meaningful). */
  snapshotPoints(): InkPoint[] {
    const withPressure = this.hasPressure();
    const out: InkPoint[] = [];
    let lastPressure: number | undefined;
    for (const p of this.pts) {
      const q: InkPoint = { x: p.x, y: p.y, t: p.t };
      if (withPressure) {
        // A 0 sample inside a pressure stroke (e.g. first contact) borrows its neighbour.
        let pr = p.pressure;
        if (pr === undefined || pr === 0) pr = lastPressure;
        if (pr !== undefined) {
          q.pressure = pr;
          lastPressure = pr;
        }
      }
      if (this.tiltSeen && p.tiltX !== undefined && p.tiltY !== undefined) {
        q.tiltX = p.tiltX;
        q.tiltY = p.tiltY;
      }
      out.push(q);
    }
    if (withPressure) {
      // Back-fill leading points that had no usable pressure.
      const first = out.find((p) => p.pressure !== undefined)?.pressure;
      for (const p of out) {
        if (p.pressure === undefined && first !== undefined) p.pressure = first;
      }
    }
    return out;
  }

  /** Finalise. Returns null when no point was ever accepted. */
  finish(idGen: IdGenerator = newStrokeId): Stroke | null {
    if (this.pts.length === 0) return null;
    const points = this.snapshotPoints();
    const stroke: Stroke = {
      id: idGen(),
      tool: this.style.tool,
      color: this.style.color,
      width: this.style.width,
      opacity: this.style.opacity,
      points,
      createdAt: this.createdAt,
    };
    if (this.hasPressure()) stroke.hasPressure = true;
    return stroke;
  }
}
