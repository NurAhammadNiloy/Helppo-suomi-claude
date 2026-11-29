/**
 * Course content loader (A0). Content JSON is bundled at build time (offline-capable) and validated by
 * scripts/validate-content.ts before every build. At runtime we parse with zod once (cheap) for safety.
 */
import { Course, IllustrationIndex, Lesson, type Exercise, type HelpEntry, type Illustration, type VocabItem } from '@/contracts/content';

const lessonModules = import.meta.glob('/content/lessons/*.json', { eager: true, import: 'default' });
const courseModule = import.meta.glob('/content/course.json', { eager: true, import: 'default' });
const illustrationIndexModules = import.meta.glob('/content/illustrations/index*.json', { eager: true, import: 'default' });
const illustrationUrls = import.meta.glob('/content/illustrations/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export type CourseIndex = {
  course: Course;
  lessons: Map<string, Lesson>;
  orderedLessons: Lesson[];
  exercises: Map<string, Exercise>;
  vocab: Map<string, VocabItem>;
  help: Map<string, HelpEntry>;
  illustrations: Map<string, Illustration & { url: string }>;
  /** blockId → { lessonId, pageId } */
  blocks: Map<string, { lessonId: string; pageId: string }>;
};

let cached: CourseIndex | null = null;

export function buildIndex(courseRaw: unknown, lessonRaw: unknown[], illustrationsRaw: unknown, urls: Record<string, string>): CourseIndex {
  const course = Course.parse(courseRaw);
  const lessons = new Map<string, Lesson>();
  for (const raw of lessonRaw) {
    const l = Lesson.parse(raw);
    lessons.set(l.id, l);
  }
  const orderedLessons: Lesson[] = [];
  for (const u of [...course.units].sort((a, b) => a.order - b.order)) {
    for (const lid of u.lessonIds) {
      const l = lessons.get(lid);
      if (l) orderedLessons.push(l);
    }
  }
  const exercises = new Map<string, Exercise>();
  const vocab = new Map<string, VocabItem>();
  const help = new Map<string, HelpEntry>();
  const blocks = new Map<string, { lessonId: string; pageId: string }>();
  for (const l of lessons.values()) {
    l.exercises.forEach((e) => exercises.set(e.id, e));
    l.vocab.forEach((v) => vocab.set(v.id, v));
    l.help.forEach((h) => help.set(h.id, h));
    l.pages.forEach((p) => p.blocks.forEach((b) => blocks.set(b.id, { lessonId: l.id, pageId: p.id })));
  }
  const illustrations = new Map<string, Illustration & { url: string }>();
  for (const il of IllustrationIndex.parse(illustrationsRaw)) {
    const url = Object.entries(urls).find(([k]) => k.endsWith(`/${il.file}`))?.[1] ?? '';
    illustrations.set(il.id, { ...il, url });
  }
  return { course, lessons, orderedLessons, exercises, vocab, help, illustrations, blocks };
}

export function getCourse(): CourseIndex {
  if (!cached) {
    const courseRaw = Object.values(courseModule)[0] ?? { schemaVersion: 1, title: 'Helppo Suomi', units: [] };
    const illRaw = Object.values(illustrationIndexModules).flatMap((v) => (Array.isArray(v) ? v : []));
    cached = buildIndex(courseRaw, Object.values(lessonModules), illRaw, illustrationUrls);
  }
  return cached;
}

/** Strip inline markup → plain Finnish text (used for speech synthesis and grading prompts). */
export function plainText(rich: string): string {
  return rich
    .replace(/\{[!?]([^}]*)\}/g, '$1')
    .replace(/\{([^|}]*)\|([^}]*)\}/g, '$1$2')
    .replace(/\*([^*]+)\*/g, '$1');
}
