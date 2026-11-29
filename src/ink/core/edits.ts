/**
 * Pure edit operations on a page's stroke list, plus a reversible change representation.
 *
 * Strokes are treated as IMMUTABLE objects. Every operation returns a new array; unchanged
 * strokes keep their object identity. A change is the diff (by object identity) between two
 * arrays, so undo restores the exact original objects (exact original geometry and ids).
 */
import type { InkPoint, Stroke } from '@/contracts/ink';
import {
  distSqPointSegment,
  distSqSegmentSegment,
  lerpPoint,
  pathLength,
  pointInPolygon,
  pointsBounds,
  rectsIntersect,
  strokeBounds,
  strokeHalfWidth,
  unionRect,
  type Rect,
  type Vec,
} from './geometry';
import { newStrokeId, type IdGenerator } from './ids';

export type IndexedStroke = { index: number; stroke: Stroke };
/** removed: indices in the BEFORE array; added: indices in the AFTER array. Both ascending. */
export type StrokeChange = { removed: IndexedStroke[]; added: IndexedStroke[] };

export function diffStrokes(before: readonly Stroke[], after: readonly Stroke[]): StrokeChange {
  const afterSet = new Set(after);
  const beforeSet = new Set(before);
  const removed: IndexedStroke[] = [];
  const added: IndexedStroke[] = [];
  before.forEach((stroke, index) => {
    if (!afterSet.has(stroke)) removed.push({ index, stroke });
  });
  after.forEach((stroke, index) => {
    if (!beforeSet.has(stroke)) added.push({ index, stroke });
  });
  return { removed, added };
}

export function isEmptyChange(c: StrokeChange): boolean {
  return c.removed.length === 0 && c.added.length === 0;
}

export function invertChange(c: StrokeChange): StrokeChange {
  return { removed: c.added, added: c.removed };
}

export function applyChange(strokes: readonly Stroke[], c: StrokeChange): Stroke[] {
  const remove = new Set(c.removed.map((r) => r.stroke));
  const out = remove.size ? strokes.filter((s) => !remove.has(s)) : strokes.slice();
  const adds = [...c.added].sort((a, b) => a.index - b.index);
  for (const a of adds) out.splice(Math.min(a.index, out.length), 0, a.stroke);
  return out;
}

// ---------------------------------------------------------------- hit testing

/** Does the eraser capsule a→b (radius r, logical units) touch the drawn stroke? Width aware. */
export function hitTestStroke(stroke: Stroke, a: Vec, b: Vec, radius: number): boolean {
  const reach = radius + strokeHalfWidth(stroke);
  const capsule = pointsBounds([a, b], reach);
  if (!rectsIntersect(strokeBounds(stroke), capsule)) return false;
  const pts = stroke.points;
  const r2 = reach * reach;
  if (pts.length === 1) return distSqPointSegment(pts[0]!, a, b) <= r2;
  for (let i = 1; i < pts.length; i++) {
    if (distSqSegmentSegment(pts[i - 1]!, pts[i]!, a, b) <= r2) return true;
  }
  return false;
}

export function hitTestStrokes(strokes: readonly Stroke[], a: Vec, b: Vec, radius: number): Stroke[] {
  return strokes.filter((s) => hitTestStroke(s, a, b, radius));
}

// ---------------------------------------------------------------- erasers

export function eraseWhole(strokes: readonly Stroke[], a: Vec, b: Vec, radius: number): Stroke[] {
  const hit = new Set(hitTestStrokes(strokes, a, b, radius));
  if (!hit.size) return strokes as Stroke[];
  return strokes.filter((s) => !hit.has(s));
}

function rebaseT(points: InkPoint[]): InkPoint[] {
  const t0 = points[0]?.t ?? 0;
  let prev = 0;
  return points.map((p) => {
    const t = Math.max(prev, p.t - t0);
    prev = t;
    return { ...p, t };
  });
}

/**
 * Split one stroke by the eraser capsule a→b. Returns null when untouched, otherwise the list of
 * surviving segments (possibly empty) as NEW strokes with NEW ids. Segments are densified near the
 * eraser so cuts are precise even on fast (sparse) strokes. Leftover runs of a single point or
 * shorter than 0.5 units are dropped (they would render as stray dots).
 */
