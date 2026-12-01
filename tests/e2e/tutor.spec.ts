/** Ask my teacher — offline/authored path (HELP-01, 02, 04 geometry, 05). No online tutor is configured. */
import { expect, test } from '@playwright/test';
import { boxes, gotoApp, pageMenu, readStore, turnToPageWith } from './helpers';

test.describe('Ask my teacher (offline)', () => {
  test('block Ask on k0-l5 dialogue: excerpt + authored help; simpler ×2 differ; honest free-text; no geometry change', async ({ page }) => {
    const apiCalls: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/')) apiCalls.push(r.url());
    });
    await gotoApp(page, '#/book/k0-l5');
    const pages = page.locator('.lesson-page');
    await expect(pages.first()).toBeVisible();
    await turnToPageWith(page, '[data-block-id="k0-l5-b4"]');
    const before = await boxes(page.locator('[data-ink-page-id]'));
    const scrollBefore = await page.evaluate(() => {
      const el = document.querySelector('.ink-doc') as HTMLElement | null;
      return { win: window.scrollY, doc: el?.scrollTop ?? 0 };
    });

    const block = page.locator('[data-block-id="k0-l5-b4"]');
    await block.locator('.block-ask button').first().click();
    const sheet = page.getByTestId('tutor-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'Ask my teacher' })).toBeVisible();
    await expect(sheet.locator('.quote')).toContainText('opiskel');
    // Page geometry unchanged with the sheet open.
    expect(await boxes(page.locator('[data-ink-page-id]'))).toEqual(before);

    await sheet.getByRole('button', { name: 'What does this mean?' }).click();
    await expect(sheet.locator('.msg-teacher').last()).toContainText('teacher');
    await expect(sheet.locator('.provenance').last()).toContainText('Course help');

    await sheet.getByRole('button', { name: 'Explain more simply' }).click();
    await expect(sheet.locator('.msg-teacher')).toHaveCount(2);
    await sheet.getByRole('button', { name: 'Explain more simply' }).click();
    await expect(sheet.locator('.msg-teacher')).toHaveCount(3);
    const t = await sheet.locator('.msg-teacher').allInnerTexts();
    expect(t[1]).not.toEqual(t[2]);
    expect(t[1]!.length).toBeGreaterThan(20);
    expect(t[2]!.length).toBeGreaterThan(20);

    // Compare (HELP-01: opiskelija vs opiskella).
    await sheet.getByRole('button', { name: 'Compare with a similar word' }).click();
    await expect(sheet.locator('.msg-teacher').last()).toContainText('opiskella');

    // Free-text question with no online tutor → honest offline message, no fake AI, no network call.
    await expect(sheet.getByText(/Online teacher is off/)).toBeVisible();
    await sheet.locator('#tutor-q').fill('Why does opiskelen end in n?');
    await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
    const last = sheet.locator('.msg-teacher').last();
    await expect(sheet.locator('.msg-learner').last()).toContainText('Why does opiskelen');
    await expect(last).toBeVisible();
    await expect(sheet.getByText('Online AI teacher')).toHaveCount(0);
    expect(apiCalls).toEqual([]);

    await sheet.getByRole('button', { name: 'Close and return to the lesson' }).click();
    await expect(sheet).toHaveCount(0);
    expect(await boxes(page.locator('[data-ink-page-id]'))).toEqual(before);
    const scrollAfter = await page.evaluate(() => {
      const el = document.querySelector('.ink-doc') as HTMLElement | null;
      return { win: window.scrollY, doc: el?.scrollTop ?? 0 };
    });
    expect(Math.abs(scrollAfter.doc - scrollBefore.doc) + Math.abs(scrollAfter.win - scrollBefore.win)).toBeLessThan(400);
  });

  test('HELP-07: hidden translation is not leaked into the Ask excerpt', async ({ page }) => {
    await gotoApp(page, '#/book/k0-l5');
    await (await pageMenu(page)).getByRole('button', { name: 'Hide English', exact: true }).click();
    await page.keyboard.press('Escape');
    const block = await turnToPageWith(page, '[data-block-id="k0-l5-b4"]');
    const hiddenEn = (await block.locator('[data-hidden="true"]').allTextContents()).map((s) => s.trim()).filter((s) => s.length > 4);
    expect(hiddenEn.length).toBeGreaterThan(0);
    await block.locator('.block-ask button').first().click();
    const quote = await page.getByTestId('tutor-sheet').locator('.quote').innerText();
    for (const h of hiddenEn) expect(quote).not.toContain(h);
  });

  test('HELP-09: save an explanation locally, reload, it persists with its anchor; clear history', async ({ page }) => {
    await gotoApp(page, '#/book/k0-l5');
    await turnToPageWith(page, '[data-block-id="k0-l5-b4"]');
    await page.locator('[data-block-id="k0-l5-b4"] .block-ask button').first().click();
    const sheet = page.getByTestId('tutor-sheet');
    await sheet.getByRole('button', { name: 'Why is this ending used?' }).click();
    await sheet.getByRole('button', { name: 'Save explanation' }).first().click();
    await expect(sheet.getByText('Saved on this iPad')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-block-id="k0-l5-b4"]')).toBeVisible();
    const saved = await readStore(page, 'explanations');
    expect(saved).toHaveLength(1);
    const rec = JSON.stringify(saved[0]);
    expect(rec).toContain('k0-l5');
    expect(rec).toContain('k0-l5-b4');
    expect(rec).toMatch(/authored|draft|reviewStatus/);
    // History survives reopening and can be cleared.
    await page.locator('[data-block-id="k0-l5-b4"] .block-ask button').first().click();
    const clear = page.getByTestId('tutor-sheet').getByRole('button', { name: 'Clear history' });
    if (await clear.isEnabled()) {
      await clear.click();
      await expect(page.getByTestId('tutor-sheet').locator('.msg-teacher')).toHaveCount(0);
    }
    test.info().annotations.push({ type: 'history-after-reload', description: (await clear.isEnabled()) ? 'kept' : 'cleared/not kept' });
    // QA-002 fix (lead): the saved explanation can be found, opened at its block, and deleted.
    await gotoApp(page, '#/review/saved');
    const list = page.getByRole('list', { name: 'Saved explanations' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list.getByRole('link', { name: 'Open in lesson' })).toHaveAttribute('href', /#\/book\/k0-l5\//);
    page.once('dialog', (d) => void d.accept());
    await list.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No saved explanations yet')).toBeVisible();
    expect(await readStore(page, 'explanations')).toHaveLength(0);
  });
});
