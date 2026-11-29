import { describe, expect, it } from 'vitest';
import {
  DAY_MS, RETRY_MS, allowedRatings, cardId, dueCards, endOfLocalDay, isDue, newCard, rateCard, seededShuffle,
} from '@/learning/scheduler';

const T0 = Date.UTC(2026, 10, 29, 12, 0, 0); // fixed injected clock (UTC ms)

describe('scheduler ratings', () => {
  const fresh = () => newCard('vocab', 'v-olen', 'fi-en', 'k0-l1', T0);

  it('new card: good → step 0 (1 day), easy → step 1 (3 days), hard → step 0 (1 day)', () => {
    expect(rateCard(fresh(), 'good', T0)).toMatchObject({ step: 0, dueAt: T0 + DAY_MS, reps: 1 });
    expect(rateCard(fresh(), 'easy', T0)).toMatchObject({ step: 1, dueAt: T0 + 3 * DAY_MS });
    expect(rateCard(fresh(), 'hard', T0)).toMatchObject({ step: 0, dueAt: T0 + DAY_MS });
  });
  it('good walks the ladder 1,3,7,14,30 and caps at 30', () => {
    let c = fresh();
    const seen: number[] = [];
    let t = T0;
    for (let i = 0; i < 7; i++) {
      c = rateCard(c, 'good', t);
      seen.push((c.dueAt - t) / DAY_MS);
      t = c.dueAt;
    }
    expect(seen).toEqual([1, 3, 7, 14, 30, 30, 30]);
  });
  it('hard keeps the current interval; easy skips a step', () => {
    let c = rateCard(rateCard(fresh(), 'good', T0), 'good', T0); // step 1
    expect(rateCard(c, 'hard', T0)).toMatchObject({ step: 1, dueAt: T0 + 3 * DAY_MS });
    c = rateCard(c, 'easy', T0);
    expect(c.step).toBe(3);
    expect(c.dueAt).toBe(T0 + 14 * DAY_MS);
  });
  it('again → step 0, same-session retry in 10 minutes, lapse counted after first review', () => {
    const n = rateCard(fresh(), 'again', T0);
    expect(n).toMatchObject({ step: 0, dueAt: T0 + RETRY_MS, lapses: 0 });
    const reviewed = rateCard(rateCard(rateCard(fresh(), 'good', T0), 'good', T0), 'again', T0);
    expect(reviewed).toMatchObject({ step: 0, dueAt: T0 + RETRY_MS, lapses: 1 });
  });
  it('hinted answers are capped at hard', () => {
    const c = rateCard(rateCard(fresh(), 'good', T0), 'good', T0); // step 1
    expect(rateCard(c, 'easy', T0, { hinted: true })).toMatchObject({ step: 1, dueAt: T0 + 3 * DAY_MS });
    expect(rateCard(c, 'good', T0, { hinted: true }).step).toBe(1);
    expect(rateCard(c, 'good', T0, { hinted: true }).history.at(-1)).toEqual({ at: T0, rating: 'good', hinted: true });
    expect(allowedRatings('correct', true)).toEqual(['again', 'hard']);
    expect(allowedRatings('incorrect', false)).toEqual(['again']);
  });
  it('tracks directions independently', () => {
    const fiEn = newCard('vocab', 'v-olen', 'fi-en', 'k0-l1', T0);
    const enFi = newCard('vocab', 'v-olen', 'en-fi', 'k0-l1', T0);
    expect(fiEn.id).not.toBe(enFi.id);
    expect(cardId('vocab', 'v-olen', 'en-fi')).toBe('vocab:v-olen:en-fi');
    const a = rateCard(fiEn, 'easy', T0);
    expect(a.step).toBe(1);
    expect(enFi.step).toBe(-1);
  });
  it('is deterministic for the same inputs', () => {
    expect(rateCard(fresh(), 'good', T0)).toEqual(rateCard(fresh(), 'good', T0));
  });
});

describe('local-date due policy', () => {
  it('end of local day honours the timezone offset', () => {
    // Helsinki winter UTC+2 → getTimezoneOffset() = -120
    const now = Date.UTC(2026, 10, 29, 20, 0, 0); // 22:00 local
    expect(endOfLocalDay(now, -120)).toBe(Date.UTC(2026, 10, 29, 21, 59, 59, 999));
    expect(endOfLocalDay(now, 0)).toBe(Date.UTC(2026, 10, 29, 23, 59, 59, 999));
  });
  it('a card due later today (local) is due now; tomorrow is not', () => {
    const now = Date.UTC(2026, 10, 29, 8, 0, 0); // 10:00 Helsinki
    const c = { ...newCard('vocab', 'x', 'fi-en', 'l', now), dueAt: Date.UTC(2026, 10, 29, 20, 0, 0) }; // 22:00 local
    expect(isDue(c, now, -120)).toBe(true);
    const later = { ...c, dueAt: Date.UTC(2026, 10, 29, 22, 30, 0) }; // 00:30 next local day
    expect(isDue(later, now, -120)).toBe(false);
    expect(isDue(later, now, 0)).toBe(true); // in UTC it is still today
  });
  it('a card scheduled for tomorrow at 21:00 is due all of tomorrow from 00:00 local', () => {
    const rated = rateCard(newCard('vocab', 'x', 'fi-en', 'l', T0), 'good', Date.UTC(2026, 10, 29, 19, 0, 0));
    expect(isDue(rated, Date.UTC(2026, 10, 30, 6, 0, 0), -120)).toBe(true);
    expect(isDue(rated, Date.UTC(2026, 10, 29, 21, 0, 0), -120)).toBe(false);
  });
  it('dueCards filters and sorts deterministically', () => {
    const a = { ...newCard('vocab', 'a', 'fi-en', 'l', T0), dueAt: T0 - 10 };
    const b = { ...newCard('vocab', 'b', 'fi-en', 'l', T0), dueAt: T0 - 20 };
    const c = { ...newCard('vocab', 'c', 'fi-en', 'l', T0), dueAt: T0 + 5 * DAY_MS };
    expect(dueCards([a, c, b], T0, 0).map((x) => x.itemId)).toEqual(['b', 'a']);
  });
});

describe('seededShuffle', () => {
  it('is deterministic and a permutation', () => {
    const s1 = seededShuffle([1, 2, 3, 4, 5], 'ex-1');
    expect(seededShuffle([1, 2, 3, 4, 5], 'ex-1')).toEqual(s1);
    expect([...s1].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
