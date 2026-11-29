/* Build gate: validates all course content. Exit code 1 on any error. */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateContent } from '../src/content/validate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'content');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

const lessonsDir = join(root, 'lessons');
const illDir = join(root, 'illustrations');
const lessons = existsSync(lessonsDir)
  ? readdirSync(lessonsDir).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(join(lessonsDir, f)))
  : [];
const report = validateContent({
  course: existsSync(join(root, 'course.json')) ? readJson(join(root, 'course.json')) : undefined,
  lessons,
  illustrations: existsSync(illDir) ? readdirSync(illDir).filter((f) => /^index.*\.json$/.test(f)).sort().flatMap((f) => readJson(join(illDir, f))) : [],
  illustrationFiles: existsSync(illDir) ? readdirSync(illDir).filter((f) => f.endsWith('.svg')) : [],
});

for (const w of report.warnings) console.warn(`warn  ${w}`);
for (const e of report.errors) console.error(`ERROR ${e}`);
console.log(`\nContent audit (lesson: blocks / exercises / vocab / vocab-with-image / images):`);
for (const [id, a] of Object.entries(report.audit)) console.log(`  ${id}: ${a.blocks} / ${a.exercises} / ${a.vocab} / ${a.vocabWithImage} / ${a.images}`);
console.log(`\n${lessons.length} lessons, ${report.errors.length} errors, ${report.warnings.length} warnings`);
process.exit(report.errors.length ? 1 : 0);
