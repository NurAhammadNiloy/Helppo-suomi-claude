/**
 * Undo/redo history for ONE document view (session-local by design: history is not persisted;
 * the ink itself is). A transaction may touch several pages but is undone atomically.
 * Branch rule: pushing a new transaction after undo clears the redo stack.
 */
import { applyChange, invertChange, isEmptyChange, type StrokeChange } from './edits';
import type { Stroke } from '@/contracts/ink';

export type PageChange = { pageId: string; change: StrokeChange };
export type Transaction = { label: string; changes: PageChange[]; at: number };

export const HISTORY_LIMIT = 200;

export class InkHistory {
  private undoStack: Transaction[] = [];
  private redoStack: Transaction[] = [];
  private listeners = new Set<() => void>();
  constructor(private readonly limit = HISTORY_LIMIT) {}

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  get size(): { undo: number; redo: number } {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }

  /** Returns false (and records nothing) when every change is empty. */
  push(tx: Omit<Transaction, 'at'> & { at?: number }): boolean {
    const changes = tx.changes.filter((c) => !isEmptyChange(c.change));
    if (!changes.length) return false;
    this.undoStack.push({ label: tx.label, changes, at: tx.at ?? Date.now() });
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
    this.emit();
    return true;
  }

  /** Pops the last transaction; returns the changes to APPLY (already inverted, in apply order). */
  undo(): PageChange[] | null {
    const tx = this.undoStack.pop();
    if (!tx) return null;
    this.redoStack.push(tx);
    this.emit();
    return [...tx.changes].reverse().map((c) => ({ pageId: c.pageId, change: invertChange(c.change) }));
  }

  redo(): PageChange[] | null {
    const tx = this.redoStack.pop();
    if (!tx) return null;
    this.undoStack.push(tx);
    this.emit();
    return tx.changes;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

/** Apply a list of page changes to a page→strokes lookup (pure helper used by tests and the controller). */
export function applyPageChanges(
  get: (pageId: string) => readonly Stroke[],
  set: (pageId: string, strokes: Stroke[]) => void,
  changes: readonly PageChange[],
): void {
  for (const c of changes) set(c.pageId, applyChange(get(c.pageId), c.change));
}
