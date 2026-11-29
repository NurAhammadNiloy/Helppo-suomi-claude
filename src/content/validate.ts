/**
 * Course content validation (A0). Pure function: used by scripts/validate-content.ts (build gate) and tests.
 * Rejects schema errors, duplicate IDs, missing references, invalid exercise configs, circular prerequisites,
 * unbalanced inline markup. Produces a content audit (illustration/audio coverage) as warnings.
 */
import { Course, IllustrationIndex, Lesson, type Block, type Exercise } from '@/contracts/content';
import type { z } from 'zod';

export type RawContent = { course: unknown; lessons: unknown[]; illustrations: unknown; illustrationFiles: string[] };
export type ValidationReport = { errors: string[]; warnings: string[]; audit: Record<string, { images: number; blocks: number; exercises: number; vocab: number; vocabWithImage: number }> };

function zodErrors(prefix: string, err: z.ZodError): string[] {
  return err.issues.map((i) => `${prefix}: ${i.path.join('.')} — ${i.message}`);
}

export function checkMarkup(text: string): string | null {
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0 || depth > 1) return 'unbalanced or nested {…} markup';
  }
  if (depth !== 0) return 'unclosed {…} markup';
  if (/<[a-z/][^>]*>/i.test(text)) return 'HTML tags are not allowed';
  return null;
}

function blockTexts(b: Block): string[] {
  switch (b.type) {
    case 'heading': case 'paragraph': return [b.text];
    case 'callout': return [b.text];
    case 'goals': return b.items;
    case 'warmup': return b.items.map((i) => i.fi);
    case 'dialogue': return b.lines.map((l) => l.fi);
    case 'example': return b.items.map((i) => i.fi);
    case 'breakdown': return [b.sentence.fi, ...b.parts.map((p) => p.fi)];
    case 'rule': return [b.explanation, ...(b.table?.rows.flat() ?? []), ...b.examples.map((e) => e.fi)];
    case 'soundPairs': return b.pairs.flat().map((p) => p.fi);
    case 'summary': return b.items;
    case 'table': return b.rows.flat();
    default: return [];
  }
}

