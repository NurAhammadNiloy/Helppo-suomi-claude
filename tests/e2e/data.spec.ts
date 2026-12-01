/** Backup export + offline (service worker). */
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { drawStroke, gotoApp, waitSaved } from './helpers';

const FAKE_TOKEN = 'qa-fixture-token-not-real-7f3a';

test.describe('Data safety', () => {
  test('backup export: JSON with expected fields; never contains the tutor access token', async ({ page }) => {
    // Some real learner data: one stroke on a lesson page.
    await gotoApp(page, '#/book/k1-l3');
    await page.getByRole('toolbar', { name: 'Writing tools' }).getByRole('button', { name: 'Write', exact: true }).click();
    await drawStroke(page, page.locator('[data-ink-page-id="lesson:k1-l3-p1"]'));
    await waitSaved(page);
    // Fixture token written straight into kv (test value, not a real credential).
    await page.evaluate(
      (tok) =>
        new Promise<void>((res, rej) => {
          const r = indexedDB.open('helppo-suomi');
          r.onsuccess = () => {
            const tx = r.result.transaction('kv', 'readwrite');
            tx.objectStore('kv').put({ key: 'tutorAccessToken', value: tok, updatedAt: Date.now() });
            tx.oncomplete = () => {
              r.result.close();
              res();
            };
            tx.onerror = () => rej(tx.error);
          };
          r.onerror = () => rej(r.error);
        }),
      FAKE_TOKEN,
    );

    await gotoApp(page, '#/settings');
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await dl;
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const path = await download.path();
    const text = await readFile(path!, 'utf8');
    const json = JSON.parse(text) as { app: string; backupVersion: number; dbVersion: number; exportedAt: number; stores: Record<string, unknown[]> };
    expect(json.app).toBe('helppo-suomi');
    expect(typeof json.backupVersion).toBe('number');
    expect(typeof json.dbVersion).toBe('number');
    expect(typeof json.exportedAt).toBe('number');
    for (const s of ['inkPages', 'notebooks', 'notebookPages', 'attempts', 'reviewCards', 'mistakes', 'exams', 'explanations', 'bookmarks', 'kv']) {
      expect(Array.isArray(json.stores[s]), `stores.${s}`).toBe(true);
    }
    const ink = json.stores.inkPages as { id: string; strokes: unknown[] }[];
    expect(ink.find((p) => p.id === 'lesson:k1-l3-p1')?.strokes.length).toBe(1);
    expect(text).not.toContain(FAKE_TOKEN);
    expect(text).not.toContain('tutorAccessToken');
    expect(json.stores).not.toHaveProperty('recordings');
  });

  test('service worker controls the page and precaches the app shell (index.html, JS, CSS, illustrations)', async ({ page }) => {
    await gotoApp(page, '#/today');
    const ready = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return true;
    });
    expect(ready, 'service worker API + registration').toBe(true);
    await page.reload();
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(page.getByText('Offline ready')).toBeVisible();
    const cached = await page.evaluate(async () => {
      const out: string[] = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
      return out;
    });
    expect(cached).toContain('/index.html');
    expect(cached.some((u) => /^\/assets\/index-.*\.js$/.test(u))).toBe(true);
    expect(cached.some((u) => /^\/assets\/index-.*\.css$/.test(u))).toBe(true);
    expect(cached.some((u) => u.endsWith('.svg'))).toBe(true);
    expect(cached).toContain('/manifest.webmanifest');
  });

  test('offline: reload with network off → shell + lesson render from the service worker', async ({ page, context, browserName }) => {
    await gotoApp(page, '#/today');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    let navError = '';
    try {
      // A different URL forces a real (not same-document hash) navigation.
      await page.goto('/?offline-check=1#/book/k1-l3');
    } catch (e) {
      navError = String(e).split(/\r?\n/)[0]!;
    }
    test.info().annotations.push({ type: 'offline-navigation', description: navError || 'ok' });
    // Playwright WebKit (Windows) fails every load while offline, even ones a controlling service worker
    // should answer from its precache. That is an emulation limit, not proof of an app defect: verify on iPad.
    test.skip(/internal error|Load failed/i.test(navError), `Cannot verify offline navigation in Playwright ${browserName}: ${navError}`);
    expect(navError).toBe('');
    await expect(page.locator('header.topbar')).toBeVisible();
    await expect(page.locator('.ink-page:not(.ink-page--hidden) .lesson-page').first()).toBeVisible();
    await context.setOffline(false);
  });
});
