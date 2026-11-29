/** Unique ids for strokes. Pure (no storage import) so core stays testable in isolation. */
let counter = 0;

export function newStrokeId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  counter += 1;
  return `s-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export type IdGenerator = () => string;
