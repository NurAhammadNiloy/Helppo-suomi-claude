/**
 * Backup export / import (A5).
 * Format: { app:'helppo-suomi', backupVersion:1, dbVersion, exportedAt, stores:{ <BACKUP_STORES>: record[] } }
 * - kv key 'tutorAccessToken' is never exported and is ignored on import.
 * - Import treats the file as UNTRUSTED: size bound, JSON.parse only (never eval), zod validation of every record
 *   (unknown fields stripped), restore preview, explicit merge/replace policy, pre-restore backup, one atomic transaction.
 */
import { z } from 'zod';
import { BACKUP_STORES, DB_VERSION, getDB, type StoreName } from './db';
import { TOKEN_KEY } from './settings';

export const BACKUP_APP = 'helppo-suomi';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

const str = z.string().max(20_000);
const idStr = z.string().min(1).max(300);
const num = z.number().finite();

const InkPointZ = z.object({
  x: num, y: num, t: num,
  pressure: num.min(0).max(1).optional(), tiltX: num.optional(), tiltY: num.optional(),
});
const StrokeZ = z.object({
  id: idStr, tool: z.enum(['pen', 'pencil', 'highlighter']), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: num.min(0).max(200), opacity: num.min(0).max(1), points: z.array(InkPointZ).max(100_000),
  createdAt: num, hasPressure: z.boolean().optional(),
});
const InkPageZ = z.object({
  id: idStr, documentId: idStr, templateVersion: num, contentRevision: num.optional(),
  width: num, height: num, revision: num, strokes: z.array(StrokeZ).max(50_000), updatedAt: num, schemaVersion: num,
});
const NotebookZ = z.object({
  id: idStr, title: str, pageIds: z.array(idStr), createdAt: num, updatedAt: num,
  lastPageId: idStr.optional(), deletedAt: num.optional(), sourceLessonId: idStr.optional(),
});
const NotebookPageZ = z.object({
  id: idStr, notebookId: idStr, title: str.optional(), template: z.enum(['blank', 'ruled', 'grid', 'dot']),
  templateVersion: num, width: num, height: num, createdAt: num,
});
const AttemptResultZ = z.enum(['correct', 'incorrect', 'self-correct', 'self-partial', 'self-incorrect', 'revealed']);
const AttemptZ = z.object({
  id: idStr, exerciseId: idStr, lessonId: idStr, part: num.optional(), at: num, answer: str, result: AttemptResultZ,
  grading: z.enum(['objective', 'self-assessed']), hintsUsed: num, mode: z.enum(['practice', 'review', 'exam']),
  overridden: z.boolean().optional(),
});
const RatingZ = z.enum(['again', 'hard', 'good', 'easy']);
const ReviewCardZ = z.object({
  id: idStr, itemId: idStr, itemType: z.enum(['vocab', 'exercise']), direction: z.enum(['fi-en', 'en-fi', 'none']),
  lessonId: idStr, step: num, dueAt: num, lastReviewedAt: num.optional(), lapses: num, reps: num,
  history: z.array(z.object({ at: num, rating: RatingZ, hinted: z.boolean() })).max(10_000),
});
const MistakeZ = z.object({
  id: idStr, exerciseId: idStr, lessonId: idStr, prompt: str, learnerAnswer: str, modelAnswer: str, explanation: str,
  category: str, at: num, grading: z.enum(['objective', 'self-assessed']), retriedCorrectAt: num.optional(),
});
const ExamZ = z.object({
  id: idStr, testId: idStr, unitId: idStr, startedAt: num, submittedAt: num, objectiveCorrect: num, objectiveTotal: num,
  selfAssessed: z.array(z.object({ exerciseId: idStr, result: AttemptResultZ })), answers: z.record(str),
});
const ExplanationZ = z.object({
  id: idStr, lessonId: idStr, blockId: idStr, excerpt: str, action: str, question: str.optional(), text: str,
  source: z.enum(['authored', 'ai']), reviewStatus: z.enum(['draft', 'ai-reviewed', 'human-reviewed', 'ai-generated-unreviewed']),
  contentRevision: num, createdAt: num,
});
const BookmarkZ = z.object({ id: idStr, lessonId: idStr, pageId: idStr, createdAt: num, label: str.optional() });
const KvZ = z.object({ key: idStr, value: z.unknown(), updatedAt: num });

const storeSchemas = {
  inkPages: InkPageZ, notebooks: NotebookZ, notebookPages: NotebookPageZ, attempts: AttemptZ, reviewCards: ReviewCardZ,
  mistakes: MistakeZ, exams: ExamZ, explanations: ExplanationZ, bookmarks: BookmarkZ, kv: KvZ,
} as const;
type BackupStore = keyof typeof storeSchemas;

