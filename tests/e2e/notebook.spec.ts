/** SYNTHETIC notebook tests (mouse pointer). Covers INK-07/INK-08 basics: persistence, duplicate, trash/restore. */
import { expect, test, type Page } from '@playwright/test';
import { drawStroke, gotoApp, inkStrokeCounts, readStore, total, waitSaved, watchErrors } from './helpers';

async function createNotebook(page: Page, title: string) {
  await gotoApp(page, '#/notebook');
  await page.getByRole('button', { name: 'New notebook' }).click();
  await page.getByPlaceholder('e.g. Kappale 1 words').fill(title);
  await page.getByRole('radio', { name: 'Ruled' }).check();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

async function ensureWrite(page: Page) {
  const write = page.getByRole('toolbar', { name: 'Writing tools' }).getByRole('button', { name: 'Write', exact: true });
  if ((await write.count()) && (await write.getAttribute('aria-pressed')) !== 'true') await write.click();
  await expect(page.locator('[data-ink-mode="ink"]')).toBeVisible();
}

test.describe('Notebook (synthetic mouse)', () => {
  test('create notebook, add ruled page, draw, reload → ink persists; duplicate page copies ink', async ({ page }) => {
    const errors = watchErrors(page);
    await createNotebook(page, 'QA notebook');
    await page.getByRole('button', { name: 'Add page' }).click();
    await page.getByRole('dialog', { name: 'Choose paper for the new page' }).getByRole('button', { name: 'Ruled' }).click();
    const thumbs = page.getByRole('complementary', { name: 'Pages' }).locator('.nb-thumb');
    await expect(thumbs).toHaveCount(2);

    await ensureWrite(page);
    const current = page.locator('[data-ink-page-id]').last();
    await current.scrollIntoViewIfNeeded();
    await drawStroke(page, current);
    await waitSaved(page);
    const counts = await inkStrokeCounts(page);
    expect(total(counts)).toBe(1);
    const inkId = Object.keys(counts).find((k) => counts[k] === 1)!;

    await page.reload();
    await expect(page.getByRole('heading', { name: 'QA notebook' })).toBeVisible();
    await expect.poll(async () => (await inkStrokeCounts(page))[inkId]).toBe(1);

    // Duplicate the page that holds the ink.
    const inkedPageId = inkId.replace(/^note:/, '');
    const nbs = (await readStore(page, 'notebooks')) as { title: string; pageIds: string[] }[];
    const order = nbs.find((n) => n.title === 'QA notebook')!.pageIds;
    const idx = order.indexOf(inkedPageId);
    expect(idx, `ink page ${inkId} belongs to the notebook`).toBeGreaterThanOrEqual(0);
    await thumbs.nth(idx).click();
    await expect(thumbs.nth(idx)).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(thumbs).toHaveCount(3);
    await expect.poll(async () => total(await inkStrokeCounts(page)), { timeout: 8000 }).toBe(2);
    const after = await inkStrokeCounts(page);
    expect(new Set(Object.keys(after)).size).toBe(Object.keys(after).length);
    const pageIds = ((await readStore(page, 'notebookPages')) as { id: string }[]).map((p) => p.id);
    expect(new Set(pageIds).size).toBe(3);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('move notebook to trash and restore it', async ({ page }) => {
    await createNotebook(page, 'Trash me');
    await gotoApp(page, '#/notebook');
    await expect(page.getByRole('button', { name: /^Open Trash me/ })).toBeVisible();
    await page.getByRole('button', { name: 'Move to trash' }).click();
    await expect(page.getByRole('button', { name: /^Open Trash me/ })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Trash' }).click();
    await expect(page.getByText('Trash me')).toBeVisible();
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.getByRole('tab', { name: 'Notebooks' }).click();
    await expect(page.getByRole('button', { name: /^Open Trash me/ })).toBeVisible();
  });
});