export function validateContent(raw: RawContent): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const audit: ValidationReport['audit'] = {};

  const courseP = Course.safeParse(raw.course);
  if (!courseP.success) errors.push(...zodErrors('course.json', courseP.error));
  const illP = IllustrationIndex.safeParse(raw.illustrations);
  if (!illP.success) errors.push(...zodErrors('illustrations/index.json', illP.error));

  const lessons: Lesson[] = [];
  raw.lessons.forEach((l, i) => {
    const p = Lesson.safeParse(l);
    if (!p.success) errors.push(...zodErrors(`lesson[${(l as { id?: string })?.id ?? i}]`, p.error));
    else lessons.push(p.data);
  });
  if (errors.length) return { errors, warnings, audit };

  const course = courseP.data!;
  const ills = illP.data!;
  const ids = new Map<string, string>();
  const claim = (id: string, what: string) => {
    if (ids.has(id)) errors.push(`duplicate id "${id}" (${what} vs ${ids.get(id)})`);
    else ids.set(id, what);
  };

  const illIds = new Set<string>();
  for (const il of ills) {
    claim(il.id, 'illustration');
    illIds.add(il.id);
    if (!raw.illustrationFiles.includes(il.file)) errors.push(`illustration ${il.id}: file ${il.file} not found`);
  }
  const lessonIds = new Set(lessons.map((l) => l.id));
  const exerciseIds = new Set<string>();
  const vocabIds = new Set<string>();
  const helpIds = new Set<string>();

  for (const u of course.units) {
    claim(u.id, 'unit');
    if (u.status === 'available' && u.lessonIds.length === 0) errors.push(`unit ${u.id} is available but has no lessons`);
    for (const lid of u.lessonIds) if (!lessonIds.has(lid)) errors.push(`unit ${u.id}: lesson ${lid} missing`);
  }

  for (const l of lessons) {
    claim(l.id, 'lesson');
    for (const o of l.objectives) claim(o.id, `objective in ${l.id}`);
    for (const v of l.vocab) { claim(v.id, `vocab in ${l.id}`); vocabIds.add(v.id); }
    for (const e of l.exercises) { claim(e.id, `exercise in ${l.id}`); exerciseIds.add(e.id); }
    for (const h of l.help) { claim(h.id, `help in ${l.id}`); helpIds.add(h.id); }
    for (const p of l.pages) {
      claim(p.id, `page in ${l.id}`);
      for (const b of p.blocks) claim(b.id, `block in ${p.id}`);
    }
  }

  // References + per-lesson checks
  for (const l of lessons) {
    const unit = course.units.find((u) => u.id === l.unitId);
    if (!unit) errors.push(`lesson ${l.id}: unit ${l.unitId} missing`);
    else if (!unit.lessonIds.includes(l.id)) errors.push(`lesson ${l.id} not listed in unit ${unit.id}`);
    for (const pr of l.prerequisiteIds) if (!lessonIds.has(pr)) errors.push(`lesson ${l.id}: prerequisite ${pr} missing`);
    const a = { images: 0, blocks: 0, exercises: l.exercises.length, vocab: l.vocab.length, vocabWithImage: 0 };
    const usedExercises = new Set<string>();
    for (const p of l.pages) {
      for (const b of p.blocks) {
        a.blocks++;
        for (const t of blockTexts(b)) {
          const m = checkMarkup(t);
          if (m) errors.push(`block ${b.id}: ${m} in "${t.slice(0, 40)}"`);
        }
        for (const h of b.helpIds ?? []) if (!helpIds.has(h)) errors.push(`block ${b.id}: help ${h} missing`);
        if (b.type === 'vocab') for (const v of b.vocabIds) if (!vocabIds.has(v)) errors.push(`block ${b.id}: vocab ${v} missing`);
        if (b.type === 'exercise') {
          if (!exerciseIds.has(b.exerciseId)) errors.push(`block ${b.id}: exercise ${b.exerciseId} missing`);
          usedExercises.add(b.exerciseId);
        }
        if (b.type === 'image') { a.images++; if (!illIds.has(b.illustrationId)) errors.push(`block ${b.id}: illustration ${b.illustrationId} missing`); }
        if (b.type === 'dialogue' && b.illustrationId) { a.images++; if (!illIds.has(b.illustrationId)) errors.push(`block ${b.id}: illustration ${b.illustrationId} missing`); }
      }
    }
    for (const v of l.vocab) {
      if (v.lessonId !== l.id) errors.push(`vocab ${v.id}: lessonId ${v.lessonId} ≠ ${l.id}`);
      if (v.illustrationId) { a.vocabWithImage++; if (!illIds.has(v.illustrationId)) errors.push(`vocab ${v.id}: illustration ${v.illustrationId} missing`); }
      else if (v.pos === 'noun') warnings.push(`audit: concrete noun ${v.id} (${v.fi}) has no illustration`);
    }
    for (const e of l.exercises) {
      errors.push(...checkExercise(e, l.id, illIds));
      for (const pr of e.prerequisiteIds) if (!lessonIds.has(pr) && !exerciseIds.has(pr)) errors.push(`exercise ${e.id}: prerequisite ${pr} missing`);
    }
    for (const h of l.help) {
      for (const t of [h.meaning, h.why, h.compare, ...(h.simpler ?? [])].filter(Boolean) as string[]) {
        const m = checkMarkup(t);
        if (m) errors.push(`help ${h.id}: ${m}`);
      }
    }
    if (l.kind === 'lesson' && a.images === 0 && a.vocabWithImage === 0) warnings.push(`audit: lesson ${l.id} has no illustrations`);
    audit[l.id] = a;
  }

  for (const u of course.units) {
    if (!u.test) continue;
    claim(u.test.id, 'test');
    for (const e of u.test.exerciseIds) if (!exerciseIds.has(e)) errors.push(`unit ${u.id} test: exercise ${e} missing`);
  }

  // Circular prerequisites (lessons)
  const graph = new Map(lessons.map((l) => [l.id, l.prerequisiteIds]));
  const state = new Map<string, 1 | 2>();
  const visit = (n: string, path: string[]) => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) { errors.push(`circular prerequisites: ${[...path, n].join(' → ')}`); return; }
    state.set(n, 1);
    for (const m of graph.get(n) ?? []) visit(m, [...path, n]);
    state.set(n, 2);
  };
  for (const n of graph.keys()) visit(n, []);

  return { errors, warnings, audit };
}

function checkExercise(e: Exercise, lessonId: string, illIds: Set<string>): string[] {
  const out: string[] = [];
  if (e.lessonId !== lessonId) out.push(`exercise ${e.id}: lessonId ${e.lessonId} ≠ ${lessonId}`);
  switch (e.kind) {
    case 'choice':
      if (e.correctIndex >= e.options.length) out.push(`exercise ${e.id}: correctIndex out of range`);
      if (new Set(e.options).size !== e.options.length) out.push(`exercise ${e.id}: duplicate options`);
      break;
    case 'comprehension':
      e.questions.forEach((q, i) => { if (q.correctIndex >= q.options.length) out.push(`exercise ${e.id} q${i}: correctIndex out of range`); });
      break;
    case 'image-match':
      for (const it of e.items) if (!illIds.has(it.illustrationId)) out.push(`exercise ${e.id}: illustration ${it.illustrationId} missing`);
      if (new Set(e.items.map((i) => i.answer)).size !== e.items.length) out.push(`exercise ${e.id}: duplicate answers`);
      break;
    case 'word-order': {
      const joined = e.words.join(' ');
      const norm = (s: string) => s.replace(/[.?!,]/g, '').trim().toLowerCase();
      if (!e.acceptedAnswers.some((a) => norm(a) === norm(joined))) out.push(`exercise ${e.id}: words in given order must match an accepted answer`);
      break;
    }
    default: break;
  }
  return out;
}