export const BackupFileZ = z.object({
  app: z.literal(BACKUP_APP),
  backupVersion: z.literal(BACKUP_VERSION),
  dbVersion: z.number().int().min(1).max(DB_VERSION),
  exportedAt: num,
  stores: z.object(Object.fromEntries(
    Object.entries(storeSchemas).map(([k, s]) => [k, z.array(s).default([])]),
  ) as { [K in BackupStore]: z.ZodDefault<z.ZodArray<(typeof storeSchemas)[K]>> }),
});
export type BackupFile = z.infer<typeof BackupFileZ>;

const backupStores = BACKUP_STORES.filter((s): s is BackupStore => s in storeSchemas);

export async function exportBackup(now = Date.now()): Promise<BackupFile> {
  const db = await getDB();
  const stores: Record<string, unknown[]> = {};
  const tx = db.transaction(backupStores, 'readonly');
  for (const s of backupStores) {
    let rows = (await tx.objectStore(s).getAll()) as unknown[];
    if (s === 'kv') rows = (rows as { key: string }[]).filter((r) => r.key !== TOKEN_KEY);
    stores[s] = rows;
  }
  await tx.done;
  return { app: BACKUP_APP, backupVersion: BACKUP_VERSION, dbVersion: DB_VERSION, exportedAt: now, stores } as BackupFile;
}

export function backupFileName(now = Date.now(), prefix = 'helppo-suomi-backup'): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

export type BackupPreview = { exportedAt: number; dbVersion: number; counts: Record<string, number>; total: number };

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

/** Parse + validate an untrusted backup text. Throws BackupValidationError with a readable message. */
export function parseBackup(text: string): { data: BackupFile; preview: BackupPreview } {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupValidationError('This file is too large to be a Helppo Suomi backup (limit 50 MB).');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupValidationError('This file is not valid JSON, so it is not a Helppo Suomi backup.');
  }
  const r = BackupFileZ.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new BackupValidationError(`This is not a valid Helppo Suomi backup (${first.path.join('.') || 'file'}: ${first.message}).`);
  }
  const data = r.data;
  data.stores.kv = data.stores.kv.filter((k) => k.key !== TOKEN_KEY);
  const counts: Record<string, number> = {};
  let total = 0;
  for (const s of backupStores) {
    counts[s] = data.stores[s].length;
    total += counts[s];
  }
  return { data, preview: { exportedAt: data.exportedAt, dbVersion: data.dbVersion, counts, total } };
}

export async function readBackupFile(file: File): Promise<{ data: BackupFile; preview: BackupPreview }> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupValidationError('This file is too large to be a Helppo Suomi backup (limit 50 MB).');
  return parseBackup(await file.text());
}

export type RestorePolicy = 'merge' | 'replace';

function newerThan(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  if (typeof a.revision === 'number' && typeof b.revision === 'number' && a.revision !== b.revision) return a.revision > b.revision;
  if (typeof a.updatedAt === 'number' && typeof b.updatedAt === 'number') return a.updatedAt > b.updatedAt;
  return false;
}

/**
 * Restore in ONE atomic transaction over all backup stores.
 * merge: add missing records; for records that exist, keep whichever is newer (revision, then updatedAt), else keep existing.
 * replace: clear the backup stores (keeping the local tutor access token), then write the backup.
 * `beforeRestore` must save a pre-restore backup (the UI downloads one); restore is aborted if it throws.
 */
export async function restoreBackup(
  data: BackupFile, policy: RestorePolicy, beforeRestore: () => Promise<void>,
): Promise<{ written: number }> {
  await beforeRestore();
  const db = await getDB();
  const stores = backupStores as StoreName[];
  const tx = db.transaction(stores, 'readwrite');
  let written = 0;
  try {
    for (const s of backupStores) {
      const store = tx.objectStore(s);
      if (policy === 'replace') {
        if (s === 'kv') {
          const keys = (await store.getAllKeys()) as string[];
          for (const k of keys) if (k !== TOKEN_KEY) await store.delete(k);
        } else {
          await store.clear();
        }
      }
      for (const rec of data.stores[s] as Record<string, unknown>[]) {
        if (s === 'kv' && rec.key === TOKEN_KEY) continue;
        if (policy === 'merge') {
          const key = (s === 'kv' ? rec.key : rec.id) as string;
          const existing = (await store.get(key)) as Record<string, unknown> | undefined;
          if (existing && !newerThan(rec, existing)) continue;
        }
        await store.put(rec as never);
        written++;
      }
    }
    await tx.done;
  } catch (e) {
    try { tx.abort(); } catch { /* already finished */ }
    throw e;
  }
  return { written };
}

// ---------- browser file helpers ----------
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function canShareFiles(): boolean {
  try {
    const f = new File(['{}'], 'x.json', { type: 'application/json' });
    return typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

export async function shareText(filename: string, text: string): Promise<void> {
  const file = new File([text], filename, { type: 'application/json' });
  await navigator.share({ files: [file], title: 'Helppo Suomi backup' });
}
