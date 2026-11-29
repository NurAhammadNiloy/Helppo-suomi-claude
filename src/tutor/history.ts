/** In-memory tutor history per anchor (A5). Never persisted unless the learner saves an explanation. */
import type { HelpAnchor, TutorAction, TutorResponse } from '@/contracts/help';

export type HistoryEntry =
  | { role: 'learner'; action: TutorAction; text: string }
  | { role: 'teacher'; action: TutorAction; response: TutorResponse };

const store = new Map<string, HistoryEntry[]>();

export function anchorKey(a: HelpAnchor): string {
  return `${a.lessonId}|${a.blockId}|${a.excerpt}`;
}
export function getHistory(a: HelpAnchor): HistoryEntry[] {
  return store.get(anchorKey(a)) ?? [];
}
export function appendHistory(a: HelpAnchor, ...e: HistoryEntry[]): HistoryEntry[] {
  const next = [...getHistory(a), ...e];
  store.set(anchorKey(a), next);
  return next;
}
export function clearHistory(a: HelpAnchor): void {
  store.delete(anchorKey(a));
}
/** How many teacher responses for this action are already in the history (→ next authored variant). */
export function attemptsFor(a: HelpAnchor, action: TutorAction): number {
  return getHistory(a).filter((h) => h.role === 'teacher' && h.action === action).length;
}
