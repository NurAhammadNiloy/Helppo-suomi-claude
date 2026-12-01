/**
 * Shared helpers for the A6 QA e2e suite.
 * SYNTHETIC: Playwright WebKit with iPad device profiles and MOUSE pointer events.
 * This proves routing/persistence logic, not Apple Pencil hardware behaviour (see docs/IPAD_TEST.md).
 */
import { expect, type Locator, type Page } from '@playwright/test';

export type ErrorLog = string[];

/** Collect uncaught page errors and console.error messages. */
export function watchErrors(page: Page): ErrorLog {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

export async function gotoApp(page: Page, hash: string): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(page.locator('header.topbar')).toBeVisible();
}

/** Read stroke counts per ink page straight from IndexedDB (helppo-suomi / inkPages). */
export async function inkStrokeCounts(page: Page): Promise<Record<string, number>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const req = indexedDB.open('helppo-suomi');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('inkPages')) {
            db.close();
            resolve({});
            return;
          }
          const get = db.transaction('inkPages', 'readonly').objectStore('inkPages').getAll();
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            const out: Record<string, number> = {};
            for (const p of get.result as { id: string; strokes: unknown[] }[]) out[p.id] = p.strokes.length;
            db.close();
            resolve(out);
          };
        };
      }),
  );
}

export async function readStore(page: Page, store: string): Promise<unknown[]> {
  return page.evaluate(
    (s) =>
      new Promise<unknown[]>((resolve, reject) => {
        const req = indexedDB.open('helppo-suomi');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(s)) {
            db.close();
            resolve([]);
            return;
          }
          const get = db.transaction(s, 'readonly').objectStore(s).getAll();
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            db.close();
            resolve(get.result as unknown[]);
          };
        };
      }),
    store,
  );
}

export function total(counts: Record<string, number>, prefix = ''): number {
  return Object.entries(counts)
    .filter(([k]) => k.startsWith(prefix))
    .reduce((a, [, v]) => a + v, 0);
}

/**
 * Draw one stroke with the mouse inside `target`, at a point that is visible in the viewport.
 * `dy` shifts the stroke vertically so several strokes don't overlap.
 */
export async function drawStroke(page: Page, target: Locator, dy = 0): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('drawStroke: target has no bounding box');
  const vp = page.viewportSize()!;
  const top = Math.max(box.y, 0);
  const bottom = Math.min(box.y + box.height, vp.height);
  const y = Math.round(top + (bottom - top) * 0.55 + dy);
  const x0 = Math.round(box.x + box.width * 0.25);
  const x1 = Math.round(box.x + box.width * 0.6);
  if (y <= top || y >= bottom) throw new Error(`drawStroke: no visible area (top ${top}, bottom ${bottom}, y ${y})`);
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 16, y + Math.sin(i / 2) * 12);
  await page.mouse.up();
}

export async function waitSaved(page: Page): Promise<void> {
  await expect(page.locator('.ink-save--saved .ink-save-text')).toHaveText('Saved', { timeout: 10_000 });
}

/** Rounded boxes of elements — used to prove "no reflow". */
export async function boxes(loc: Locator): Promise<{ x: number; y: number; w: number; h: number }[]> {
  return loc.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
    }),
  );
}

/** Sum of alpha over all canvases inside `scope` (non-zero ⇒ something is drawn). */
export async function canvasInk(scope: Locator): Promise<number> {
  return scope.evaluate((root) => {
    let sum = 0;
    root.querySelectorAll('canvas').forEach((c) => {
      try {
        const ctx = (c as HTMLCanvasElement).getContext('2d');
        if (!ctx || !c.width || !c.height) return;
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 4) sum += d[i]!;
      } catch {
        /* tainted or webgl canvas */
      }
    });
    return sum;
  });
}

/**
 * Book view: pages that are not on the open page/spread are hidden. Turn to the page that contains
 * `selector` through a deep link (#/book/<lesson>/<page>), then wait until it is visible.
 */
export async function turnToPageWith(page: Page, selector: string): Promise<Locator> {
  const loc = page.locator(selector).first();
  const pid = await loc.evaluate((e) => e.closest('.lesson-page')?.getAttribute('data-page-id') ?? '');
  const lesson = await page.evaluate(() => window.location.hash.split('/')[2] ?? '');
  await page.evaluate(([l, p]) => {
    window.location.hash = `#/book/${l}/${p}`;
  }, [lesson, pid]);
  await expect(loc).toBeVisible();
  return loc;
}

/** The ⋯ page menu in the top bar (Hide Finnish/English, Reveal all, Reset, Bookmark, New note, Print). */
export async function pageMenu(page: Page): Promise<Locator> {
  const menu = page.getByRole('group', { name: 'Page options' });
  if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Page options' }).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** Locator for the pages of the open page/spread only. */
export function visiblePages(page: Page): Locator {
  return page.locator('.ink-page:not(.ink-page--hidden) .lesson-page');
}