export function splitStrokeByEraser(
  stroke: Stroke,
  a: Vec,
  b: Vec,
  radius: number,
  idGen: IdGenerator = newStrokeId,
): Stroke[] | null {
  if (!hitTestStroke(stroke, a, b, radius)) return null;
  const reach = radius + strokeHalfWidth(stroke);
  const r2 = reach * reach;
  const src = stroke.points;
  if (src.length <= 1) return [];
  const step = Math.max(0.5, reach / 3);
  const dense: InkPoint[] = [src[0]!];
  for (let i = 1; i < src.length; i++) {
    const p = src[i - 1]!;
    const q = src[i]!;
    if (distSqSegmentSegment(p, q, a, b) <= (reach + step) * (reach + step)) {
      const len = Math.sqrt((q.x - p.x) ** 2 + (q.y - p.y) ** 2);
      const n = Math.min(200, Math.ceil(len / step));
      for (let k = 1; k < n; k++) dense.push(lerpPoint(p, q, k / n));
    }
    dense.push(q);
  }
  const runs: InkPoint[][] = [];
  let cur: InkPoint[] = [];
  for (const p of dense) {
    if (distSqPointSegment(p, a, b) > r2) cur.push(p);
    else if (cur.length) {
      runs.push(cur);
      cur = [];
    }
  }
  if (cur.length) runs.push(cur);
  if (runs.length === 1 && runs[0]!.length === dense.length) return null; // nothing actually removed
  return runs
    .filter((r) => r.length >= 2 && pathLength(r) >= 0.5)
    .map((r) => {
      const s: Stroke = { ...stroke, id: idGen(), points: rebaseT(r) };
      return s;
    });
}

/** Partial (segment) eraser across all strokes. Replaced strokes keep their z-order position. */
export function erasePartial(
  strokes: readonly Stroke[],
  a: Vec,
  b: Vec,
  radius: number,
  idGen: IdGenerator = newStrokeId,
): Stroke[] {
  let changed = false;
  const out: Stroke[] = [];
  for (const s of strokes) {
    const parts = splitStrokeByEraser(s, a, b, radius, idGen);
    if (parts === null) out.push(s);
    else {
      changed = true;
      out.push(...parts);
    }
  }
  return changed ? out : (strokes as Stroke[]);
}

// ---------------------------------------------------------------- lasso / selection

/**
 * LASSO RULE: a stroke is selected when at least 50% of its stored points lie inside the lasso
 * polygon (even-odd rule). A dot (1 point) is selected when its point is inside. The lasso needs
 * at least 3 points.
 */
export const LASSO_MIN_FRACTION = 0.5;

export function selectByLasso(strokes: readonly Stroke[], polygon: readonly Vec[]): string[] {
  if (polygon.length < 3) return [];
  const pb = pointsBounds(polygon);
  const ids: string[] = [];
  for (const s of strokes) {
    if (!s.points.length || !rectsIntersect(strokeBounds(s), pb)) continue;
    let inside = 0;
    for (const p of s.points) if (pointInPolygon(p, polygon)) inside++;
    if (inside / s.points.length >= LASSO_MIN_FRACTION) ids.push(s.id);
  }
  return ids;
}

export function selectionBounds(strokes: readonly Stroke[], ids: ReadonlySet<string>): Rect | null {
  let r: Rect | null = null;
  for (const s of strokes) if (ids.has(s.id)) r = unionRect(r, strokeBounds(s));
  return r;
}

/** Limit a translation so the selection bounds stay inside the page. */
export function clampTranslation(bounds: Rect, dx: number, dy: number, pageW: number, pageH: number): Vec {
  const minDx = -bounds.minX;
  const maxDx = pageW - bounds.maxX;
  const minDy = -bounds.minY;
  const maxDy = pageH - bounds.maxY;
  const cx = minDx > maxDx ? 0 : Math.min(maxDx, Math.max(minDx, dx));
  const cy = minDy > maxDy ? 0 : Math.min(maxDy, Math.max(minDy, dy));
  return { x: cx, y: cy };
}

function translated(s: Stroke, dx: number, dy: number, id: string): Stroke {
  return { ...s, id, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
}

/** Move: selected strokes are replaced by translated copies with the SAME ids (same z-order). */
export function translateStrokes(strokes: readonly Stroke[], ids: ReadonlySet<string>, dx: number, dy: number): Stroke[] {
  if (dx === 0 && dy === 0) return strokes as Stroke[];
  return strokes.map((s) => (ids.has(s.id) ? translated(s, dx, dy, s.id) : s));
}

/** Copy: translated duplicates with NEW unique ids appended on top. */
export function copyStrokes(
  strokes: readonly Stroke[],
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
  idGen: IdGenerator = newStrokeId,
): { strokes: Stroke[]; newIds: string[] } {
  const copies = strokes.filter((s) => ids.has(s.id)).map((s) => translated(s, dx, dy, idGen()));
  return { strokes: [...strokes, ...copies], newIds: copies.map((c) => c.id) };
}

export function deleteStrokes(strokes: readonly Stroke[], ids: ReadonlySet<string>): Stroke[] {
  return strokes.filter((s) => !ids.has(s.id));
}

/** Deep copy with fresh ids for every stroke (page duplication). */
export function cloneStrokesWithNewIds(strokes: readonly Stroke[], idGen: IdGenerator = newStrokeId): Stroke[] {
  return strokes.map((s) => ({ ...s, id: idGen(), points: s.points.map((p) => ({ ...p })) }));
}
