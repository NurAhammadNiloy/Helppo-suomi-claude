// Layout check: measures every textbook page in WebKit via the print route (needs `npx vite --port 5199` running).
// Usage: node scripts/measure-pages.mjs . out.json
import { webkit } from '@playwright/test';
import { readdirSync, writeFileSync } from 'node:fs';
const root = process.argv[2], out = process.argv[3];
const ids = readdirSync(root + '/content/lessons').map((f) => f.replace('.json', ''));
const b = await webkit.launch(); const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
const res = {};
for (const id of ids) {
  await p.goto(`http://localhost:5199/#/print/${id}`); await p.waitForSelector('.lesson-page', { timeout: 15000 });
  // Measure only after fonts and every illustration have loaded (unloaded images measure 0 px tall).
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); });
  await p.waitForTimeout(300);
  res[id] = await p.$$eval('.lesson-page', (pages) => pages.map((pg) => {
    const inner = pg.firstElementChild; const top = inner.getBoundingClientRect().top;
    return { pageId: pg.dataset.pageId, pageHeight: +pg.dataset.pageHeight, contentHeight: inner.offsetHeight,
      blocks: [...pg.querySelectorAll('[data-block-id]')].filter((e) => !e.parentElement.closest('[data-block-id]')).map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.blockId, top: r.top - top, bottom: r.bottom - top }; }) };
  }));
}
await b.close(); writeFileSync(out, JSON.stringify(res));
const over = Object.values(res).flat().filter((x) => x.contentHeight + 34 > x.pageHeight);
console.log('pages', Object.values(res).flat().length, 'overflow', over.length, over.map((x) => `${x.pageId}:${x.contentHeight}/${x.pageHeight}`).join(' '));
