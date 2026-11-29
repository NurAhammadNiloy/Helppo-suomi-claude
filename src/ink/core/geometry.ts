/**
 * Pure geometry helpers in LOGICAL page units.
 */
import type { InkPoint, Stroke } from '@/contracts/ink';

export type Vec = { x: number; y: number };
export type Rect = { minX: number; minY: number; maxX: number; maxY: number };

export function distSq(a: Vec, b: Vec): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Squared distance from point p to segment a-b. */
export function distSqPointSegment(p: Vec, a: Vec, b: Vec): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len = abx * abx + aby * aby;
  if (len === 0) return distSq(p, a);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a.x + t * abx;
  const y = a.y + t * aby;
  const dx = p.x - x;
  const dy = p.y - y;
  return dx * dx + dy * dy;
}

function orient(a: Vec, b: Vec, c: Vec): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsIntersect(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

/** Squared minimum distance between segments a-b and c-d. */
export function distSqSegmentSegment(a: Vec, b: Vec, c: Vec, d: Vec): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    distSqPointSegment(a, c, d),
    distSqPointSegment(b, c, d),
    distSqPointSegment(c, a, b),
    distSqPointSegment(d, a, b),
  );
}

export function pointsBounds(points: readonly Vec[], pad = 0): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function unionRect(a: Rect | null, b: Rect): Rect {
  if (!a) return { ...b };
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function rectContains(r: Rect, p: Vec): boolean {
  return p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
}

/** Maximum half-width of the drawn stroke (pressure can widen a pen up to 1.6x). */
export function strokeHalfWidth(stroke: Stroke): number {
  const factor = stroke.tool === 'highlighter' || !stroke.hasPressure ? 1 : 1.6;
  return Math.max(0.5, (stroke.width * factor) / 2);
}

const boundsCache = new WeakMap<Stroke, Rect>();

/** Bounds of the stroke INCLUDING its drawn width. Cached per (immutable) stroke object. */
export function strokeBounds(stroke: Stroke): Rect {
  let b = boundsCache.get(stroke);
  if (!b) {
    b = pointsBounds(stroke.points, strokeHalfWidth(stroke));
    boundsCache.set(stroke, b);
  }
  return b;
}

/** Even-odd point in polygon. */
export function pointInPolygon(p: Vec, poly: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y) {
      const x = ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
      if (p.x < x) inside = !inside;
    }
  }
  return inside;
}

export function pathLength(points: readonly Vec[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.sqrt(distSq(points[i - 1]!, points[i]!));
  return len;
}

/** Linear interpolation between two ink points (keeps optional channels only if both have them). */
export function lerpPoint(a: InkPoint, b: InkPoint, t: number): InkPoint {
  const p: InkPoint = {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    t: a.t + (b.t - a.t) * t,
  };
  if (a.pressure !== undefined && b.pressure !== undefined) p.pressure = a.pressure + (b.pressure - a.pressure) * t;
  if (a.tiltX !== undefined && b.tiltX !== undefined) p.tiltX = a.tiltX + (b.tiltX - a.tiltX) * t;
  if (a.tiltY !== undefined && b.tiltY !== undefined) p.tiltY = a.tiltY + (b.tiltY - a.tiltY) * t;
  return p;
}
