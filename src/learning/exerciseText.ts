/** Pure helpers: prompt text, model answers and exam scoring for every exercise kind (A5). */
import type { Exercise } from '@/contracts/content';
import { plainText } from '@/content';
import { gradeChoice, gradeTyped } from './grading';

export const KIND_LABEL: Record<Exercise['kind'], string> = {
  translate: 'Translate', 'fill-blank': 'Fill the gap', ending: 'Ending', choice: 'Choose', 'word-order': 'Word order',
  'image-match': 'Pictures', comprehension: 'Comprehension', dictation: 'Dictation', handwritten: 'Handwriting', oral: 'Speaking',
};

export function partCount(ex: Exercise): number {
  if (ex.kind === 'image-match') return ex.items.length;
  if (ex.kind === 'comprehension') return ex.questions.length;
  return 1;
}

export function promptText(ex: Exercise, part = 0): string {
  switch (ex.kind) {
    case 'translate': return `${ex.prompt} ${ex.source}`;
    case 'fill-blank': return `${ex.prompt} ${ex.sentence}`;
    case 'ending': return `${ex.prompt} ${ex.base} (${ex.cue})${ex.sentence ? ` — ${ex.sentence}` : ''}`;
    case 'choice': return ex.question;
    case 'word-order': return `${ex.prompt} (${ex.translation})`;
    case 'image-match': return `${ex.prompt} Picture ${part + 1}`;
    case 'comprehension': return ex.questions[part]?.q ?? ex.prompt;
    case 'dictation': return `${ex.prompt} (${ex.translation})`;
    case 'handwritten': return ex.prompt;
    case 'oral': return `${ex.questionFi} (${ex.questionEn})`;
  }
}

export function modelAnswer(ex: Exercise, part = 0): string {
  switch (ex.kind) {
    case 'translate': case 'fill-blank': case 'ending': case 'word-order': case 'dictation': return ex.acceptedAnswers[0];
    case 'choice': return ex.options[ex.correctIndex];
    case 'image-match': return ex.items[part]?.answer ?? '';
    case 'comprehension': { const q = ex.questions[part]; return q ? q.options[q.correctIndex] : ''; }
    case 'handwritten': return ex.modelAnswer;
    case 'oral': return ex.modelAnswers.join(' / ');
  }
}

export const answerKey = (exId: string, part?: number) => (part === undefined ? exId : `${exId}#${part}`);

export type ExamPart = { key: string; part?: number; prompt: string; answer: string; model: string; correct: boolean | null; feedback?: string };

/** Score one exam item from the answers map. correct=null for self-assessed parts. */
export function scoreExamItem(ex: Exercise, answers: Record<string, string>): ExamPart[] {
  const parts: ExamPart[] = [];
  const typed = (key: string, accepted: string[], part?: number) => {
    const a = answers[key] ?? '';
    const g = gradeTyped(a, { acceptedAnswers: accepted, mistakes: ex.mistakes });
    parts.push({ key, part, prompt: promptText(ex, part ?? 0), answer: a, model: accepted[0], correct: g.status === 'correct', feedback: g.feedback ?? g.diagnostic });
  };
  switch (ex.kind) {
    case 'translate': case 'fill-blank': case 'ending': case 'dictation': case 'word-order':
      typed(ex.id, ex.acceptedAnswers);
      break;
    case 'image-match':
      ex.items.forEach((it, i) => typed(answerKey(ex.id, i), [it.answer, ...(it.alsoAccept ?? [])], i));
      break;
    case 'choice': {
      const a = answers[ex.id];
      const idx = a === undefined || a === '' ? null : Number(a);
      parts.push({ key: ex.id, prompt: ex.question, answer: idx === null ? '' : ex.options[idx] ?? '', model: ex.options[ex.correctIndex], correct: gradeChoice(idx, ex.correctIndex).status === 'correct' });
      break;
    }
    case 'comprehension':
      ex.questions.forEach((q, i) => {
        const a = answers[answerKey(ex.id, i)];
        const idx = a === undefined || a === '' ? null : Number(a);
        parts.push({ key: answerKey(ex.id, i), part: i, prompt: q.q, answer: idx === null ? '' : q.options[idx] ?? '', model: q.options[q.correctIndex], correct: gradeChoice(idx, q.correctIndex).status === 'correct' });
      });
      break;
    case 'handwritten': case 'oral':
      parts.push({ key: ex.id, prompt: promptText(ex), answer: answers[ex.id] ?? '', model: modelAnswer(ex), correct: null });
      break;
  }
  return parts;
}

export function scoreExam(exercises: Exercise[], answers: Record<string, string>) {
  const items = exercises.map((ex) => ({ ex, parts: scoreExamItem(ex, answers) }));
  let objectiveCorrect = 0;
  let objectiveTotal = 0;
  const wrongSkills = new Map<string, number>();
  for (const it of items) {
    for (const p of it.parts) {
      if (p.correct === null) continue;
      objectiveTotal++;
      if (p.correct) objectiveCorrect++;
      else it.ex.skillIds.forEach((s) => wrongSkills.set(s, (wrongSkills.get(s) ?? 0) + 1));
    }
  }
  return { items, objectiveCorrect, objectiveTotal, wrongSkills };
}

export function sourceText(s: string): string {
  return plainText(s);
}
