/** Exam masking (§7, HELP-07 exam half). */
import { expect, test } from '@playwright/test';
import { gotoApp } from './helpers';

test.describe('K1 chapter test', () => {
  test('no hints/reveal/Ask/correctness before submit; Ask disabled in book; submit shows score + corrections', async ({ page }) => {
    await gotoApp(page, '#/tests/k1');
    await page.getByRole('button', { name: 'Start the test' }).click();
    const active = page.locator('[data-exam-mode="active"]');
    await expect(active).toBeVisible();
    const items = active.locator('[data-exam-item]');
    const n = await items.count();
    expect(n).toBeGreaterThan(10);

    const forbiddenButtons = active.getByRole('button', { name: /hint|show answer|show model|reveal|ask my teacher|i think my answer is right/i });
    await expect(forbiddenButtons).toHaveCount(0);
    const html = await active.innerHTML();
    for (const s of ['Correct answer', 'Model answer', 'ok-text', 'data-state="correct"', 'data-state="wrong"', 'mask-cover', 'tutor-sheet']) {
      expect(html, `exam DOM leaks "${s}"`).not.toContain(s);
    }

    // Typing an answer gives no correctness feedback.
    const firstInput = active.locator('input[type="text"]').first();
    if (await firstInput.count()) {
      await firstInput.fill('xyz');
      await firstInput.press('Enter');
      expect(await active.innerHTML()).not.toMatch(/not right|Correct\.|error-text/);
    }

    // Leaving to the book during the exam: banner shown and Ask is off.
    await gotoApp(page, '#/book/k1-l3');
    await expect(page.getByText('A test is in progress')).toBeVisible();
    const askEnabled = await page.locator('.block-ask button:not([disabled]):not([aria-disabled="true"])').count();
    expect(askEnabled, 'Ask buttons must be disabled/absent while an exam is active').toBe(0);
    await page.getByRole('link', { name: 'Continue test' }).click();
    await expect(page.locator('[data-exam-mode="active"]')).toBeVisible();
    // Answer persisted across navigation.
    if (await firstInput.count()) await expect(page.locator('[data-exam-mode="active"] input[type="text"]').first()).toHaveValue('xyz');

    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, submit' }).click();
    const done = page.locator('[data-exam-mode="submitted"]');
    await expect(done).toBeVisible();
    await expect(done).toContainText(/\d+ \/ \d+ correct/);
    await expect(done.locator('[data-correction]')).toHaveCount(n);
    await expect(done.getByText('Correct answer:').first()).toBeVisible();
  });
});
