import { describe, expect, it } from 'vitest';
import type { Stroke } from '@/contracts/ink';
import {
  applyChange,
  copyStrokes,
  diffStrokes,
  erasePartial,
  eraseWhole,
  hitTestStroke,
  invertChange,
  selectByLasso,
  splitStrokeByEraser,
  translateStrokes,
  clampTranslation,
  selectionBounds,
  cloneStrokesWithNewIds,
} from '@/ink/core/edits';
import { InkHistory, applyPageChanges } from '@/ink/core/history';

let n = 0;
const gen = () => `new-${++n}`;

function line(id: string, x0: number, y: number, x1: number, width = 2, tool: Stroke['tool'] = 'pen'): Stroke {
  const points = [];
  for (let x = x0, t = 0; x <= x1; x += 5, t += 8) points.push({ x, y, t });
  return { id, tool, color: '#000000', width, opacity: 1, points, createdAt: 1 };
}

describe('hit testing', () => {
  it('is width aware', () => {
    const thin = line('a', 0, 100, 100, 2);
    const wide = line('b', 0, 100, 100, 30, 'highlighter');
    const p = { x: 50, y: 112 };
    expect(hitTestStroke(thin, p, p, 4)).toBe(false);
    expect(hitTestStroke(wide, p, p, 4)).toBe(true);
  });

  it('eraser path segment catches strokes crossed between samples', () => {
    const s = line('a', 0, 100, 100);
    expect(hitTestStroke(s, { x: 50, y: 0 }, { x: 50, y: 200 }, 2)).toBe(true);
  });
});

describe('whole-stroke eraser', () => {
  it('removes only touched strokes and keeps identity of others', () => {
    const a = line('a', 0, 100, 100);
    const b = line('b', 0, 300, 100);
    const out = eraseWhole([a, b], { x: 50, y: 100 }, { x: 50, y: 100 }, 5);
    expect(out).toEqual([b]);
    expect(out[0]).toBe(b);
    expect(eraseWhole([a, b], { x: 500, y: 500 }, { x: 500, y: 500 }, 5)).toEqual([a, b]);
  });
});

describe('partial eraser', () => {
  it('splits a stroke into two valid segments with new unique ids', () => {
    const s = line('orig', 0, 100, 200);
    const parts = splitStrokeByEraser(s, { x: 100, y: 100 }, { x: 100, y: 100 }, 10, gen)!;
    expect(parts).toHaveLength(2);
    const ids = new Set(parts.map((p) => p.id));
    expect(ids.size).toBe(2);
    expect(ids.has('orig')).toBe(false);
    for (const p of parts) {
      expect(p.points.length).toBeGreaterThanOrEqual(2);
      expect(p.points[0]!.t).toBe(0);
      expect(p.points.every((q) => Math.abs(q.x - 100) > 10)).toBe(true);
      expect(p.tool).toBe(s.tool);
      expect(p.color).toBe(s.color);
    }
    expect(Math.max(...parts[0]!.points.map((q) => q.x))).toBeLessThan(90);
    expect(Math.min(...parts[1]!.points.map((q) => q.x))).toBeGreaterThan(110);
  });

  it('cuts precisely on sparse (fast) strokes by densifying', () => {
    const s: Stroke = { ...line('fast', 0, 0, 0), points: [{ x: 0, y: 0, t: 0 }, { x: 200, y: 0, t: 10 }] };
    const parts = splitStrokeByEraser(s, { x: 100, y: 0 }, { x: 100, y: 0 }, 8, gen)!;
    expect(parts).toHaveLength(2);
  });

  it('erasing a dot or the whole stroke leaves nothing; untouched returns null', () => {
    const dot: Stroke = { ...line('d', 0, 0, 0), points: [{ x: 5, y: 5, t: 0 }] };
    expect(splitStrokeByEraser(dot, { x: 5, y: 5 }, { x: 5, y: 5 }, 3, gen)).toEqual([]);
    expect(splitStrokeByEraser(line('x', 0, 0, 20), { x: 500, y: 500 }, { x: 500, y: 500 }, 3)).toBeNull();
  });

  it('undo of a partial erase restores the original geometry exactly', () => {
    const a = line('a', 0, 100, 200);
    const b = line('b', 0, 300, 200);
    const c = line('c', 0, 500, 200);
    const before = [a, b, c];
    const after = erasePartial(before, { x: 100, y: 0 }, { x: 100, y: 600 }, 6, gen);
    expect(after.length).toBe(6);
    const h = new InkHistory();
    const pages: Record<string, Stroke[]> = { p: after };
    h.push({ label: 'Erase part', changes: [{ pageId: 'p', change: diffStrokes(before, after) }] });
    applyPageChanges((id) => pages[id]!, (id, s) => (pages[id] = s), h.undo()!);
    expect(pages.p).toEqual(before);
    expect(pages.p![0]).toBe(a); // the very same objects (exact geometry + ids)
    applyPageChanges((id) => pages[id]!, (id, s) => (pages[id] = s), h.redo()!);
    expect(pages.p).toEqual(after);
  });
});

