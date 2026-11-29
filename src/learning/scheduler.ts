/**
 * Spaced-review scheduler (A5). Pure and deterministic: every function takes `now` (UTC epoch ms) and,
 * where local dates matter, the learner's timezone offset (minutes, as Date#getTimezoneOffset returns).
 *
 * Ladder: [1, 3, 7, 14, 30] days. `step` indexes the ladder; -1 = new card.
 *  - again → step 0, lapse counted (if reviewed before), due in 10 minutes (same-session retry)
 *  - hard  → stay on the current step (new card → step 0); interval = ladder[step], minimum 1 day
 *  - good  → next step
 *  - easy  → skip one step (two steps forward)
 *  - A hinted answer is capped at hard (good/easy with hints count as hard).
 * Directions are separate cards (`vocab:<id>:fi-en` and `vocab:<id>:en-fi`), so they are tracked independently.
 *
 * LOCAL-DATE POLICY: a card is due when dueAt ≤ the end (23:59:59.999) of the learner's LOCAL today.
 * So a card scheduled "in 1 day" at 21:00 is due any time the next local day, not only after 21:00.
 * All stored timestamps are UTC epoch ms; only the "today" boundary uses the local offset.
 */
import type { Direction, Rating, ReviewCard } from '@/contracts/learning';

export const LADDER_DAYS = [1, 3, 7, 14, 30] as const;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const RETRY_MS = 10 * 60 * 1000;

export type Clock = () => number;
export const systemClock: Clock = () => Date.now();

export function cardId(itemType: ReviewCard['itemType'], itemId: string, direction: Direction): string {
  return `${itemType}:${itemId}:${direction}`;
}

export function newCard(
  itemType: ReviewCard['itemType'], itemId: string, direction: Direction, lessonId: string, now: number, firstDueInMs = DAY_MS,
): ReviewCard {
  return {
    id: cardId(itemType, itemId, direction), itemId, itemType, direction, lessonId,
    step: -1, dueAt: now + firstDueInMs, lapses: 0, reps: 0, history: [],
  };
}

export function effectiveRating(rating: Rating, hinted: boolean): Rating {
  if (hinted && (rating === 'good' || rating === 'easy')) return 'hard';
  return rating;
}

const lastStep = LADDER_DAYS.length - 1;

export function rateCard(card: ReviewCard, rating: Rating, now: number, opts: { hinted?: boolean } = {}): ReviewCard {
  const hinted = !!opts.hinted;
  const r = effectiveRating(rating, hinted);
  let step: number;
  let dueAt: number;
  let lapses = card.lapses;
  switch (r) {
    case 'again':
      step = 0;
      if (card.reps > 0) lapses += 1;
      dueAt = now + RETRY_MS;
      break;
    case 'hard':
      step = Math.max(card.step, 0);
      dueAt = now + Math.max(1, LADDER_DAYS[step]) * DAY_MS;
      break;
    case 'good':
      step = Math.min(card.step + 1, lastStep);
      dueAt = now + LADDER_DAYS[step] * DAY_MS;
      break;
    case 'easy':
      step = Math.min(card.step + 2, lastStep);
      dueAt = now + LADDER_DAYS[step] * DAY_MS;
      break;
  }
  return {
    ...card, step, dueAt, lapses, reps: card.reps + 1, lastReviewedAt: now,
    history: [...card.history, { at: now, rating, hinted }],
  };
}

/** End of the learner's local day containing `now`, as UTC ms. */
export function endOfLocalDay(now: number, tzOffsetMin: number = new Date(now).getTimezoneOffset()): number {
  const local = now - tzOffsetMin * 60_000;
  const start = Math.floor(local / DAY_MS) * DAY_MS;
  return start + DAY_MS - 1 + tzOffsetMin * 60_000;
}

export function isDue(card: ReviewCard, now: number, tzOffsetMin?: number): boolean {
  return card.dueAt <= endOfLocalDay(now, tzOffsetMin);
}

export function dueCards(cards: ReviewCard[], now: number, tzOffsetMin?: number): ReviewCard[] {
  return cards.filter((c) => isDue(c, now, tzOffsetMin)).sort((a, b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id));
}

/** Rating suggested by an automatic result (used to limit the buttons offered). */
export function allowedRatings(result: 'correct' | 'incorrect' | 'self', hinted: boolean): Rating[] {
  if (result === 'incorrect') return ['again'];
  if (hinted) return ['again', 'hard'];
  return ['again', 'hard', 'good', 'easy'];
}

/** Deterministic seeded shuffle (mulberry32) — used for word tiles and optional review shuffle. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
