/**
 * SHARED CONTRACT — owned by A0 (lead). Authored course content schema.
 * Content lives in /content as JSON and is validated at build time (scripts/validate-content.ts)
 * and in tests. Authored content is immutable at runtime and separate from learner records.
 *
 * INLINE MARKUP allowed in text fields marked `Rich`:
 *   {stem|ending}   → stem coloured as stem (blue), ending coloured as ending (orange). e.g. {opiskel|en}
 *   {|ending}       → ending only, e.g. Puhut{|ko}
 *   {!word}         → negative verb highlight (purple), e.g. {!en} ole
 *   {?clitic}       → question ending -ko/-kö (teal, dotted underline), e.g. Ole{|t}{?ko}
 *   *text*          → emphasis
 * No HTML is ever interpreted.
 */
import { z } from 'zod';

export const CONTENT_SCHEMA_VERSION = 1;

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'ids are lowercase kebab-case');
const rich = z.string().min(1);
export const ReviewStatus = z.enum(['draft', 'ai-reviewed', 'human-reviewed']);

export const FiEn = z.object({
  fi: rich,
  en: z.string().min(1),
  /** Optional word-by-word gloss. */
  gloss: z.array(z.object({ fi: z.string(), en: z.string() })).optional(),
  /** Text actually sent to speech synthesis if different from `fi` with markup stripped. */
  audio: z.string().optional(),
  spoken: z.string().optional(), // colloquial variant, always labelled "spoken" in UI
  note: z.string().optional(),
});
export type FiEn = z.infer<typeof FiEn>;

// ---------- Vocabulary ----------
export const PartOfSpeech = z.enum([
  'noun', 'verb', 'pronoun', 'adjective', 'adverb', 'number', 'phrase', 'question-word', 'particle', 'other',
]);
export const VocabItem = z.object({
  id, // e.g. v-opiskelija
  fi: z.string().min(1),
  en: z.string().min(1),
  pos: PartOfSpeech,
  /** Syllables separated by '-', e.g. o-pis-ke-li-ja */
  syllables: z.string().optional(),
  example: FiEn.optional(),
  illustrationId: id.optional(),
  spoken: z.string().optional(),
  bn: z.string().optional(), // Bengali meaning, only if confidently reviewed
  note: z.string().optional(),
  /** Learn as a fixed chunk for now (rule taught later). */
  chunk: z.boolean().optional(),
  lessonId: id,
});
export type VocabItem = z.infer<typeof VocabItem>;

// ---------- Illustrations ----------
export const Illustration = z.object({
  id,
  file: z.string().regex(/^[a-z0-9-]+\.svg$/), // located in content/illustrations/
  /** Descriptive alt text. Must not give away a graded answer — use altNeutral for exercises. */
  alt: z.string().min(3),
  altNeutral: z.string().optional(),
  concept: z.string(),
  provenance: z.enum(['original-svg', 'licensed-photo', 'generated']),
  author: z.string(),
  license: z.string(),
  attribution: z.string().optional(),
});
export type Illustration = z.infer<typeof Illustration>;

// ---------- Page blocks ----------
const blockBase = {
  id, // unique within the course, e.g. k1-l2-b3
  /** Authored help entry ids for "Ask my teacher". */
  helpIds: z.array(id).optional(),
  conceptIds: z.array(id).optional(),
};

