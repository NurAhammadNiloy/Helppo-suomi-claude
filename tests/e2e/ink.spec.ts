/**
 * SYNTHETIC ink tests: mouse pointer events (pointerType "mouse"), not Apple Pencil.
 * Covers INK-05 (undo/redo), INK-06 (hide/reveal geometry), INK-07 (Saved → reload).
 */
import { expect, test } from '@playwright/test';
import { boxes, canvasInk, drawStroke, gotoApp, inkStrokeCounts, pageMenu, total, waitSaved, watchErrors } from './helpers';

const PAGE1 = 'lesson:k1-l3-p1';

async function openWrite(page: import('@playwright/test').Page) {
  await gotoApp(page, '#/book/k1-l3');
  const tools = page.getByRole('toolbar', { name: 'Writing tools' });
  await tools.getByRole('button', { name: 'Write', exact: true }).click();
  await expect(tools.getByRole('button', { name: 'Write', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-ink-mode="ink"]')).toBeVisible();
  return tools;
}

test.describe('Ink on lesson pages (synthetic mouse)', () => {
  test('INK-07: draw → Saved → reload → stroke still present (IndexedDB + canvas)', async ({ page }) => {
    const errors = watchErrors(page);
    await openWrite(page);
    const p1 = page.locator(`[data-ink-page-id="${PAGE1}"]`);
    await drawStroke(page, p1);
    await waitSaved(page);
    const counts = await inkStrokeCounts(page);
    expect(counts[PAGE1]).toBe(1);

    await page.reload();
    await expect(page.locator('.lesson-page').first()).toBeVisible();
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(1);
    await expect.poll(() => canvasInk(page.locator(`[data-ink-page-id="${PAGE1}"]`)), { timeout: 5000 }).toBeGreaterThan(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('Read mode: mouse drag does not create ink', async ({ page }) => {
    await gotoApp(page, '#/book/k1-l3');
    await expect(page.locator('[data-ink-mode="read"]')).toBeVisible();
    await drawStroke(page, page.locator(`[data-ink-page-id="${PAGE1}"]`));
    await page.waitForTimeout(600);
    expect(total(await inkStrokeCounts(page))).toBe(0);
  });

  test('INK-06: hide/reveal translations does not move the page box or the ink', async ({ page }) => {
    await openWrite(page);
    const p1 = page.locator(`[data-ink-page-id="${PAGE1}"]`);
    await drawStroke(page, p1);
    await waitSaved(page);
    const pageBoxes = page.locator('[data-ink-page-id]');
    const before = await boxes(pageBoxes);
    const inkBefore = await canvasInk(p1);
    // Hide/reveal controls (page menu) must work while in Write mode.
    const menu = await pageMenu(page);
    await menu.getByRole('button', { name: 'Hide English', exact: true }).click();
    expect(await boxes(pageBoxes)).toEqual(before);
    await menu.getByRole('button', { name: 'Reveal all', exact: true }).click();
    expect(await boxes(pageBoxes)).toEqual(before);
    await menu.getByRole('button', { name: 'Hide Finnish', exact: true }).click();
    expect(await boxes(pageBoxes)).toEqual(before);
    await menu.getByRole('button', { name: 'Show both', exact: true }).click();
    expect(await boxes(pageBoxes)).toEqual(before);
    expect(await canvasInk(p1)).toBe(inkBefore);
    expect((await inkStrokeCounts(page))[PAGE1]).toBe(1);
  });

  test('INK-05: undo/redo change the stored stroke count', async ({ page }) => {
    const tools = await openWrite(page);
    const p1 = page.locator(`[data-ink-page-id="${PAGE1}"]`);
    await drawStroke(page, p1, -40);
    await waitSaved(page);
    await drawStroke(page, p1, 40);
    await waitSaved(page);
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(2);

    await tools.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(1);
    await tools.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(0);
    await expect(tools.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
    await tools.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(1);
    await tools.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1]).toBe(2);
    await expect(tools.getByRole('button', { name: 'Redo', exact: true })).toBeDisabled();
    await waitSaved(page);
  });

  test('INK-08: draw then navigate away immediately → stroke is flushed, not lost', async ({ page }) => {
    await openWrite(page);
    await drawStroke(page, page.locator(`[data-ink-page-id="${PAGE1}"]`));
    // No wait for "Saved": leave at once.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Notebook', exact: true }).click();
    await expect(page).toHaveURL(/#\/notebook$/);
    await expect.poll(async () => (await inkStrokeCounts(page))[PAGE1], { timeout: 8000 }).toBe(1);
    await page.goBack();
    await expect(page.locator(`[data-ink-page-id="${PAGE1}"]`)).toBeVisible();
    await expect.poll(() => canvasInk(page.locator(`[data-ink-page-id="${PAGE1}"]`)), { timeout: 5000 }).toBeGreaterThan(0);
  });

  test('INK-09: simulated quota failure → visible error + Retry, never a false "Saved"; Retry recovers', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __qaFailInk: boolean };
      w.__qaFailInk = false;
      const orig = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
        if (w.__qaFailInk && this.name === 'inkPages') throw new DOMException('QA simulated quota', 'QuotaExceededError');
        return orig.apply(this, args);
      };
    });
    await openWrite(page);
    await page.evaluate(() => ((window as unknown as { __qaFailInk: boolean }).__qaFailInk = true));
    await drawStroke(page, page.locator(`[data-ink-page-id="${PAGE1}"]`));
    const err = page.locator('.ink-save--error');
    await expect(err).toBeVisible({ timeout: 8000 });
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(page.locator('.ink-save--saved')).toHaveCount(0);
    expect((await inkStrokeCounts(page))[PAGE1] ?? 0).toBe(0);
    // The stroke stays on screen while unsaved.
    expect(await canvasInk(page.locator(`[data-ink-page-id="${PAGE1}"]`))).toBeGreaterThan(0);
    await page.evaluate(() => ((window as unknown as { __qaFailInk: boolean }).__qaFailInk = false));
    await err.getByRole('button', { name: 'Retry' }).click();
    await waitSaved(page);
    expect((await inkStrokeCounts(page))[PAGE1]).toBe(1);
  });
});
