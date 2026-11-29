/**
 * Stroke outline geometry (pure). Renderers turn these into canvas paths.
 *
 * - pen / pencil: filled polygon from perfect-freehand. Thinning only when the device reported
 *   meaningful pressure; otherwise a fixed-width monoline (predictable fallback).
 *   Low streamline (0.3) and moderate smoothing (0.5) keep letter shapes (ä dots, corners) intact.
 * - highlighter: a centre-line polyline stroked ONCE with round joins, so the same stroke never
 *   darkens where it overlaps itself.
 * - dots: a tap with (almost) no movement is drawn as a filled circle so it is always visible.
 */
import { getStroke, type StrokeOptions } from 'perfect-freehand';
import type { InkPoint, Stroke } from '@/contracts/ink';

/** All points within this distance of the first point → stroke is a dot. */
export const DOT_THRESHOLD = 0.75;

export function isDotStroke(stroke: Pick<Stroke, 'points'>, points: readonly InkPoint[] = stroke.points): boolean {
  const first = points[0];
  if (!first) return false;
  for (const p of points) {
    const dx = p.x - first.x;
    const dy = p.y - first.y;
    if (dx * dx + dy * dy > DOT_THRESHOLD * DOT_THRESHOLD) return false;
  }
  return true;
}

/** Remap pressure so light touches stay visible: 0 → 0.15, 1 → 1. */
export function effectivePressure(stroke: Pick<Stroke, 'hasPressure'>, p: InkPoint): number {
  if (!stroke.hasPressure || p.pressure === undefined) return 0.5;
  return 0.15 + 0.85 * p.pressure;
}

export function meanPressure(stroke: Pick<Stroke, 'hasPressure'>, points: readonly InkPoint[]): number {
  if (!stroke.hasPressure || points.length === 0) return 0.5;
  let sum = 0;
  let n = 0;
  for (const p of points) {
    if (p.pressure !== undefined) {
      sum += p.pressure;
      n++;
    }
  }
  return n ? sum / n : 0.5;
}

export function strokeOptions(stroke: Pick<Stroke, 'tool' | 'width' | 'hasPressure'>, last: boolean): StrokeOptions {
  const pressure = !!stroke.hasPressure;
  const thinning = stroke.tool === 'pencil' ? (pressure ? 0.35 : 0) : pressure ? 0.6 : 0;
  return {
    size: stroke.width,
    thinning,
    smoothing: 0.5,
    streamline: 0.3,
    simulatePressure: false,
    easing: (t) => t,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last,
  };
}

/** Filled outline polygon for pen/pencil (logical units). */
export function getOutlinePolygon(
  stroke: Pick<Stroke, 'tool' | 'width' | 'hasPressure'>,
  points: readonly InkPoint[],
  last = true,
): number[][] {
  const input = points.map((p) => ({ x: p.x, y: p.y, pressure: effectivePressure(stroke, p) }));
  return getStroke(input, strokeOptions(stroke, last));
}

/** Radius for a dot stroke: never smaller than 0.9 units so an ä/i dot is legible. */
export function dotRadius(stroke: Pick<Stroke, 'tool' | 'width' | 'hasPressure'>, points: readonly InkPoint[]): number {
  const base = stroke.width / 2;
  if (stroke.tool === 'highlighter') return Math.max(1, base);
  const p = stroke.hasPressure ? 0.5 + meanPressure(stroke, points) * 0.6 : 1; // 0.5..1.1
  return Math.max(0.9, base * p * 1.1);
}

/**
 * Pencil alpha. Trade-off (documented): one alpha per stroke from its MEAN pressure, not per
 * point — per-segment alpha would darken every joint (overlapping translucent segments) and needs
 * many fills per stroke. Range 0.55..0.95 × opacity; without pressure a fixed 0.8 × opacity.
 */
export function pencilAlpha(stroke: Pick<Stroke, 'opacity' | 'hasPressure'>, points: readonly InkPoint[]): number {
  if (!stroke.hasPressure) return stroke.opacity * 0.8;
  const m = meanPressure(stroke, points);
  return stroke.opacity * (0.55 + 0.4 * Math.min(1, Math.max(0, m)));
}

const outlineCache = new WeakMap<Stroke, number[][]>();

/** Cached outline for a committed (immutable) stroke. */
export function committedOutline(stroke: Stroke): number[][] {
  let o = outlineCache.get(stroke);
  if (!o) {
    o = getOutlinePolygon(stroke, stroke.points, true);
    outlineCache.set(stroke, o);
  }
  return o;
}