export const Block = z.discriminatedUnion('type', [
  z.object({ ...blockBase, type: z.literal('heading'), text: rich, level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  z.object({ ...blockBase, type: z.literal('goals'), items: z.array(z.string()).min(1).max(3) }),
  z.object({ ...blockBase, type: z.literal('warmup'), prompt: z.string(), items: z.array(FiEn).min(1) }),
  z.object({ ...blockBase, type: z.literal('paragraph'), text: rich }),
  z.object({
    ...blockBase, type: z.literal('callout'),
    variant: z.enum(['tip', 'spoken', 'warning', 'remember', 'culture']),
    title: z.string().optional(), text: rich,
  }),
  z.object({
    ...blockBase, type: z.literal('dialogue'), title: z.string(),
    situation: z.string(), illustrationId: id.optional(),
    lines: z.array(FiEn.extend({ speaker: z.string() })).min(2),
  }),
  z.object({ ...blockBase, type: z.literal('vocab'), title: z.string().optional(), vocabIds: z.array(id).min(1).max(10) }),
  z.object({ ...blockBase, type: z.literal('example'), title: z.string().optional(), items: z.array(FiEn).min(1) }),
  z.object({
    ...blockBase, type: z.literal('breakdown'),
    sentence: FiEn, parts: z.array(z.object({ fi: rich, en: z.string(), role: z.string().optional() })).min(1),
    explanation: z.string().optional(),
  }),
  z.object({
    ...blockBase, type: z.literal('rule'), title: z.string(), explanation: rich,
    table: z.object({ headers: z.array(z.string()), rows: z.array(z.array(rich)) }).optional(),
    examples: z.array(FiEn).min(2),
  }),
  z.object({
    ...blockBase, type: z.literal('soundPairs'), title: z.string(), explanation: z.string(),
    pairs: z.array(z.array(FiEn).min(2)).min(1),
  }),
  z.object({ ...blockBase, type: z.literal('image'), illustrationId: id, caption: z.string(), width: z.number().min(100).max(700).optional() }),
  z.object({ ...blockBase, type: z.literal('exercise'), exerciseId: id }),
  z.object({
    ...blockBase, type: z.literal('writing'), prompt: z.string(),
    /** Height in logical units of the ruled handwriting area. */
    height: z.number().min(60).max(800), modelAnswer: z.string().optional(),
  }),
  z.object({ ...blockBase, type: z.literal('summary'), title: z.string().optional(), items: z.array(rich).min(1) }),
  z.object({
    ...blockBase, type: z.literal('table'), title: z.string().optional(),
    headers: z.array(z.string()), rows: z.array(z.array(rich)),
    /** Column indexes that contain Finnish (get audio + hide-Finnish), and English (hide-English). */
    fiColumns: z.array(z.number()).optional(), enColumns: z.array(z.number()).optional(),
  }),
]);
export type Block = z.infer<typeof Block>;
export type BlockType = Block['type'];

export const PageDefinition = z.object({
  id, // e.g. k1-l2-p1
  revision: z.number().int().min(1),
  width: z.literal(768),
  /** Logical height; content must fit (checked by layout test). */
  height: z.number().int().min(600).max(2400),
  layout: z.string().default('standard'),
  blocks: z.array(Block).min(1),
});
export type PageDefinition = z.infer<typeof PageDefinition>;

// ---------- Exercises ----------
const exBase = {
  id, // e.g. ex-k1-l2-1
  lessonId: id,
  skillIds: z.array(id).min(1),
  prerequisiteIds: z.array(id).default([]),
  /** Instruction in simple English. */
  prompt: z.string().min(3),
  hints: z.array(z.string()).default([]),
  explanation: z.string().min(3),
  mistakes: z.array(z.object({ match: z.string(), feedback: z.string() })).optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  /** worked = answer shown with steps; guided = hints available; independent = no hints first. */
  stage: z.enum(['worked', 'guided', 'independent']).default('independent'),
  /** Include in spaced review scheduler. */
  review: z.boolean().default(true),
  /** Also usable in chapter test. */
  examEligible: z.boolean().default(false),
};

export const Exercise = z.discriminatedUnion('kind', [
  z.object({
    ...exBase, kind: z.literal('translate'), grading: z.literal('objective'),
    direction: z.enum(['fi-en', 'en-fi']), source: z.string(), acceptedAnswers: z.array(z.string()).min(1),
  }),
  z.object({
    ...exBase, kind: z.literal('fill-blank'), grading: z.literal('objective'),
    /** Sentence containing exactly one "___" blank. */
    sentence: z.string().refine((s) => s.split('___').length === 2, 'exactly one ___ blank'),
    translation: z.string().optional(), acceptedAnswers: z.array(z.string()).min(1),
  }),
  z.object({
    ...exBase, kind: z.literal('ending'), grading: z.literal('objective'),
    /** e.g. base "opiskella", person "minä" → answer "opiskelen" */
    base: z.string(), cue: z.string(), sentence: z.string().optional(), acceptedAnswers: z.array(z.string()).min(1),
  }),
  z.object({
    ...exBase, kind: z.literal('choice'), grading: z.literal('objective'),
    question: z.string(), options: z.array(z.string()).min(2).max(6), correctIndex: z.number().int().min(0),
    /** If set, question is spoken (listening item); text hidden until attempted. */
    audioFi: z.string().optional(),
  }),
  z.object({
    ...exBase, kind: z.literal('word-order'), grading: z.literal('objective'),
    /** Words in one correct order; app shuffles deterministically. */
    words: z.array(z.string()).min(2), acceptedAnswers: z.array(z.string()).min(1), translation: z.string(),
  }),
  z.object({
    ...exBase, kind: z.literal('image-match'), grading: z.literal('objective'),
    items: z.array(z.object({ illustrationId: id, answer: z.string(), alsoAccept: z.array(z.string()).optional() })).min(2).max(6),
  }),
  z.object({
    ...exBase, kind: z.literal('comprehension'), grading: z.literal('objective'),
    mode: z.enum(['listen', 'read']),
    passage: z.array(FiEn.extend({ speaker: z.string().optional() })).min(1),
    questions: z.array(z.object({ q: z.string(), options: z.array(z.string()).min(2), correctIndex: z.number().int() })).min(1),
  }),
  z.object({
    ...exBase, kind: z.literal('dictation'), grading: z.literal('objective'),
    audioFi: z.string(), acceptedAnswers: z.array(z.string()).min(1), translation: z.string(),
  }),
  z.object({
    ...exBase, kind: z.literal('handwritten'), grading: z.literal('self-assessed'),
    modelAnswer: z.string(), rubric: z.array(z.string()).min(1), height: z.number().min(80).max(600).default(160),
  }),
  z.object({
    ...exBase, kind: z.literal('oral'), grading: z.literal('self-assessed'),
    questionFi: z.string(), questionEn: z.string(), modelAnswers: z.array(z.string()).min(1),
    rubric: z.array(z.string()).min(1),
  }),
]);
export type Exercise = z.infer<typeof Exercise>;
export type ExerciseKind = Exercise['kind'];

// ---------- Authored offline help (Ask my teacher) ----------
export const HelpAction = z.enum([
  'meaning', 'why', 'word-by-word', 'simpler', 'examples', 'compare', 'bengali', 'practice',
]);
export type HelpAction = z.infer<typeof HelpAction>;

export const HelpEntry = z.object({
  id, // e.g. h-opiskelen
  lessonId: id,
  title: z.string(),
  /** Concepts this help explains (used for resolving by concept). */
  conceptIds: z.array(id).default([]),
  meaning: rich.optional(),
  why: rich.optional(),
  wordByWord: z.array(z.object({ fi: rich, en: z.string(), note: z.string().optional() })).optional(),
  /** Several DIFFERENT simpler explanations; shown in order on "still don't understand". */
  simpler: z.array(rich).optional(),
  examples: z.array(FiEn).optional(),
  compare: rich.optional(),
  bengali: z.string().optional(), // only when confidently reviewed
  practice: z.object({ question: z.string(), answer: z.string() }).optional(),
  reviewStatus: ReviewStatus,
});
export type HelpEntry = z.infer<typeof HelpEntry>;

// ---------- Lessons, units, course ----------
export const Lesson = z.object({
  id, // k1-l2
  unitId: id, // k1
  order: z.number().int().min(1),
  titleFi: z.string(),
  titleEn: z.string(),
  revision: z.number().int().min(1),
  minutes: z.number().int().min(5).max(40),
  prerequisiteIds: z.array(id),
  objectives: z.array(z.object({ id, canDo: z.string(), cefr: z.string().optional() })).min(1).max(3),
  pages: z.array(PageDefinition).min(1),
  vocab: z.array(VocabItem).default([]),
  exercises: z.array(Exercise).default([]),
  help: z.array(HelpEntry).default([]),
  practiseNext: z.array(z.string()).default([]),
  reviewStatus: ReviewStatus,
  kind: z.enum(['lesson', 'review', 'test']).default('lesson'),
  /** Author notes for reviewers (never shown to the learner). */
  authorNotes: z.union([z.string(), z.array(z.string())]).optional(),
});
export type Lesson = z.infer<typeof Lesson>;

export const UnitStatus = z.enum(['available', 'planned']);
export const Unit = z.object({
  id, // k0
  order: z.number().int().min(0),
  titleFi: z.string(),
  titleEn: z.string(),
  status: UnitStatus,
  summary: z.string(),
  lessonIds: z.array(id),
  /** Chapter test exercise ids drawn from examEligible exercises + test-only items. */
  test: z.object({ id, title: z.string(), exerciseIds: z.array(id).min(1) }).optional(),
});
export type Unit = z.infer<typeof Unit>;

export const Course = z.object({
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  title: z.string(),
  units: z.array(Unit).min(1),
});
export type Course = z.infer<typeof Course>;

export const IllustrationIndex = z.array(Illustration);
