import { describe, expect, it } from 'vitest';
import { StrokeBuilder, detectMeaningfulPressure, MIN_POINT_DISTANCE } from '@/ink/core/strokeBuilder';
import { dotRadius, getOutlinePolygon, isDotStroke, pencilAlpha, effectivePressure } from '@/ink/core/outline';
import { computeBackingSize, MAX_CANVAS_AREA, MAX_CANVAS_SIDE } from '@/ink/render/backing';
import { distSqSegmentSegment, pointInPolygon, strokeBounds } from '@/ink/core/geometry';

const style = { tool: 'pen' as const, color: '#000000', width: 2, opacity: 1 };

describe('StrokeBuilder', () => {
  it('a single sample (tap) produces a 1-point dot stroke', () => {
    const b = new StrokeBuilder(style, 'pen', 1000);
    b.add({ x: 10, y: 20, time: 5, pressure: 0.4 });
    const s = b.finish(() => 'id-1')!;
    expect(s.points).toHaveLength(1);
    expect(s.points[0]).toMatchObject({ x: 10, y: 20, t: 0 });
    expect(isDotStroke(s)).toBe(true);
    expect(dotRadius(s, s.points)).toBeGreaterThanOrEqual(0.9);
    expect(s.createdAt).toBe(1000);
  });

  it('dedupes samples closer than MIN_POINT_DISTANCE and keeps the higher pressure', () => {
    const b = new StrokeBuilder(style, 'pen');
    b.add({ x: 0, y: 0, time: 0, pressure: 0.2 });
    expect(b.add({ x: MIN_POINT_DISTANCE / 2, y: 0, time: 1, pressure: 0.7 })).toBe(false);
    expect(b.add({ x: 0, y: 0, time: 2, pressure: 0.3 })).toBe(false);
    b.add({ x: 5, y: 0, time: 3, pressure: 0.5 });
    const s = b.finish()!;
    expect(s.points).toHaveLength(2);
    expect(s.points[0]!.pressure).toBeCloseTo(0.7);
  });

  it('drops out-of-order samples and keeps t monotonic from 0', () => {
    const b = new StrokeBuilder(style, 'pen');
    b.add({ x: 0, y: 0, time: 100 });
    b.add({ x: 1, y: 1, time: 110 });
    expect(b.add({ x: 2, y: 2, time: 105 })).toBe(false); // older than last
    b.add({ x: 3, y: 3, time: 110 }); // equal time is allowed
    b.add({ x: 4, y: 4, time: 130 });
    const s = b.finish()!;
    expect(s.points.map((p) => p.t)).toEqual([0, 10, 10, 30]);
    for (let i = 1; i < s.points.length; i++) expect(s.points[i]!.t).toBeGreaterThanOrEqual(s.points[i - 1]!.t);
  });

  it('rejects non-finite samples', () => {
    const b = new StrokeBuilder(style, 'pen');
    expect(b.add({ x: NaN, y: 0, time: 0 })).toBe(false);
    expect(b.finish()).toBeNull();
  });

  it('predicted points are preview-only and never persisted', () => {
    const b = new StrokeBuilder(style, 'pen');
    b.add({ x: 0, y: 0, time: 0 });
    b.add({ x: 10, y: 0, time: 8 });
    b.setPredicted([{ x: 20, y: 0, time: 16 }, { x: 30, y: 0, time: 24 }]);
    expect(b.previewPoints()).toHaveLength(4);
    const s = b.finish()!;
    expect(s.points).toHaveLength(2);
    expect(s.points.some((p) => p.x > 10)).toBe(false);
  });

  it('stores pressure only when meaningful (Safari 0.5 / mouse / zero → fixed width)', () => {
    const mk = (type: string, pressures: number[]) => {
      const b = new StrokeBuilder(style, type);
      pressures.forEach((p, i) => b.add({ x: i * 3, y: 0, time: i * 8, pressure: p }));
      return b.finish()!;
    };
    const mouse = mk('mouse', [0.5, 0.5, 0.5]);
    expect(mouse.hasPressure).toBeUndefined();
    expect(mouse.points.every((p) => p.pressure === undefined)).toBe(true);
    expect(mk('touch', [0.5, 0.5, 0.5]).hasPressure).toBeUndefined();
    expect(mk('pen', [0, 0, 0]).hasPressure).toBeUndefined();
    expect(mk('pen', [0.5, 0.5]).hasPressure).toBeUndefined();
    const pen = mk('pen', [0, 0.3, 0.6, 0.8]);
    expect(pen.hasPressure).toBe(true);
    expect(pen.points[0]!.pressure).toBeCloseTo(0.3); // leading 0 borrows the next real value
    expect(detectMeaningfulPressure('touch', [0.4, 0.41])).toBe(false);
    expect(detectMeaningfulPressure('touch', [0.2, 0.6])).toBe(true);
  });
});

