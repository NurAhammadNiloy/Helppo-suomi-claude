import { describe, expect, it } from 'vitest';
import { gradeChoice, gradeTyped, normalizeAnswer } from '@/learning/grading';

const ex = (acceptedAnswers: string[], mistakes?: { match: string; feedback: string }[]) => ({ acceptedAnswers, mistakes });

describe('normalizeAnswer', () => {
  it('applies NFC, trims, collapses whitespace, lowercases', () => {
    expect(normalizeAnswer('  Minä   OLEN\topiskelija ')).toBe('minä olen opiskelija');
    // decomposed ä (a + combining diaeresis) equals precomposed ä
    expect(normalizeAnswer('minä')).toBe(normalizeAnswer('minä'));
  });
  it('ignores final . ! ? and commas (by default)', () => {
    expect(normalizeAnswer('Kiitos!')).toBe('kiitos');
    expect(normalizeAnswer('Kiitos...')).toBe('kiitos');
    expect(normalizeAnswer('Hei, Aino?')).toBe('hei aino');
    expect(normalizeAnswer('Hei, Aino', { ignoreCommas: false })).toBe('hei, aino');
  });
  it('never alters letters', () => {
    expect(normalizeAnswer('ÄÖÅ')).toBe('äöå');
    expect(normalizeAnswer('tuuli')).not.toBe(normalizeAnswer('tuli'));
  });
});

describe('gradeTyped', () => {
  it('accepts curated alternatives (pronoun drop)', () => {
    const e = ex(['Minä olen opiskelija.', 'Olen opiskelija.']);
    expect(gradeTyped('minä olen opiskelija', e).status).toBe('correct');
    expect(gradeTyped('Olen opiskelija', e).status).toBe('correct');
    expect(gradeTyped('Olen opiskelija.', e).matched).toBe('Olen opiskelija.');
  });
  it('rejects missing diacritics with a dots diagnostic (no acceptance)', () => {
    const g = gradeTyped('Mina olen opiskelija', ex(['Minä olen opiskelija.']));
    expect(g.status).toBe('incorrect');
    expect(g.diagnostic).toMatch(/dots/);
  });
  it('preserves long sounds: tuli ≠ tuuli ≠ tulli', () => {
    expect(gradeTyped('tuli', ex(['tuuli'])).status).toBe('incorrect');
    expect(gradeTyped('tuli', ex(['tuuli'])).diagnostic).toMatch(/long sounds/);
    expect(gradeTyped('tulli', ex(['tuli'])).status).toBe('incorrect');
    expect(gradeTyped('kitos', ex(['kiitos'])).status).toBe('incorrect');
  });
  it('rejects wrong endings and conjugations (no fuzzy matching)', () => {
    expect(gradeTyped('En opiskelen', ex(['En opiskele.'])).status).toBe('incorrect');
    expect(gradeTyped('En opiskele', ex(['En opiskele.'])).status).toBe('correct');
    expect(gradeTyped('on', ex(['olen'])).status).toBe('incorrect');
    expect(gradeTyped('olen', ex(['on'])).status).toBe('incorrect');
    expect(gradeTyped('opiskelija', ex(['opiskelen'])).status).toBe('incorrect');
    expect(gradeTyped('talosta', ex(['talossa'])).status).toBe('incorrect');
  });
  it('returns mistake-specific feedback by normalized equality', () => {
    const e = ex(['olen'], [{ match: 'on', feedback: 'with minä use olen' }]);
    expect(gradeTyped(' On. ', e)).toMatchObject({ status: 'incorrect', feedback: 'with minä use olen' });
    expect(gradeTyped('ole', e).feedback).toBeUndefined();
  });
  it('treats empty input as no attempt', () => {
    expect(gradeTyped('   ', ex(['olen'])).status).toBe('empty');
    expect(gradeTyped('?!.', ex(['olen'])).status).toBe('empty');
  });
});

describe('gradeChoice', () => {
  it('grades by index', () => {
    expect(gradeChoice(1, 1).status).toBe('correct');
    expect(gradeChoice(0, 1).status).toBe('incorrect');
    expect(gradeChoice(null, 1).status).toBe('empty');
  });
});
