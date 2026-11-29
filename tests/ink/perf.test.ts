/**
 * Performance SANITY (Node/jsdom, not a device claim): 20 pages × 150 strokes ≈ 3000 strokes.
 * Prints timings; asserts only generous upper bounds to catch accidental O(n²) regressions.
 */
import { describe, expect, it } from 'vitest';
import type { InkPage, Stroke } from '@/contracts/ink';
import { eraseWhole, erasePartial, selectByLasso } from '@/ink/core/edits';
import { parseInkPage, serializeInkPage } from '@/ink/core/serialize';
import { getOutlinePolygon } from '@/ink/core/outline';

function makePage(p: number): InkPage {
  const strokes: Stroke[] = [];
  for (let i = 0; i < 150; i++) {
    const x0 = 40 + (i % 10) * 68;
    const y0 = 60 + Math.floor(i / 10) * 62;
    const points = Array.from({ length: 40 }, (_, k) => ({
      x: x0 + k * 1.4,
      y: y0 + Math.sin(k / 3) * 12,
      t: k * 8,
      pressure: 0.3 + 0.4 * Math.abs(Math.sin(k / 5)),
    }));
    strokes.push({ id: `p${p}-s${i}`, tool: 'pen', color: '#1d1d1f', width: 2, opacity: 1, createdAt: 1, hasPressure: true, points });
  }
  return { id: `note:perf-${p}`, documentId: 'perf', templateVersion: 1, width: 768, height: 1024, revision: 1, strokes, updatedAt: 1, schemaVersion: 1 };
}

describe('performance sanity (synthetic)', () => {
  it('20 pages × 150 strokes: hit-test, erase, lasso, serialize, outline', () => {
    const pages = Array.from({ length: 20 }, (_, i) => makePage(i));
    const total = pages.reduce((n, p) => n + p.strokes.length, 0);
    expect(total).toBe(3000);

    let t = performance.now();
    for (const page of pages) for (let k = 0; k < 50; k++) eraseWhole(page.strokes, { x: 30 + k * 14, y: 400 }, { x: 34 + k * 14, y: 404 }, 6);
    const hit = (performance.now() - t) / (20 * 50);

    t = performance.now();
    for (const page of pages) erasePartial(page.strokes, { x: 300, y: 0 }, { x: 300, y: 1024 }, 6);
    const partial = (performance.now() - t) / 20;

    t = performance.now();
    for (const page of pages) selectByLasso(page.strokes, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 500 }, { x: 0, y: 500 }]);
    const lasso = (performance.now() - t) / 20;

    t = performance.now();
    const json = pages.map(serializeInkPage);
    const ser = performance.now() - t;
    t = performance.now();
    json.forEach((j) => parseInkPage(j));
    const parse = performance.now() - t;
    const bytes = json.reduce((n, j) => n + j.length, 0);

    t = performance.now();
    for (const s of pages[0]!.strokes) getOutlinePolygon(s, s.points);
    const outline = (performance.now() - t) / 150;

    console.info(
      `[ink perf, Node] ${total} strokes: eraser hit-test ${hit.toFixed(3)} ms/move/page, partial erase ${partial.toFixed(2)} ms/page, ` +
        `lasso ${lasso.toFixed(2)} ms/page, serialize ${ser.toFixed(1)} ms + validate-parse ${parse.toFixed(1)} ms for ${(bytes / 1e6).toFixed(2)} MB, ` +
        `outline ${outline.toFixed(3)} ms/stroke`,
    );
    expect(hit).toBeLessThan(5);
    expect(partial).toBeLessThan(50);
    expect(ser + parse).toBeLessThan(5000);
  });
});
