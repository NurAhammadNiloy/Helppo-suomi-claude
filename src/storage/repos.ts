/**
 * Learner-record repositories (A5). Thin, typed wrappers over the ONE database in ./db.ts.
 * Every write resolves only after the IndexedDB transaction committed.
 */
import { getDB, kvGet, kvSet, putRecord, getAll } from './db';
import type {
  Attempt, Bookmark, ExamResult, Mistake, Position, ReviewCard, SavedExplanation,
} from '@/contracts/learning';

export const attemptsRepo = {
  add: (a: Attempt) => putRecord('attempts', a),
  all: () => getAll('attempts'),
  async byExercise(exerciseId: string): Promise<Attempt[]> {
    const db = await getDB();
    return db.getAllFromIndex('attempts', 'byExercise', exerciseId);
  },
};

export const mistakesRepo = {
  add: (m: Mistake) => putRecord('mistakes', m),
  update: (m: Mistake) => putRecord('mistakes', m),
  async all(): Promise<Mistake[]> {
    return (await getAll('mistakes')).sort((a, b) => b.at - a.at);
  },
  async remove(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('mistakes', id);
  },
};

export const cardsRepo = {
  put: (c: ReviewCard) => putRecord('reviewCards', c),
  all: () => getAll('reviewCards'),
  async get(id: string): Promise<ReviewCard | undefined> {
    const db = await getDB();
    return db.get('reviewCards', id);
  },
  /** Insert cards that do not exist yet (never resets existing progress). Returns number created. */
  async ensureMany(cards: ReviewCard[]): Promise<number> {
    const db = await getDB();
    const tx = db.transaction('reviewCards', 'readwrite');
    let created = 0;
    for (const c of cards) {
      if (!(await tx.store.get(c.id))) {
        await tx.store.put(c);
        created++;
      }
    }
    await tx.done;
    return created;
  },
};

export const examsRepo = {
  add: (e: ExamResult) => putRecord('exams', e),
  async all(): Promise<ExamResult[]> {
    return (await getAll('exams')).sort((a, b) => b.submittedAt - a.submittedAt);
  },
};

export const explanationsRepo = {
  add: (e: SavedExplanation) => putRecord('explanations', e),
  async all(): Promise<SavedExplanation[]> {
    return (await getAll('explanations')).sort((a, b) => b.createdAt - a.createdAt);
  },
  async byLesson(lessonId: string): Promise<SavedExplanation[]> {
    const db = await getDB();
    return db.getAllFromIndex('explanations', 'byLesson', lessonId);
  },
  async remove(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('explanations', id);
  },
};

export const bookmarksRepo = {
  add: (b: Bookmark) => putRecord('bookmarks', b),
  async all(): Promise<Bookmark[]> {
    return (await getAll('bookmarks')).sort((a, b) => b.createdAt - a.createdAt);
  },
  async remove(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('bookmarks', id);
  },
};

export const positionRepo = {
  get: () => kvGet<Position>('position'),
  async set(p: Omit<Position, 'updatedAt'>): Promise<void> {
    const prev = (await kvGet<Position>('position')) ?? { updatedAt: 0 };
    await kvSet<Position>('position', { ...prev, ...p, updatedAt: Date.now() });
  },
};

export const completedLessonsRepo = {
  async all(): Promise<Record<string, number>> {
    return (await kvGet<Record<string, number>>('completedLessons')) ?? {};
  },
  async mark(lessonId: string, at: number): Promise<void> {
    const prev = await completedLessonsRepo.all();
    await kvSet('completedLessons', { ...prev, [lessonId]: at });
  },
};
