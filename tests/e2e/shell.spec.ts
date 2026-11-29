import { expect, test } from '@playwright/test';
import { gotoApp, watchErrors } from './helpers';

test.describe('App shell', () => {
  test('loads; 5 destinations + Settings reachable; no console errors', async ({ page }) => {
    const errors = watchErrors(page);
    await gotoApp(page, '#/today');
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Main' });
    const expectations: [string, RegExp, string][] = [
      ['Book', /#\/book$/, 'Book'],
      ['Notebook', /#\/notebook$/, 'Notebooks'],
      ['Review', /#\/review$/, 'Review'],
      ['Tests', /#\/tests$/, 'Tests'],
      ['Today', /#\/today$/, 'Today'],
    ];
    for (const [link, url, heading] of expectations) {
      await nav.getByRole('link', { name: link, exact: true }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
      await expect(nav.getByRole('link', { name: link, exact: true })).toHaveAttribute('aria-current', 'page');
    }
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    // Deep routes render too.
    for (const h of ['#/review/mistakes', '#/review/progress', '#/tests/k1', '#/notebook?calibration=1', '#/book/k0-l1']) {
      await gotoApp(page, h);
      await expect(page.locator('main')).not.toBeEmpty();
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('accessibility quick checks: named buttons, 44px ink toolbar targets, reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoApp(page, '#/book/k1-l3');
    await expect(page.getByRole('toolbar', { name: 'Writing tools' })).toBeVisible();

    // Every visible button has an accessible name.
    const unnamed = await page.locator('button:visible').evaluateAll((els) =>
      els
        .filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('title') || b.getAttribute('aria-labelledby')))
        .map((b) => b.outerHTML.slice(0, 120)),
    );
    expect(unnamed, unnamed.join('\n')).toEqual([]);

    // Ink toolbar hit targets are at least 44×44 CSS px (Apple HIG).
    const small = await page.getByRole('toolbar', { name: 'Writing tools' }).locator('button:visible').evaluateAll((els) =>
      els
        .map((b) => ({ n: b.getAttribute('aria-label') || b.textContent?.trim(), r: b.getBoundingClientRect() }))
        .filter((x) => x.r.width < 44 || x.r.height < 44)
        .map((x) => `${x.n}: ${Math.round(x.r.width)}×${Math.round(x.r.height)}`),
    );
    expect(small, small.join('\n')).toEqual([]);

    // Reduced motion: no long transitions/animations remain on visible elements.
    const moving = await page.locator('body *:visible').evaluateAll((els) =>
      els
        .map((e) => {
          const cs = getComputedStyle(e);
          const dur = (s: string) => Math.max(...s.split(',').map((v) => parseFloat(v) * (v.trim().endsWith('ms') ? 1 : 1000) || 0));
          return { e: `${e.tagName.toLowerCase()}.${e.className}`, t: dur(cs.transitionDuration), a: cs.animationName !== 'none' ? dur(cs.animationDuration) : 0 };
        })
        .filter((x) => x.t > 50 || x.a > 50)
        .map((x) => `${x.e} transition ${x.t}ms animation ${x.a}ms`),
    );
    expect(moving, moving.slice(0, 10).join('\n')).toEqual([]);
  });
});
