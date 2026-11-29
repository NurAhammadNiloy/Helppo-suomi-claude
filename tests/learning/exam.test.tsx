import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { freshDB } from './dbReset';
import { fixtureLesson, fx } from '../ui/fixtureLesson';
import { ExamView, abandonExam } from '@/learning/exam/ExamView';
import { examActive } from '@/learning/examGuard';
import { scoreExam } from '@/learning/exerciseText';
import { examsRepo, mistakesRepo } from '@/storage/repos';

beforeEach(() => freshDB());
afterEach(() => {
  cleanup();
  abandonExam('test-fx');
});

const items = fixtureLesson.exercises.filter((e) => e.examEligible);

function startExam() {
  render(<ExamView testId="test-fx" unitId="fx" title="Fixture test" exercises={items} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start the test' }));
}

describe('exam mode masking', () => {
  it('renders no hints, answers, translations, explanations or tutor before submit', () => {
    startExam();
    const html = document.body.innerHTML;
    const text = document.body.textContent ?? '';
    expect(examActive()).toEqual({ testId: 'test-fx' });
    expect(screen.queryByRole('button', { name: /Hint/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Show answer|model answer/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ask my teacher/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull();
    for (const ex of items) expect(text).not.toContain(ex.explanation);
    expect(text).not.toContain('I am Rahim.'); // fill-blank translation hint
    expect(text).not.toContain('Hi! I am Aino.'); // listening transcript (English)
    expect(html).not.toContain('Minä olen Aino'); // listening transcript (Finnish)
    expect(html).not.toContain('Hei! Moi!'); // handwritten model answer
    expect(html).not.toContain('Minä olen Rahim.'); // oral model answer
    expect(text).not.toMatch(/correct|not right/i);
  });

  it('scores after submit, shows corrections, stores ExamResult, logs mistakes, releases the guard', async () => {
    startExam();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Olen opiskelija' } });
    fireEvent.change(screen.getByLabelText('Missing word'), { target: { value: 'on' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await screen.findByText(/correct \(checked automatically\)/);
    expect(examActive()).toBeNull();
    const res = await waitFor(async () => {
      const r = await examsRepo.all();
      expect(r).toHaveLength(1);
      return r[0];
    });
    expect(res.objectiveCorrect).toBe(1);
    expect(res.objectiveTotal).toBe(1 + 1 + 1 + 1 + 2 + 1); // translate, fill, choice, order, 2 images, 1 listening question
    expect(screen.getAllByText(/Correct answer:/).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("'on' is for hän. With minä, use olen.");
    // self-assessment for handwritten + oral is offered only after submit
    expect(screen.getAllByRole('button', { name: 'Right' }).length).toBe(2);
    await waitFor(async () => expect((await mistakesRepo.all()).length).toBe(6));
    expect(screen.getByText('What to practise')).toBeTruthy();
  });
});

describe('scoreExam (pure)', () => {
  it('counts objective parts only and groups wrong skills', () => {
    const sc = scoreExam([fx('ex-fx-fill'), fx('ex-fx-hand')], { 'ex-fx-fill': 'olen', 'ex-fx-hand': 'Hei' });
    expect(sc.objectiveCorrect).toBe(1);
    expect(sc.objectiveTotal).toBe(1);
    expect(sc.items[1].parts[0].correct).toBeNull();
    const wrong = scoreExam([fx('ex-fx-fill')], { 'ex-fx-fill': 'on' });
    expect(wrong.wrongSkills.get('sk-fx-olla')).toBe(1);
  });
});