describe('lasso', () => {
  // RULE: selected when >= 50% of the stroke's points are inside the lasso polygon.
  const poly = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }, { x: 0, y: 200 }];
  it('selects contained strokes and strokes with >= 50% of points inside', () => {
    const inside = line('in', 10, 50, 90);
    const half = line('half', 40, 100, 150); // x 40..150: 12 of 23 points inside (x < 100)
    const mostlyOut = line('out', 80, 150, 300);
    const ids = selectByLasso([inside, half, mostlyOut], poly);
    expect(ids).toEqual(['in', 'half']);
  });
  it('needs at least 3 lasso points', () => {
    expect(selectByLasso([line('a', 10, 10, 20)], [{ x: 0, y: 0 }, { x: 50, y: 50 }])).toEqual([]);
  });
});

describe('move / copy', () => {
  it('move keeps ids and z-order and is one undoable change', () => {
    const a = line('a', 0, 10, 50);
    const b = line('b', 0, 100, 50);
    const before = [a, b];
    const after = translateStrokes(before, new Set(['a']), 10, 20);
    expect(after.map((s) => s.id)).toEqual(['a', 'b']);
    expect(after[0]!.points[0]).toMatchObject({ x: 10, y: 30 });
    expect(after[1]).toBe(b);
    const ch = diffStrokes(before, after);
    expect(applyChange(after, invertChange(ch))).toEqual(before);
    expect(applyChange(after, invertChange(ch))[0]).toBe(a);
  });

  it('copy creates unique new ids; single undo removes all copies', () => {
    const a = line('a', 0, 10, 50);
    const b = line('b', 0, 100, 50);
    const { strokes, newIds } = copyStrokes([a, b], new Set(['a', 'b']), 24, 24, gen);
    expect(strokes).toHaveLength(4);
    expect(new Set(strokes.map((s) => s.id)).size).toBe(4);
    expect(newIds).toHaveLength(2);
    const h = new InkHistory();
    const pages: Record<string, Stroke[]> = { p: strokes };
    h.push({ label: 'Copy', changes: [{ pageId: 'p', change: diffStrokes([a, b], strokes) }] });
    applyPageChanges((id) => pages[id]!, (id, s) => (pages[id] = s), h.undo()!);
    expect(pages.p).toEqual([a, b]);
  });

  it('translation is clamped to the page', () => {
    const b = selectionBounds([line('a', 700, 10, 760)], new Set(['a']))!;
    const t = clampTranslation(b, 100, -100, 768, 1024);
    expect(b.maxX + t.x).toBeLessThanOrEqual(768);
    expect(b.minY + t.y).toBeGreaterThanOrEqual(0);
  });

  it('page duplicate clones with all-new ids and equal geometry', () => {
    const src = [line('a', 0, 10, 50), line('b', 0, 100, 50)];
    const copy = cloneStrokesWithNewIds(src, gen);
    expect(copy.map((s) => s.id).some((id) => id === 'a' || id === 'b')).toBe(false);
    expect(copy[0]!.points).toEqual(src[0]!.points);
    expect(copy[0]!.points).not.toBe(src[0]!.points);
  });
});

describe('history', () => {
  it('redo is cleared after a new action (branch rule)', () => {
    const h = new InkHistory();
    const a = line('a', 0, 10, 50);
    const b = line('b', 0, 20, 50);
    const c = line('c', 0, 30, 50);
    h.push({ label: 'Draw', changes: [{ pageId: 'p', change: diffStrokes([], [a]) }] });
    h.push({ label: 'Draw', changes: [{ pageId: 'p', change: diffStrokes([a], [a, b]) }] });
    h.undo();
    expect(h.canRedo).toBe(true);
    h.push({ label: 'Draw', changes: [{ pageId: 'p', change: diffStrokes([a], [a, c]) }] });
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();
    expect(h.size).toEqual({ undo: 2, redo: 0 });
  });

  it('empty changes are not recorded', () => {
    const h = new InkHistory();
    const a = line('a', 0, 10, 50);
    expect(h.push({ label: 'noop', changes: [{ pageId: 'p', change: diffStrokes([a], [a]) }] })).toBe(false);
    expect(h.canUndo).toBe(false);
  });

  it('undo/redo sequence returns exactly to each state', () => {
    const h = new InkHistory();
    const pages: Record<string, Stroke[]> = { p: [] };
    const get = (id: string) => pages[id]!;
    const set = (id: string, s: Stroke[]) => (pages[id] = s);
    const states: Stroke[][] = [[]];
    for (let i = 0; i < 5; i++) {
      const next = [...pages.p!, line(`s${i}`, 0, i * 10, 40)];
      h.push({ label: 'Draw', changes: [{ pageId: 'p', change: diffStrokes(pages.p!, next) }] });
      pages.p = next;
      states.push(next);
    }
    for (let i = 4; i >= 0; i--) {
      applyPageChanges(get, set, h.undo()!);
      expect(pages.p).toEqual(states[i]);
    }
    for (let i = 1; i <= 5; i++) {
      applyPageChanges(get, set, h.redo()!);
      expect(pages.p).toEqual(states[i]);
    }
  });
});
