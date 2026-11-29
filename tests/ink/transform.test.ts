import { describe, expect, it } from 'vitest';
import { anchoredScroll, centeringMargin, clampToPage, clampZoom, clientToPage, docPointAt, pageToClient } from '@/ink/input/transform';

describe('client → page mapping', () => {
  it('maps through the page box rect at fit scale', () => {
    // page 768 wide shown 1024 CSS px wide (scale 1.3333) at left 12, top 80
    const rect = { left: 12, top: 80, width: 1024, height: 1365.33 };
    const p = clientToPage(12 + 512, 80 + 100, rect, 768);
    expect(p.scale).toBeCloseTo(1024 / 768);
    expect(p.x).toBeCloseTo(384);
    expect(p.y).toBeCloseTo(75);
  });

  it('is correct after scrolling (rect moves) and at 200% zoom', () => {
    const scale = 2;
    const scrolled = { left: -300, top: -1500, width: 768 * scale, height: 1024 * scale };
    const p = clientToPage(100, 200, scrolled, 768);
    expect(p.x).toBeCloseTo((100 + 300) / 2);
    expect(p.y).toBeCloseTo((200 + 1500) / 2);
    const back = pageToClient(p.x, p.y, scrolled, 768);
    expect(back.x).toBeCloseTo(100);
    expect(back.y).toBeCloseTo(200);
  });

  it('works at 50% zoom with a centering offset', () => {
    const rect = { left: 200, top: 10, width: 384, height: 512 };
    expect(clientToPage(200 + 192, 10 + 256, rect, 768)).toMatchObject({ x: 384, y: 512, scale: 0.5 });
  });

  it('clamps points to the page where the stroke began', () => {
    expect(clampToPage({ x: -5, y: 2000 }, 768, 1024)).toEqual({ x: 0, y: 1024 });
  });

  it('clamps zoom to 0.5–3', () => {
    expect(clampZoom(10)).toBe(3);
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(NaN)).toBe(1);
  });
});

describe('zoom anchor preservation', () => {
  it('keeps the document point under the anchor after zooming', () => {
    const scrollerOrigin = { x: 0, y: 60 };
    const anchor = { x: 400, y: 500 };
    const oldScale = 1.3;
    const oldScroll = { left: 0, top: 2000 };
    const doc = docPointAt({ client: anchor, scrollerOrigin, scroll: oldScroll, contentLeft: 0, scale: oldScale });
    const newScale = 2.6;
    const s = anchoredScroll({ doc, client: anchor, scrollerOrigin, contentLeft: 0, scale: newScale });
    const after = docPointAt({ client: anchor, scrollerOrigin, scroll: { left: s.scrollLeft, top: s.scrollTop }, contentLeft: 0, scale: newScale });
    expect(after.x).toBeCloseTo(doc.x);
    expect(after.y).toBeCloseTo(doc.y);
  });

  it('accounts for horizontal centering when zoomed out', () => {
    const vw = 1024;
    const scale = 0.6;
    const contentLeft = centeringMargin(vw, 792 * scale);
    expect(contentLeft).toBeGreaterThan(0);
    const doc = { x: 100, y: 300 };
    const client = { x: 500, y: 100 };
    const s = anchoredScroll({ doc, client, scrollerOrigin: { x: 0, y: 0 }, contentLeft, scale });
    const after = docPointAt({ client, scrollerOrigin: { x: 0, y: 0 }, scroll: { left: s.scrollLeft, top: s.scrollTop }, contentLeft, scale });
    // scrollLeft is clamped at 0 when content is narrower; y must still match.
    expect(after.y).toBeCloseTo(doc.y);
  });
});
