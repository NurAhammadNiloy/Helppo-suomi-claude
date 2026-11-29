import { describe, expect, it } from 'vitest';
import { INK_SCHEMA_VERSION, type InkPage } from '@/contracts/ink';
import { parseInkPage, serializeInkPage, isValidInkPage } from '@/ink/core/serialize';

const page: InkPage = {
  id: 'note:pg-1',
  documentId: 'nb-1',
  templateVersion: 1,
  contentRevision: 3,
  width: 768,
  height: 1024,
  revision: 7,
  updatedAt: 1700000000000,
  schemaVersion: INK_SCHEMA_VERSION,
  strokes: [
    {
      id: 's1',
      tool: 'pen',
      color: '#1d1d1f',
      width: 2,
      opacity: 1,
      createdAt: 1700000000000,
      hasPressure: true,
      points: [
        { x: 10.5, y: 20.25, t: 0, pressure: 0.31, tiltX: 12, tiltY: -4 },
        { x: 12, y: 22, t: 8, pressure: 0.4, tiltX: 12, tiltY: -4 },
      ],
    },
    { id: 's2', tool: 'highlighter', color: '#ffd84d', width: 16, opacity: 0.35, createdAt: 1, points: [{ x: 1, y: 1, t: 0 }] },
  ],
};

describe('InkPage serialization', () => {
  it('round-trips exactly', () => {
    const json = serializeInkPage(page);
    expect(parseInkPage(json)).toEqual(page);
    expect(parseInkPage(JSON.parse(json))).toEqual(page);
  });

  it('rejects invalid data (duplicate ids, bad colour, non-monotonic t, newer schema)', () => {
    expect(isValidInkPage({ ...page, strokes: [page.strokes[0], page.strokes[0]] })).toBe(false);
    expect(isValidInkPage({ ...page, strokes: [{ ...page.strokes[0]!, color: 'red' }] })).toBe(false);
    expect(
      isValidInkPage({ ...page, strokes: [{ ...page.strokes[0]!, points: [{ x: 0, y: 0, t: 5 }, { x: 1, y: 1, t: 2 }] }] }),
    ).toBe(false);
    expect(() => parseInkPage({ ...page, schemaVersion: INK_SCHEMA_VERSION + 1 })).toThrow(/newer/);
    expect(() => parseInkPage('{not json')).toThrow();
  });
});
