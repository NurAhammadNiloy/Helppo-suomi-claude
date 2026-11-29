/**
 * Exam guard (A5). While a chapter test is started and NOT submitted, the tutor, reveal controls and
 * answer context are disabled app-wide. The tutor service checks this flag too, so a direct call refuses.
 */
type Listener = (active: { testId: string } | null) => void;
let active: { testId: string } | null = null;
const listeners = new Set<Listener>();

export function startExamGuard(testId: string): void {
  active = { testId };
  listeners.forEach((l) => l(active));
}
export function endExamGuard(): void {
  active = null;
  listeners.forEach((l) => l(null));
}
export function examActive(): { testId: string } | null {
  return active;
}
export function subscribeExamGuard(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
