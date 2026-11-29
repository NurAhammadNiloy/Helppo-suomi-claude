/**
 * Tutor wire schemas shared by the client (src/tutor/online.ts) and the server adapter (api/tutor.ts).
 * Relative imports only (this file is also bundled by the serverless function).
 */
import { z } from 'zod';
import { HelpAction } from '../contracts/content.js';

export const PROMPT_VERSION = 'helppo-tutor-2026-11-v1';

export const LIMITS = {
  excerpt: 600,
  question: 500,
  lessonTitle: 200,
  conceptSummary: 800,
  historyMessages: 6,
  historyText: 600,
  answer: 2000,
} as const;

export const TutorActionZ = z.union([HelpAction, z.literal('question')]);

export const TutorMessageZ = z.object({
  role: z.enum(['learner', 'teacher']),
  text: z.string().max(LIMITS.historyText),
  source: z.enum(['authored', 'ai']).optional(),
}).strict();

/** Request body. `.strict()` — any extra field (identity, ink, records…) is rejected. */
export const TutorRequestZ = z.object({
  promptVersion: z.string().max(60),
  action: TutorActionZ,
  question: z.string().max(LIMITS.question).optional(),
  excerpt: z.string().min(1).max(LIMITS.excerpt),
  lessonTitle: z.string().max(LIMITS.lessonTitle),
  conceptSummary: z.string().max(LIMITS.conceptSummary).optional(),
  history: z.array(TutorMessageZ).max(LIMITS.historyMessages),
  language: z.enum(['en', 'en+bn']),
}).strict();

const short = (n: number) => z.string().max(n);

/** Structured output the model must return (and the client re-validates). */
export const TutorOutputZ = z.object({
  answer: z.string().min(1).max(LIMITS.answer),
  breakdown: z.array(z.object({ fi: short(200), en: short(300), note: short(300).optional() })).max(12).optional(),
  examples: z.array(z.object({ fi: short(300), en: short(300) })).max(5).optional(),
  check: z.object({ question: short(400), answer: short(400) }).optional(),
  caveat: short(500).optional(),
});
export type TutorOutput = z.infer<typeof TutorOutputZ>;

/** Server response envelope. */
export const TutorEnvelopeZ = z.object({
  ok: z.literal(true),
  promptVersion: z.string(),
  output: TutorOutputZ,
});
