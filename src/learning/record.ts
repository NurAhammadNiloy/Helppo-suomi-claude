/**
 * Attempt / mistake / card recording (A5).
 * - Every submitted answer → Attempt (objective vs self-assessed recorded in `grading`).
 * - Mistakes are logged for incorrect objective answers and self-assessed "partly"/"not yet".
 *   NEVER for 'revealed' (learner looked at the answer without attempting).
 * - Practice attempts create a review card for the exercise (if review:true) without advancing it.
 * - "I think my answer is right" → a new Attempt { result:'correct', overridden:true } and the mistake for that
 *   attempt is removed. Overridden answers are shown as "marked right by you", never as automatically checked.
 */
import type { Exercise, Lesson } from '@/contracts/content';
import type { Attempt, AttemptResult, Mistake } from '@/contracts/learning';
import { newId } from '@/storage/db';
import { attemptsRepo, cardsRepo, completedLessonsRepo, mistakesRepo } from '@/storage/repos';
import { newCard } from './scheduler';

export function shouldLogMistake(result: AttemptResult): boolean {
  return result === 'incorrect' || result === 'self-partial' || result === 'self-incorrect';
}

export type RecordInput = {
  exercise: Exercise;
  answer: string;
  result: AttemptResult;
  hintsUsed: number;
  mode: Attempt['mode'];
  part?: number;
  promptText: string;
  modelAnswer: string;
  overridden?: boolean;
  now?: number;
};

export type Recorded = { attempt: Attempt; mistake?: Mistake };

export async function recordAttempt(i: RecordInput): Promise<Recorded> {
  const now = i.now ?? Date.now();
  const ex = i.exercise;
  const attempt: Attempt = {
    id: newId('att'), exerciseId: ex.id, lessonId: ex.lessonId, at: now, answer: i.answer, result: i.result,
    grading: ex.grading, hintsUsed: i.hintsUsed, mode: i.mode,
    ...(i.part !== undefined ? { part: i.part } : {}),
    ...(i.overridden ? { overridden: true } : {}),
  };
  await attemptsRepo.add(attempt);
  let mistake: Mistake | undefined;
  if (shouldLogMistake(i.result)) {
    mistake = {
      // One open mistake per exercise (part): a repeat wrong answer updates it instead of duplicating.
      id: `mis-${ex.id}${i.part !== undefined ? `-p${i.part}` : ''}`, exerciseId: ex.id, lessonId: ex.lessonId, prompt: i.promptText, learnerAnswer: i.answer,
      modelAnswer: i.modelAnswer, explanation: ex.explanation, category: ex.skillIds[0] ?? 'general', at: now, grading: ex.grading,
    };
    await mistakesRepo.add(mistake);
  }
  if (i.mode === 'practice' && ex.review && i.result !== 'revealed') {
    await cardsRepo.ensureMany([newCard('exercise', ex.id, 'none', ex.lessonId, now)]);
  }
  return { attempt, mistake };
}

export async function overrideAttempt(prev: Recorded, input: Omit<RecordInput, 'result' | 'overridden'>): Promise<Recorded> {
  if (prev.mistake) await mistakesRepo.remove(prev.mistake.id);
  return recordAttempt({ ...input, result: 'correct', overridden: true });
}

/** Mark a lesson complete and create its review cards (vocab both directions + review exercises). */
export async function completeLesson(lesson: Lesson, now = Date.now()): Promise<number> {
  const cards = [
    ...lesson.vocab.flatMap((v) => [
      newCard('vocab', v.id, 'fi-en', lesson.id, now),
      newCard('vocab', v.id, 'en-fi', lesson.id, now),
    ]),
    ...lesson.exercises.filter((e) => e.review).map((e) => newCard('exercise', e.id, 'none', lesson.id, now)),
  ];
  const created = await cardsRepo.ensureMany(cards);
  await completedLessonsRepo.mark(lesson.id, now);
  return created;
}

/** Mark a mistake as fixed after a correct retry. */
export async function markMistakeRetried(m: Mistake, now = Date.now()): Promise<Mistake> {
  const next = { ...m, retriedCorrectAt: now };
  await mistakesRepo.update(next);
  return next;
}
