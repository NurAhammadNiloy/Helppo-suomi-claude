import { expect, test } from '@playwright/test';
import { boxes, gotoApp, watchErrors } from './helpers';

const LESSONS = ['k0-l1', 'k0-l2', 'k0-l3', 'k0-l4', 'k0-l5', 'k0-rev', 'k1-l1', 'k1-l2', 'k1-l3', 'k1-l4', 'k1-l5', 'k1-l6', 'k1-rev'];

test.describe('Book reader', () => {
  test('k1-l3: every page renders, none overflows (data-overflow + __helppoCheckPages)', async ({ page }) => {
    const errors = watchErrors(page);
    await gotoApp(page, '#/book/k1-l3');
    const pages = page.locator('.lesson-page');
    await expect(pages).toHaveCount(6);
    for (const p of await pages.all()) {
      await p.scrollIntoViewIfNeeded();
      await expect(p.locator('[data-block-id]').first()).toBeVisible();
    }
    // Wait for fonts/images so the overflow measurement is final.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const overflowing = await page.locator('.lesson-page[data-overflow="true"]').evaluateAll((els) =>
      els.map((e) => `${e.getAttribute('data-page-id')} content ${e.getAttribute('data-content-height')} > page ${e.getAttribute('data-page-height')}`),
    );
    expect(overflowing, overflowing.join('\n')).toEqual([]);
    const check = await page.evaluate(() => {
      const w = window as unknown as { __helppoCheckPages?: () => { overflow: boolean }[] };
      return w.__helppoCheckPages ? w.__helppoCheckPages() : null;
    });
    expect(check, '__helppoCheckPages should be exposed').not.toBeNull();
    expect((check as { overflow: boolean }[]).filter((x) => x.overflow)).toEqual([]);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('all real K0/K1 lessons: no page overflows', async ({ page }) => {
    test.setTimeout(120_000);
    const bad: string[] = [];
    for (const id of LESSONS) {
      await gotoApp(page, `#/book/${id}`);
      await expect(page.locator('.lesson-page').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState('networkidle');
      const ov = await page.locator('.lesson-page[data-overflow="true"]').evaluateAll((els) =>
        els.map((e) => `${e.getAttribute('data-page-id')} ${e.getAttribute('data-content-height')}/${e.getAttribute('data-page-height')}`),
      );
      bad.push(...ov);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  test('Hide Finnish: hidden text out of a11y tree, unselectable, no reflow; reveal one; reset', async ({ page }) => {
    await gotoApp(page, '#/book/k1-l3');
    const pageBoxes = page.locator('.lesson-page');
    await expect(pageBoxes).toHaveCount(6);
    const before = await boxes(pageBoxes);
    const blocksBefore = await boxes(page.locator('.lesson-page').first().locator('[data-block-id]'));
    // Exercise answers are masked by default; remember that baseline.
    const hiddenAtStart = await page.locator('.lesson-page [data-hidden="true"]').count();

    await page.getByRole('button', { name: 'Hide Finnish', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Hide Finnish', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const hidden = page.locator('.lesson-page [data-hidden="true"]');
    expect(await hidden.count()).toBeGreaterThan(5);

    // Not in the accessibility tree / not visible / not selectable.
    const leaks = await hidden.evaluateAll((els) =>
      els
        .map((e) => {
          const cs = getComputedStyle(e);
          const ariaHidden = !!e.closest('[aria-hidden="true"]');
          const sel = cs.userSelect === 'none' || (cs as unknown as { webkitUserSelect?: string }).webkitUserSelect === 'none';
          return { t: (e.textContent ?? '').trim().slice(0, 40), ok: ariaHidden && cs.visibility === 'hidden' && sel };
        })
        .filter((x) => !x.ok)
        .map((x) => x.t),
    );
    expect(leaks, leaks.join('\n')).toEqual([]);
    // Warm-up (k1-l3-b3) and dialogue (k1-l3-b4) Finnish lines must not be in the accessible tree.
    // (Finnish quoted inline inside English rule/callout prose is NOT masked by design — see QA.md.)
    const warm = await page.locator('[data-block-id="k1-l3-b3"]').ariaSnapshot();
    expect(warm).not.toContain('Minä olen opiskelija');
    expect(warm).toContain('I am a student');
    const dlg = await page.locator('[data-block-id="k1-l3-b4"]').ariaSnapshot();
    expect(dlg).not.toContain('Minä olen kotona');
    expect(dlg).toContain('at home');
    // Selecting the whole page must not include hidden text.
    const selected = await page.evaluate(() => {
      const p = document.querySelector('.lesson-page')!;
      const r = document.createRange();
      r.selectNodeContents(p);
      const s = window.getSelection()!;
      s.removeAllRanges();
      s.addRange(r);
      const out = s.toString();
      s.removeAllRanges();
      return out;
    });
    const hiddenTexts = (await page.locator('.lesson-page').first().locator('[data-hidden="true"]').allTextContents()).map((t) => t.trim()).filter((t) => t.length > 6);
    const selLeaks = hiddenTexts.filter((t) => selected.includes(t));
    // NOTE: programmatic Range selection ignores user-select in WebKit; we record but do not fail on it here.
    test.info().annotations.push({ type: 'selection-leak-programmatic', description: `${selLeaks.length}/${hiddenTexts.length}` });

    // No reflow: page boxes and block positions identical.
    expect(await boxes(pageBoxes)).toEqual(before);
    expect(await boxes(page.locator('.lesson-page').first().locator('[data-block-id]'))).toEqual(blocksBefore);

    // Reveal one item.
    const firstSlot = page.locator('.lesson-page .mask-slot[data-masked="true"]').first();
    const slotId = await firstSlot.getAttribute('data-mask-id');
    await firstSlot.locator('.mask-cover').click();
    const slot = page.locator(`.mask-slot[data-mask-id="${slotId}"]`).first();
    await expect(slot).toHaveAttribute('data-masked', 'false');
    await expect(slot.locator('.mask-content')).toBeVisible();
    expect(await boxes(pageBoxes)).toEqual(before);

    // Reset re-hides individually revealed items (mode stays Hide Finnish).
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(slot).toHaveAttribute('data-masked', 'true');
    // Show both clears masks.
    await page.getByRole('button', { name: 'Show both', exact: true }).click();
    await expect(page.locator('.lesson-page [data-hidden="true"]')).toHaveCount(hiddenAtStart);
    expect(await boxes(pageBoxes)).toEqual(before);
  });
});
