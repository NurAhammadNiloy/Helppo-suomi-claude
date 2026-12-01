import { expect, test } from '@playwright/test';
import { gotoApp, readStore } from './helpers';

test.describe('Exercises + mistake log', () => {
  test('fill-blank correct and incorrect give feedback; wrong one is logged; Show answer logs nothing', async ({ page }) => {
    await gotoApp(page, '#/book/k0-l5');

    // Correct: "Minä olen ___." → opiskelija
    const ok = page.locator('[data-exercise-id="ex-k0-l5-3"]');
    await ok.scrollIntoViewIfNeeded();
    await ok.getByRole('textbox', { name: 'Missing word' }).fill('opiskelija');
    await ok.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(ok.locator('.ex-panel')).toContainText(/correct|right|well done|yes/i);
    await expect(ok.getByRole('textbox', { name: 'Missing word' })).toBeDisabled();

    // Incorrect with a known common mistake: "Minä ___ suomea." → opiskelija (should be opiskelen)
    const bad = page.locator('[data-exercise-id="ex-k0-l5-15"]');
    await bad.scrollIntoViewIfNeeded();
    await bad.getByRole('textbox', { name: 'Missing word' }).fill('opiskelija');
    await bad.getByRole('button', { name: 'Check', exact: true }).click();
    // UX-01: first wrong try gives a hint only — the authored feedback (which can contain the answer) waits.
    await expect(bad.locator('.ex-panel')).toContainText('Try once more');
    await expect(bad.locator('.ex-panel')).not.toContainText('opiskelija is a person');
    await bad.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(bad.locator('.ex-panel')).toContainText('opiskelija is a person');

    // Reveal without answering: must NOT create a mistake.
    const rev = page.locator('[data-exercise-id="ex-k0-l5-15"]').page().locator('[data-kind="translate"]').first();
    await rev.scrollIntoViewIfNeeded();
    const revId = await rev.getAttribute('data-exercise-id');
    await rev.getByRole('button', { name: 'Show answer', exact: true }).click();
    await expect(rev.locator('.ex-panel')).not.toContainText('Your feedback appears here.');

    await expect.poll(async () => ((await readStore(page, 'mistakes')) as { exerciseId: string }[]).map((m) => m.exerciseId).sort()).toEqual(['ex-k0-l5-15']);
    const mistakes = (await readStore(page, 'mistakes')) as { exerciseId: string }[];
    expect(mistakes.find((m) => m.exerciseId === revId)).toBeUndefined();

    await gotoApp(page, '#/review/mistakes');
    const items = page.locator('[data-mistake-id]');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(/opiskel/);
  });
});
