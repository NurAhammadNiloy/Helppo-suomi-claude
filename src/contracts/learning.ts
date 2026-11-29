/**
 * SHARED CONTRACT — owned by A0 (lead). Learner records stored locally in IndexedDB.
 * Never sent over the network. Included in backup export.
 */
import type { PaperTemplate } from './ink';
import type { HelpAction } from './content';

export type Direction = 'fi-en' | 'en-fi' | 'none';

export type Notebook = {
  id: string;
  title: string;
  pageIds: string[]; // ordered
  createdAt: number;
  updatedAt: number;
  lastPageId?: string;
  /** Soft delete (trash). Permanently deleted only after explicit confirmation. */
  deletedAt?: number;
  /** Optional link to originating lesson (note opened from a lesson). */
  sourceLessonId?: string;
};

export type NotebookPageMeta = {
  id: string; // ink page id is `note:${id}`
  notebookId: string;
  title?: string;
  template: PaperTemplate;
  templateVersion: number;
  width: number;
  height: number;
  createdAt: number;
};

export type AttemptResult =
  | 'correct'
  | 'incorrect'
  | 'self-correct'
  | 'self-partial'
  | 'self-incorrect'
  | 'revealed'; // learner revealed without answering — never counted as an attempt score

export type Attempt = {
  id: string;
  exerciseId: string;
  lessonId: string;
  /** For comprehension items with several questions. */
  part?: number;
  at: number; // UTC epoch ms
  answer: string;
  result: AttemptResult;
  grading: 'objective' | 'self-assessed';
  hintsUsed: number;
  mode: 'practice' | 'review' | 'exam';
  overridden?: boolean; // learner manually accepted an ambiguous answer
};

export type Rating = 'again' | 'hard' | 'good' | 'easy';

export type ReviewCard = {
  id: string; // `${itemType}:${itemId}:${direction}`
  itemId: string;
  itemType: 'vocab' | 'exercise';
  direction: Direction;
  lessonId: string;
  step: number; // index into interval ladder, -1 = new
  dueAt: number; // UTC epoch ms
  lastReviewedAt?: number;
  lapses: number;
  reps: number;
  history: { at: number; rating: Rating; hinted: boolean }[];
};

export type Mistake = {
  id: string;
  exerciseId: string;
  lessonId: string;
  prompt: string;
  learnerAnswer: string;
  modelAnswer: string;
  explanation: string;
  category: string; // skill id
  at: number;
  grading: 'objective' | 'self-assessed';
  retriedCorrectAt?: number;
};

export type ExamResult = {
  id: string;
  testId: string;
  unitId: string;
  startedAt: number;
  submittedAt: number;
  objectiveCorrect: number;
  objectiveTotal: number;
  selfAssessed: { exerciseId: string; result: AttemptResult }[];
  answers: Record<string, string>;
};

export type SavedExplanation = {
  id: string;
  lessonId: string;
  blockId: string;
  excerpt: string;
  action: HelpAction | 'question';
  question?: string;
  text: string;
  source: 'authored' | 'ai';
  reviewStatus: 'draft' | 'ai-reviewed' | 'human-reviewed' | 'ai-generated-unreviewed';
  contentRevision: number;
  createdAt: number;
};

export type Bookmark = { id: string; lessonId: string; pageId: string; createdAt: number; label?: string };

export type Position = {
  lastLessonId?: string;
  lastPageId?: string;
  lastNotebookId?: string;
  lastNotebookPageId?: string;
  updatedAt: number;
};

export type Recording = {
  id: string;
  exerciseId: string;
  createdAt: number;
  mimeType: string;
  blob: Blob;
};
