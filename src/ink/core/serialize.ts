/**
 * InkPage serialization (JSON) with validation. Used for tests, export helpers and duplicate.
 * The IndexedDB layer stores structured clones directly; this is the portable text form.
 */
import { z } from 'zod';
import { INK_SCHEMA_VERSION, type InkPage } from '@/contracts/ink';

const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  t: z.number().finite().nonnegative(),
  pressure: z.number().min(0).max(1).optional(),
  tiltX: z.number().finite().optional(),
  tiltY: z.number().finite().optional(),
});

const strokeSchema = z.object({
  id: z.string().min(1),
  tool: z.enum(['pen', 'pencil', 'highlighter']),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().positive().max(200),
  opacity: z.number().min(0).max(1),
  points: z.array(pointSchema).min(1),
  createdAt: z.number().finite(),
  hasPressure: z.boolean().optional(),
});

export const inkPageSchema = z
  .object({
    id: z.string().min(1),
    documentId: z.string().min(1),
    templateVersion: z.number().int().nonnegative(),
    contentRevision: z.number().int().nonnegative().optional(),
    width: z.number().positive(),
    height: z.number().positive(),
    revision: z.number().int().nonnegative(),
    strokes: z.array(strokeSchema),
    updatedAt: z.number().finite(),
    schemaVersion: z.number().int().positive(),
  })
  .superRefine((page, ctx) => {
    const seen = new Set<string>();
    for (const s of page.strokes) {
      if (seen.has(s.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate stroke id ${s.id}` });
      seen.add(s.id);
      for (let i = 1; i < s.points.length; i++) {
        if (s.points[i]!.t < s.points[i - 1]!.t) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `non-monotonic t in stroke ${s.id}` });
          break;
        }
      }
    }
  });

export function serializeInkPage(page: InkPage): string {
  return JSON.stringify(page);
}

/** Parses and validates. Throws on invalid input. Rejects newer schema versions. */
export function parseInkPage(input: string | unknown): InkPage {
  const raw = typeof input === 'string' ? (JSON.parse(input) as unknown) : input;
  const page = inkPageSchema.parse(raw) as InkPage;
  if (page.schemaVersion > INK_SCHEMA_VERSION) {
    throw new Error(`Ink schema ${page.schemaVersion} is newer than supported ${INK_SCHEMA_VERSION}`);
  }
  return page;
}

export function isValidInkPage(input: unknown): input is InkPage {
  return inkPageSchema.safeParse(input).success;
}
