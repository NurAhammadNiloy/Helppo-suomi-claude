import { expect, test } from '@playwright/test';
import { boxes, gotoApp, pageMenu, turnToPageWith, watchErrors } from './helpers';

const LESSONS = ['k0-l1', 'k0-l2', 'k0-l3', 'k0-l4', 'k0-l5', 'k0-rev', 'k1-l1', 'k1-l2', 'k1-l3', 'k1-l4', 'k1-l5', 'k1-l6', 'k1-rev'];

test.describe('Book reader', () => {
  test('k1-l3: every page renders, none overflows (data-overflow + __helppoCheckPages)', async ({ page }) => {
    const errors = watchErrors(page);
    await gotoApp(page, '#/book/k1-l3');
    // Repaginated to the fixed 768 x 1086 book page: k1-l3 has 17 pages. Book view: turn to each one.
    const pages = page.locator('.lesson-page');
    await expect(pages).toHaveCount(17);
    for (const id of await pages.evaluateAll((els) => els.map((e) => e.getAttribute('data-page-id')))) {
      const p = await turnToPageWith(page, `.lesson-page[data-page-id="${id}"]`);
      await expect(p.locator('[data-block-id]').first()).toBeVisible();
      await expect(p).toHaveAttribute('data-page-height', '1086');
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
    await expect(pageBoxes).toHaveCount(17);
    const before = await boxes(pageBoxes);
    const blocksBefore = await boxes(page.locator('.lesson-page').first().locator('[data-block-id]'));
    // Exercise answers are masked by default; remember that baseline.
    const hiddenAtStart = await page.locator('.lesson-page [data-hidden="true"]').count();

    const menu = await pageMenu(page);
    await menu.getByRole('button', { name: 'Hide Finnish', exact: true }).click();
    await expect(menu.getByRole('button', { name: 'Hide Finnish', exact: true })).toHaveAttribute('aria-pressed', 'true');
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
    // The dialogue starts on the 2nd page (hidden in portrait until turned to).
    await turnToPageWith(page, '[data-block-id="k1-l3-b4"]');
    const dlg = await page.locator('[data-block-id="k1-l3-b4"]').ariaSnapshot();
    expect(dlg).not.toContain('Minä olen kotona');
    expect(dlg).toContain('at home');
    await turnToPageWith(page, '.lesson-page[data-page-id="k1-l3-p1"]');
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
    await (await pageMenu(page)).getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(slot).toHaveAttribute('data-masked', 'true');
    // Show both clears masks.
    await (await pageMenu(page)).getByRole('button', { name: 'Show both', exact: true }).click();
    await expect(page.locator('.lesson-page [data-hidden="true"]')).toHaveCount(hiddenAtStart);
    expect(await boxes(pageBoxes)).toEqual(before);
  });
  test('book view: arrows, keyboard, swipe, page strip and deep links turn pages; ink ids stay lesson:<pageId>', async ({ page }) => {
    const errors = watchErrors(page);
    await gotoApp(page, '#/book/k1-l3');
    const ids = await page.locator('.lesson-page').evaluateAll((els) => els.map((e) => e.getAttribute('data-page-id')!));
    expect(ids).toHaveLength(17);
    const doc = page.locator('.ink-doc');
    const step = (await doc.getAttribute('data-spread')) === '2' ? 2 : 1;
    const open = (i: number) => expect(page.locator(`.ink-page:not(.ink-page--hidden)[data-ink-page-id="lesson:${ids[i]}"]`)).toBeVisible();
    await open(0);
    await expect(page.locator('.book-indicator')).toHaveText(step === 2 ? '1–2 / 17' : '1 / 17');
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    await page.getByRole('button', { name: 'Next page' }).click();
    await open(step);
    await expect(page).toHaveURL(new RegExp(`#/book/k1-l3/${ids[step]}$`));
    await page.keyboard.press('ArrowRight');
    await open(2 * step);
    await page.keyboard.press('ArrowLeft');
    await open(step);
    await page.getByRole('button', { name: 'Previous page' }).click();
    await open(0);

    // Synthetic one-finger swipe (touch events). Not a real iPad gesture: see docs/IPAD_TEST.md.
    const swiped = await doc.evaluate((el) => {
      if (typeof Touch === 'undefined' || typeof TouchEvent === 'undefined') return false;
      const r = el.getBoundingClientRect();
      const mk = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: r.top + r.height / 2 });
      const a = mk(r.left + r.width * 0.7);
      const b = mk(r.left + r.width * 0.2);
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [a], targetTouches: [a], changedTouches: [a], bubbles: true, cancelable: true }));
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [b], bubbles: true, cancelable: true }));
      return true;
    }).catch(() => false);
    test.info().annotations.push({ type: 'synthetic-swipe', description: swiped ? 'dispatched' : 'TouchEvent unavailable in this browser' });
    if (swiped) await open(step);

    // Deep link into the open lesson, then the page strip.
    await page.evaluate(() => { window.location.hash = '#/book/k1-l3/k1-l3-p4'; });
    await open(ids.indexOf('k1-l3-p4'));
    await page.locator('.book-indicator').click();
    const strip = page.getByRole('dialog', { name: 'All pages' });
    await expect(strip).toBeVisible();
    await strip.getByRole('button', { name: /^1\b/ }).first().click();
    await expect(strip).toHaveCount(0);
    await open(0);
    expect(await page.locator('[data-ink-page-id]').evaluateAll((els) => els.every((e) => /^lesson:k1-l3-p\d+(-[a-z])?$/.test(e.getAttribute('data-ink-page-id')!)))).toBe(true);
    expect(errors, errors.join('\n')).toEqual([]);
  });
});
