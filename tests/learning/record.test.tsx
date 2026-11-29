import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import { freshDB } from './dbReset';
import { fx, fixtureLesson } from '../ui/fixtureLesson';
import { completeLesson, overrideAttempt, recordAttempt, shouldLogMistake } from '@/learning/record';
import { attemptsRepo, cardsRepo, mistakesRepo } from '@/storage/repos';
import { ExerciseView } from '@/learning/exercises/ExerciseView';
import { computeProgress } from '@/learning/review/ReviewPage';

beforeEach(() => freshDB());
afterEach(() => cleanup());

const base = (exId: string) => ({ exercise: fx(exId), hintsUsed: 0, mode: 'practice' as const, promptText: 'p', modelAnswer: 'olen' });

describe('attempt + mistake recording', () => {
  it('never logs a mistake for revealed-without-attempt', async () => {
    expect(shouldLogMistake('revealed')).toBe(false);
    const r = await recordAttempt({ ...base('ex-fx-fill'), answer: '', result: 'revealed' });
    expect(r.mistake).toBeUndefined();
    expect(await mistakesRepo.all()).toHaveLength(0);
    expect(await attemptsRepo.all()).toHaveLength(1);
    expect(await cardsRepo.all()).toHaveLength(0); // revealing does not create a review card
  });
  it('logs mistakes for incorrect objective and partial/incorrect self-assessed results', async () => {
    await recordAttempt({ ...base('ex-fx-fill'), answer: 'on', result: 'incorrect' });
    await recordAttempt({ ...base('ex-fx-hand'), answer: 'x', result: 'self-partial' });
    await recordAttempt({ ...base('ex-fx-hand'), answer: 'x', result: 'self-correct' });
    const ms = await mistakesRepo.all();
    expect(ms).toHaveLength(2);
    expect(ms.map((m) => m.grading).sort()).toEqual(['objective', 'self-assessed']);
    expect(ms.find((m) => m.exerciseId === 'ex-fx-fill')).toMatchObject({ learnerAnswer: 'on', category: 'sk-fx-olla' });
  });
  it('practice attempts create one (unadvanced) exercise card', async () => {
    await recordAttempt({ ...base('ex-fx-fill'), answer: 'olen', result: 'correct' });
    await recordAttempt({ ...base('ex-fx-fill'), answer: 'olen', result: 'correct' });
    const cards = await cardsRepo.all();
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: 'exercise:ex-fx-fill:none', step: -1 });
  });
  it('override records a separate overridden attempt and removes that mistake', async () => {
    const r = await recordAttempt({ ...base('ex-fx-fill'), answer: 'olen!!', result: 'incorrect' });
    await overrideAttempt(r, { ...base('ex-fx-fill'), answer: 'olen!!' });
    const at = await attemptsRepo.all();
    expect(at.map((a) => [a.result, !!a.overridden]).sort()).toEqual([['correct', true], ['incorrect', false]]);
    expect(await mistakesRepo.all()).toHaveLength(0);
    const p = computeProgress(at, [], [], Date.now());
    expect(p.correctAutomatic).toBe(0); // overridden is never counted as automatically correct
    expect(p.overridden).toBe(1);
  });
  it('completing a lesson creates vocab cards in both directions + review exercises, idempotently', async () => {
    const n = await completeLesson(fixtureLesson, Date.UTC(2026, 0, 1));
    expect(n).toBe(fixtureLesson.vocab.length * 2 + fixtureLesson.exercises.filter((e) => e.review).length);
    expect(await completeLesson(fixtureLesson)).toBe(0);
    const ids = (await cardsRepo.all()).map((c) => c.id);
    expect(ids).toContain('vocab:v-fx-olen:fi-en');
    expect(ids).toContain('vocab:v-fx-olen:en-fi');
  });
});

describe('exercise UI (practice)', () => {
  it('reveal without attempting records "revealed" and no mistake', async () => {
    render(<ExerciseView exercise={fx('ex-fx-fill')} mode="practice" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }));
    await waitFor(async () => expect(await attemptsRepo.all()).toHaveLength(1));
    expect((await attemptsRepo.all())[0].result).toBe('revealed');
    expect(await mistakesRepo.all()).toHaveLength(0);
  });
  it('wrong answer shows mistake-specific feedback, logs a mistake, then hints appear (independent stage)', async () => {
    render(<ExerciseView exercise={fx('ex-fx-translate')} mode="practice" />);
    expect(screen.queryByRole('button', { name: /Hint/ })).toBeNull(); // independent: hidden before first wrong attempt
    fireEvent.change(screen.getByLabelText('Your Finnish translation'), { target: { value: 'Mina olen opiskelija' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText(/Check the dots/);
    await waitFor(async () => expect(await mistakesRepo.all()).toHaveLength(1));
    expect(screen.getByRole('button', { name: /Hint 1\/1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'I think my answer is right' })).toBeTruthy();
  });
  it('guided stage offers hints progressively before any attempt', () => {
    render(<ExerciseView exercise={fx('ex-fx-fill')} mode="practice" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hint 1/2' }));
    expect(screen.getByText('Hint: am with minä')).toBeTruthy();
    expect(screen.queryByText('Hint: ends in -n')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hint 2/2' }));
    expect(screen.getByText('Hint: ends in -n')).toBeTruthy();
  });
  it('word order works by tapping tiles', async () => {
    render(<ExerciseView exercise={fx('ex-fx-order')} mode="practice" />);
    for (const w of ['Minä', 'olen', 'opiskelija.']) fireEvent.click(screen.getByRole('button', { name: `Add ${w}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('Correct');
  });
  it('image match uses neutral alt text, never the answer', () => {
    render(<ExerciseView exercise={fx('ex-fx-images')} mode="practice" />);
    const imgs = document.querySelectorAll('img');
    imgs.forEach((i) => {
      expect(i.alt.toLowerCase()).not.toContain('hei');
      expect(i.alt.toLowerCase()).not.toContain('opiskelija');
    });
  });
  it('listening comprehension keeps the transcript hidden until an attempt', async () => {
    render(<ExerciseView exercise={fx('ex-fx-listen')} mode="practice" />);
    const slot = document.querySelector('[data-mask-id$=":transcript"]')!;
    expect(slot.getAttribute('data-masked')).toBe('true');
    expect(slot.querySelector('[data-hidden="true"]')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByLabelText('Aino'));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('Correct');
    expect(document.querySelector('[data-mask-id$=":transcript"]')).toBeNull();
  });
});