describe('outline geometry', () => {
  it('fixed-width fallback ignores pressure; low pressure stays visible', () => {
    const s = { tool: 'pen' as const, width: 2, hasPressure: true };
    expect(effectivePressure(s, { x: 0, y: 0, t: 0, pressure: 0 })).toBeCloseTo(0.15);
    expect(effectivePressure({ ...s, hasPressure: false }, { x: 0, y: 0, t: 0, pressure: 0.9 })).toBe(0.5);
  });

  it('pen outline is a closed polygon around the points', () => {
    const pts = Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 10, t: i * 8 }));
    const poly = getOutlinePolygon({ tool: 'pen', width: 4 }, pts);
    expect(poly.length).toBeGreaterThan(10);
    const ys = poly.map((p) => p[1]!);
    expect(Math.min(...ys)).toBeGreaterThan(5);
    expect(Math.max(...ys)).toBeLessThan(15);
  });

  it('pencil alpha is pressure modulated, with a solid fallback', () => {
    const pts = [{ x: 0, y: 0, t: 0, pressure: 0.1 }, { x: 5, y: 0, t: 8, pressure: 0.1 }];
    const light = pencilAlpha({ opacity: 1, hasPressure: true }, pts);
    const heavy = pencilAlpha({ opacity: 1, hasPressure: true }, pts.map((p) => ({ ...p, pressure: 1 })));
    expect(heavy).toBeGreaterThan(light);
    expect(light).toBeGreaterThanOrEqual(0.55);
    expect(pencilAlpha({ opacity: 1 }, pts)).toBeCloseTo(0.8);
  });
});

describe('geometry helpers', () => {
  it('segment distance and polygon containment', () => {
    expect(distSqSegmentSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 })).toBe(0);
    expect(distSqSegmentSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 3 }, { x: 10, y: 3 })).toBeCloseTo(9);
    const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(pointInPolygon({ x: 5, y: 5 }, sq)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, sq)).toBe(false);
  });

  it('stroke bounds include the drawn width', () => {
    const b = strokeBounds({ id: 'a', tool: 'highlighter', color: '#ffff00', width: 20, opacity: 0.3, points: [{ x: 50, y: 50, t: 0 }], createdAt: 0 });
    expect(b).toEqual({ minX: 40, minY: 40, maxX: 60, maxY: 60 });
  });
});

describe('canvas backing clamp', () => {
  it('uses DPR when small', () => {
    const b = computeBackingSize(768, 1024, 2);
    expect(b).toMatchObject({ width: 1536, height: 2048, clamped: false });
  });
  it('clamps side and area at high zoom', () => {
    const b = computeBackingSize(768 * 4, 1024 * 4, 2);
    expect(b.clamped).toBe(true);
    expect(b.width).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(b.height).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(b.width * b.height).toBeLessThanOrEqual(MAX_CANVAS_AREA);
    expect(b.width / b.height).toBeCloseTo(768 / 1024, 2);
  });
});
