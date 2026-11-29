/**
 * TEST FIXTURE (not learner content): a schema-valid lesson that uses every block type and every exercise kind.
 * Finnish here is simple seed-level text only for exercising the engine.
 */
import { Lesson, type Exercise } from '@/contracts/content';

export const fixtureLessonRaw = {
  id: 'fx-l1', unitId: 'fx', order: 1, titleFi: 'Testi', titleEn: 'Fixture lesson', revision: 1, minutes: 10,
  prerequisiteIds: [], reviewStatus: 'draft', kind: 'lesson',
  objectives: [{ id: 'obj-fx', canDo: 'I can test.' }],
  pages: [
    {
      id: 'fx-p1', revision: 2, width: 768, height: 2400, layout: 'standard',
      blocks: [
        { id: 'fx-b1', type: 'heading', text: 'Hei! — Hello!', level: 1 },
        { id: 'fx-b2', type: 'goals', items: ['Say hello.'] },
        { id: 'fx-b3', type: 'warmup', prompt: 'Do you remember?', items: [{ fi: 'kiitos', en: 'thank you' }] },
        { id: 'fx-b4', type: 'paragraph', text: 'The ending {|n} means *I*. Question: Ole{|t}{?ko}? Negative: {!en} ole.' },
        { id: 'fx-b5', type: 'callout', variant: 'spoken', title: 'Spoken', text: 'People say *mä oon*.' },
        {
          id: 'fx-b6', type: 'dialogue', title: 'Meeting', situation: 'Two students meet.', helpIds: ['h-fx-olen'],
          lines: [
            { speaker: 'A', fi: 'Hei!', en: 'Hi!' },
            { speaker: 'B', fi: 'Minä {ole|n} Rahim.', en: 'I am Rahim.', gloss: [{ fi: 'Minä', en: 'I' }, { fi: 'olen', en: 'am' }], spoken: 'Mä oon Rahim.' },
          ],
        },
        { id: 'fx-b7', type: 'vocab', title: 'Words', vocabIds: ['v-fx-kiitos', 'v-fx-olen', 'v-fx-opiskelija'] },
        { id: 'fx-b8', type: 'example', title: 'Examples', items: [{ fi: 'Minä olen Aino.', en: 'I am Aino.' }] },
        {
          id: 'fx-b9', type: 'breakdown', helpIds: ['h-fx-olen'], conceptIds: ['c-fx-olla'],
          sentence: { fi: 'Minä {ole|n} opiskelija.', en: 'I am a student.' },
          parts: [{ fi: 'Minä', en: 'I', role: 'pronoun' }, { fi: '{ole|n}', en: 'am', role: 'verb' }, { fi: 'opiskelija', en: 'student' }],
          explanation: 'No word for “a”.',
        },
        {
          id: 'fx-b10', type: 'rule', title: 'Noun or verb?', explanation: 'A *verb* has an ending: {ole|n}.', conceptIds: ['c-fx-olla'],
          table: { headers: ['Word', 'Type'], rows: [['opiskelija', 'noun'], ['{ole|n}', 'verb']] },
          examples: [{ fi: 'Minä olen Rahim.', en: 'I am Rahim.' }, { fi: 'Olen opiskelija.', en: 'I am a student.' }],
        },
        { id: 'fx-b11', type: 'soundPairs', title: 'Long sounds', explanation: 'Length matters.', pairs: [[{ fi: 'tuli', en: 'fire' }, { fi: 'tuuli', en: 'wind' }]] },
        { id: 'fx-b12', type: 'image', illustrationId: 'il-greeting-wave', caption: 'hei — hello' },
        { id: 'fx-b13', type: 'writing', prompt: 'Write: Minä olen opiskelija.', height: 120, modelAnswer: 'Minä olen opiskelija.' },
        { id: 'fx-b14', type: 'summary', items: ['Minä {ole|n} = I am'] },
        {
          id: 'fx-b15', type: 'table', title: 'Pronouns', headers: ['Finnish', 'English'],
          rows: [['minä', 'I'], ['sinä', 'you']], fiColumns: [0], enColumns: [1],
        },
      ],
    },
    {
      id: 'fx-p2', revision: 1, width: 768, height: 2400, layout: 'standard',
      blocks: [
        { id: 'fx-e1', type: 'exercise', exerciseId: 'ex-fx-translate' },
        { id: 'fx-e2', type: 'exercise', exerciseId: 'ex-fx-fill' },
        { id: 'fx-e3', type: 'exercise', exerciseId: 'ex-fx-ending' },
        { id: 'fx-e4', type: 'exercise', exerciseId: 'ex-fx-choice' },
        { id: 'fx-e5', type: 'exercise', exerciseId: 'ex-fx-order' },
        { id: 'fx-e6', type: 'exercise', exerciseId: 'ex-fx-images' },
        { id: 'fx-e7', type: 'exercise', exerciseId: 'ex-fx-listen' },
        { id: 'fx-e8', type: 'exercise', exerciseId: 'ex-fx-dict' },
        { id: 'fx-e9', type: 'exercise', exerciseId: 'ex-fx-hand' },
        { id: 'fx-e10', type: 'exercise', exerciseId: 'ex-fx-oral' },
      ],
    },
  ],
  vocab: [
    { id: 'v-fx-kiitos', fi: 'kiitos', en: 'thank you', pos: 'phrase', syllables: 'kii-tos', lessonId: 'fx-l1', bn: 'ধন্যবাদ' },
    { id: 'v-fx-olen', fi: 'olen', en: 'I am', pos: 'verb', spoken: 'oon', lessonId: 'fx-l1' },
    { id: 'v-fx-opiskelija', fi: 'opiskelija', en: 'student', pos: 'noun', lessonId: 'fx-l1', example: { fi: 'Olen opiskelija.', en: 'I am a student.' } },
  ],
  exercises: [
    { id: 'ex-fx-translate', lessonId: 'fx-l1', kind: 'translate', grading: 'objective', skillIds: ['sk-fx-olla'], stage: 'independent', prompt: 'Translate into Finnish.', direction: 'en-fi', source: 'I am a student.', acceptedAnswers: ['Minä olen opiskelija.', 'Olen opiskelija.'], hints: ['I = minä'], explanation: 'Minä olen opiskelija.', examEligible: true },
    { id: 'ex-fx-fill', lessonId: 'fx-l1', kind: 'fill-blank', grading: 'objective', skillIds: ['sk-fx-olla'], stage: 'guided', prompt: 'Write the missing word.', sentence: 'Minä ___ Rahim.', translation: 'I am Rahim.', acceptedAnswers: ['olen'], hints: ['am with minä', 'ends in -n'], explanation: 'With minä: olen.', mistakes: [{ match: 'on', feedback: "'on' is for hän. With minä, use olen." }], examEligible: true },
    { id: 'ex-fx-ending', lessonId: 'fx-l1', kind: 'ending', grading: 'objective', skillIds: ['sk-fx-olla'], prompt: 'Write the verb for minä.', base: 'olla', cue: 'minä', sentence: 'Minä ___ opiskelija.', acceptedAnswers: ['olen'], explanation: 'olla → olen.' },
    { id: 'ex-fx-choice', lessonId: 'fx-l1', kind: 'choice', grading: 'objective', skillIds: ['sk-fx-noun'], prompt: 'Choose.', question: 'Which word is a noun?', options: ['olen', 'opiskelija'], correctIndex: 1, hints: ['A person'], explanation: 'opiskelija is a noun.', examEligible: true },
    { id: 'ex-fx-order', lessonId: 'fx-l1', kind: 'word-order', grading: 'objective', skillIds: ['sk-fx-olla'], prompt: 'Put the words in order.', words: ['Minä', 'olen', 'opiskelija.'], acceptedAnswers: ['Minä olen opiskelija.'], translation: 'I am a student.', explanation: 'Person + verb + noun.', examEligible: true },
    { id: 'ex-fx-images', lessonId: 'fx-l1', kind: 'image-match', grading: 'objective', skillIds: ['sk-fx-vocab'], prompt: 'Write the word.', items: [{ illustrationId: 'il-greeting-wave', answer: 'hei' }, { illustrationId: 'il-student-book', answer: 'opiskelija' }], explanation: 'hei, opiskelija.', examEligible: true },
    { id: 'ex-fx-listen', lessonId: 'fx-l1', kind: 'comprehension', grading: 'objective', skillIds: ['sk-fx-listen'], prompt: 'Listen. Then answer.', mode: 'listen', passage: [{ speaker: 'A', fi: 'Hei! Minä olen Aino.', en: 'Hi! I am Aino.' }], questions: [{ q: 'What is her name?', options: ['Rahim', 'Aino'], correctIndex: 1 }], explanation: 'She says Minä olen Aino.', examEligible: true },
    { id: 'ex-fx-dict', lessonId: 'fx-l1', kind: 'dictation', grading: 'objective', skillIds: ['sk-fx-listen'], prompt: 'Listen and write.', audioFi: 'Kiitos.', acceptedAnswers: ['kiitos'], translation: 'Thank you.', explanation: 'kiitos.' },
    { id: 'ex-fx-hand', lessonId: 'fx-l1', kind: 'handwritten', grading: 'self-assessed', skillIds: ['sk-fx-write'], prompt: 'Write two greetings.', modelAnswer: 'Hei! Moi!', rubric: ['Two greetings'], explanation: 'Compare.', examEligible: true },
    { id: 'ex-fx-oral', lessonId: 'fx-l1', kind: 'oral', grading: 'self-assessed', skillIds: ['sk-fx-speak'], prompt: 'Answer out loud.', questionFi: 'Kuka sinä olet?', questionEn: 'Who are you?', modelAnswers: ['Minä olen Rahim.'], rubric: ['I said Minä olen'], explanation: 'Minä olen + name.', examEligible: true },
  ],
  help: [
    {
      id: 'h-fx-olen', lessonId: 'fx-l1', title: 'olen', conceptIds: ['c-fx-olla'],
      meaning: '{ole|n} means “I am”.', why: 'The ending {|n} shows minä.',
      wordByWord: [{ fi: 'Minä', en: 'I' }, { fi: '{ole|n}', en: 'am' }],
      simpler: ['olen = I am.', 'Look at the last letter: -n = I.'],
      examples: [{ fi: 'Minä olen Rahim.', en: 'I am Rahim.' }], compare: 'opiskelija is a noun, olen is a verb.',
      practice: { question: 'Say “I am Aino”.', answer: 'Minä olen Aino.' }, reviewStatus: 'draft',
    },
    {
      id: 'h-fx-extra', lessonId: 'fx-l1', title: 'olla', conceptIds: ['c-fx-olla'],
      simpler: ['olla = to be. olen = I am.'], reviewStatus: 'draft',
    },
  ],
  practiseNext: [],
};

export const fixtureLesson = Lesson.parse(fixtureLessonRaw);
export const fixtureCourseRaw = {
  schemaVersion: 1, title: 'Fixture',
  units: [{ id: 'fx', order: 0, titleFi: 'Testi', titleEn: 'Fixture', status: 'available', summary: 'Fixture unit', lessonIds: ['fx-l1'], test: { id: 'test-fx', title: 'Fixture test', exerciseIds: ['ex-fx-translate', 'ex-fx-fill', 'ex-fx-choice'] } }],
};
export const fx = (id: string): Exercise => fixtureLesson.exercises.find((e) => e.id === id)!;
