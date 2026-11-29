import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateContent, checkMarkup } from '@/content/validate';
import { buildIndex, plainText } from '@/content/index';

const root = join(__dirname, '..', '..', 'content');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
function loadRaw() {
  const lessons = readdirSync(join(root, 'lessons')).filter((f) => f.endsWith('.json')).map((f) => readJson(join(root, 'lessons', f)));
  return {
    course: readJson(join(root, 'course.json')),
    lessons,
    illustrations: readdirSync(join(root, 'illustrations')).filter((f) => /^index.*\.json$/.test(f)).flatMap((f) => readJson(join(root, 'illustrations', f))),
    illustrationFiles: readdirSync(join(root, 'illustrations')).filter((f) => f.endsWith('.svg')),
  };
}

describe('course content (real files)', () => {
  it('passes validation with no errors', () => {
    const r = validateContent(loadRaw());
    expect(r.errors).toEqual([]);
  });
  it('builds an index with every referenced block', () => {
    const raw = loadRaw();
    const idx = buildIndex(raw.course, raw.lessons, raw.illustrations, {});
    expect(idx.orderedLessons.length).toBeGreaterThan(0);
    for (const l of idx.orderedLessons) for (const p of l.pages) for (const b of p.blocks) expect(idx.blocks.get(b.id)?.pageId).toBe(p.id);
  });
});

describe('validator rejects bad content', () => {
  it('detects duplicate ids, missing refs and cycles', () => {
    const raw = loadRaw();
    const l = structuredClone(raw.lessons[0]);
    l.prerequisiteIds = [l.id];
    l.pages[0].blocks.push({ ...l.pages[0].blocks[0] });
    l.pages[0].blocks.push({ id: 'zz-missing', type: 'exercise', exerciseId: 'ex-does-not-exist' });
    const r = validateContent({ ...raw, lessons: [l, ...raw.lessons.slice(1)] });
    expect(r.errors.some((e) => e.includes('duplicate id'))).toBe(true);
    expect(r.errors.some((e) => e.includes('ex-does-not-exist'))).toBe(true);
    expect(r.errors.some((e) => e.includes('circular'))).toBe(true);
  });
  it('rejects invalid exercise configs', () => {
    const raw = loadRaw();
    const l = structuredClone(raw.lessons[0]);
    const choice = l.exercises.find((e: { kind: string }) => e.kind === 'choice');
    choice.correctIndex = 9;
    const r = validateContent({ ...raw, lessons: [l, ...raw.lessons.slice(1)] });
    expect(r.errors.some((e) => e.includes('correctIndex'))).toBe(true);
  });
  it('checks markup', () => {
    expect(checkMarkup('{opiskel|en}')).toBeNull();
    expect(checkMarkup('{opiskel|en')).not.toBeNull();
    expect(checkMarkup('<b>x</b>')).not.toBeNull();
  });
  it('plainText strips markup', () => {
    expect(plainText('Minä {opiskel|en} *suomea*. {!En} ole.')).toBe('Minä opiskelen suomea. En ole.');
  });
});
