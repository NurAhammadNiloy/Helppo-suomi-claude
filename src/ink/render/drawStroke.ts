/**
 * Canvas 2D stroke drawing. The context transform must already map LOGICAL units → backing px.
 */
import type { InkPoint, Stroke } from '@/contracts/ink';
import { committedOutline, dotRadius, getOutlinePolygon, isDotStroke, pencilAlpha } from '../core/outline';

type StrokeLike = Pick<Stroke, 'tool' | 'color' | 'width' | 'opacity' | 'hasPressure'>;

/** Fill a perfect-freehand outline using quadratic curves through edge midpoints. */
export function fillOutline(ctx: CanvasRenderingContext2D, outline: number[][]): void {
  const n = outline.length;
  if (n < 3) return;
  ctx.beginPath();
  const [x0, y0] = outline[0]!;
  const [x1, y1] = outline[1]!;
  ctx.moveTo(x0!, y0!);
  ctx.quadraticCurveTo(x1!, y1!, (x1! + outline[2]![0]!) / 2, (y1! + outline[2]![1]!) / 2);
  for (let i = 2; i < n - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    ctx.quadraticCurveTo(a[0]!, a[1]!, (a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2);
  }
  const last = outline[n - 1]!;
  ctx.quadraticCurveTo(last[0]!, last[1]!, (last[0]! + x0!) / 2, (last[1]! + y0!) / 2);
  ctx.closePath();
  ctx.fill();
}

function drawHighlighter(ctx: CanvasRenderingContext2D, s: StrokeLike, pts: readonly InkPoint[]) {
  // One path, stroked once → no darkening where the same stroke overlaps itself.
  ctx.globalAlpha = s.opacity;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 1 || isDotStroke({ points: pts as InkPoint[] }, pts)) {
    ctx.beginPath();
    ctx.arc(pts[0]!.x, pts[0]!.y, dotRadius(s, pts), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  const last = pts[pts.length - 1]!;
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/**
 * Draw one stroke. `points` overrides the stroke's points (live preview incl. predicted points).
 * Committed strokes (no override) use a cached outline.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeLike & { points?: readonly InkPoint[] },
  points?: readonly InkPoint[],
  live = false,
): void {
  const pts = points ?? stroke.points ?? [];
  if (!pts.length) return;
  ctx.save();
  if (stroke.tool === 'highlighter') {
    drawHighlighter(ctx, stroke, pts);
    ctx.restore();
    return;
  }
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = stroke.tool === 'pencil' ? pencilAlpha(stroke, pts) : stroke.opacity;
  if (isDotStroke({ points: pts as InkPoint[] }, pts)) {
    ctx.beginPath();
    ctx.arc(pts[0]!.x, pts[0]!.y, dotRadius(stroke, pts), 0, Math.PI * 2);
    ctx.fill();
  } else {
    const outline =
      !points && !live && 'id' in stroke ? committedOutline(stroke as Stroke) : getOutlinePolygon(stroke, pts, !live);
    fillOutline(ctx, outline);
  }
  ctx.restore();
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], hidden?: ReadonlySet<string> | null): void {
  for (const s of strokes) {
    if (hidden && hidden.has(s.id)) continue;
    drawStroke(ctx, s);
  }
}
