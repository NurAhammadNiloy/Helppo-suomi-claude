/**
 * Independent grading fixtures written by the A3 reviewer (tests/fixtures/grading-k0-k1.json),
 * run against the real grader and the real course content.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gradeTyped } from '@/learning/grading';

type Fixture = { exerciseId: string; answer: string; expected: boolean; note?: string; knownDefect?: string };
const root = join(__dirname, '..', '..');
const fixtures: Fixture[] = JSON.parse(readFileSync(join(root, 'tests', 'fixtures', 'grading-k0-k1.json'), 'utf8'));
const exercises = new Map<string, { acceptedAnswers?: string[]; mistakes?: { match: string; feedback: string }[] }>();
for (const f of readdirSync(join(root, 'content', 'lessons'))) {
  const lesson = JSON.parse(readFileSync(join(root, 'content', 'lessons', f), 'utf8'));
  for (const e of lesson.exercises ?? []) exercises.set(e.id, e);
}

describe('A3 grading fixtures (K0–K1)', () => {
  it('has fixtures for existing exercises', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(40);
    for (const f of fixtures) expect(exercises.has(f.exerciseId), f.exerciseId).toBe(true);
  });
  for (const f of fixtures) {
    it(`${f.exerciseId}: "${f.answer}" → ${f.expected ? 'accepted' : 'rejected'}`, () => {
      const ex = exercises.get(f.exerciseId)!;
      const r = gradeTyped(f.answer, { acceptedAnswers: ex.acceptedAnswers ?? [], mistakes: ex.mistakes });
      expect(r.status === 'correct', f.note ?? '').toBe(f.expected);
    });
  }
});

describe('grader rules from review', () => {
  const ex = { acceptedAnswers: ['Hän on Suomessa.', 'Anteeksi, en ymmärrä.'], mistakes: [{ match: 'Hän on suomessa.', feedback: 'Country names start with a capital letter.' }] };
  it('accepts a sentence boundary instead of a comma (R-003)', () => {
    expect(gradeTyped('Anteeksi. En ymmärrä.', ex).status).toBe('correct');
  });
  it('never scores capitals, but reminds about a capital inside the sentence (R-013)', () => {
    expect(gradeTyped('hän on Suomessa', ex).diagnostic).toBeUndefined();
    const r = gradeTyped('Hän on suomessa.', ex);
    expect(r.status).toBe('correct');
    expect(r.diagnostic).toMatch(/capital/);
  });
});
