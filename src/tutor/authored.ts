/**
 * Authored (offline) help resolver (A5). Always works: no network, no account.
 * Candidate entries: anchor.helpIds (in order) → entries sharing anchor.conceptIds → the lesson's other entries.
 * Repeating an action returns the NEXT different authored response; when none are left it says so honestly.
 */
import type { HelpEntry } from '@/contracts/content';
import type { HelpAnchor, TutorAction, TutorProvider, TutorResponse } from '@/contracts/help';
import { getCourse, type CourseIndex } from '@/content';
import { plainText } from '@/content';

export function candidateHelp(anchor: HelpAnchor, index: CourseIndex = getCourse()): HelpEntry[] {
  const out: HelpEntry[] = [];
  const seen = new Set<string>();
  const add = (h?: HelpEntry) => {
    if (h && !seen.has(h.id)) {
      seen.add(h.id);
      out.push(h);
    }
  };
  anchor.helpIds.forEach((id) => add(index.help.get(id)));
  if (anchor.conceptIds.length) {
    for (const h of index.help.values()) if (h.conceptIds.some((c) => anchor.conceptIds.includes(c))) add(h);
  }
  index.lessons.get(anchor.lessonId)?.help.forEach((h) => add(h));
  return out;
}

const meta = (h: HelpEntry) => ({ source: 'authored' as const, helpId: h.id, reviewStatus: h.reviewStatus });

const NO_MORE: Record<string, string> = {
  meaning: 'There is no other reviewed explanation of the meaning here.',
  why: 'There is no other reviewed explanation of “why” for this part.',
  'word-by-word': 'There is no reviewed word-by-word breakdown for this part.',
  simpler: 'That was the last simpler explanation written for this part. Try “Show more examples”, or read the rule again slowly.',
  examples: 'There are no more reviewed examples for this part.',
  compare: 'There is no reviewed comparison for this part.',
  practice: 'There is no other reviewed practice question for this part.',
};

function none(answer: string, caveat?: string): TutorResponse {
  return { source: 'none', answer, caveat };
}

/** All distinct authored responses for an action, in order. */
export function authoredResponses(action: TutorAction, cands: HelpEntry[]): TutorResponse[] {
  const list: TutorResponse[] = [];
  const seenText = new Set<string>();
  const push = (r: TutorResponse) => {
    const key = JSON.stringify([r.answer, r.breakdown, r.examples, r.check]);
    if (seenText.has(key)) return;
    seenText.add(key);
    list.push(r);
  };
  for (const h of cands) {
    switch (action) {
      case 'meaning': if (h.meaning) push({ ...meta(h), answer: h.meaning }); break;
      case 'why': if (h.why) push({ ...meta(h), answer: h.why }); break;
      case 'word-by-word':
        if (h.wordByWord?.length) push({ ...meta(h), answer: `Word by word: ${h.title}`, breakdown: h.wordByWord.map((w) => ({ fi: w.fi, en: w.en, note: w.note })) });
        break;
      case 'simpler': (h.simpler ?? []).forEach((s) => push({ ...meta(h), answer: s })); break;
      case 'examples':
        if (h.examples?.length) push({ ...meta(h), answer: `Examples: ${h.title}`, examples: h.examples.map((e) => ({ fi: e.fi, en: e.en })) });
        break;
      case 'compare': if (h.compare) push({ ...meta(h), answer: h.compare }); break;
      case 'bengali': if (h.bengali) push({ ...meta(h), answer: h.bengali, caveat: h.reviewStatus === 'human-reviewed' ? undefined : 'Bengali text is not yet checked by a human teacher.' }); break;
      case 'practice':
        if (h.practice) push({ ...meta(h), answer: 'Try this. The answer stays hidden until you tap “Show answer”.', check: { question: h.practice.question, answer: h.practice.answer } });
        break;
      default: break;
    }
  }
  return list;
}

/** Bengali meanings from the reviewed vocabulary list for words in the excerpt. */
function vocabBengali(anchor: HelpAnchor, index: CourseIndex): TutorResponse | null {
  const words = new Set(plainText(anchor.excerpt).toLocaleLowerCase('fi').split(/[^\p{L}\p{M}-]+/u).filter(Boolean));
  const hits = [...index.vocab.values()].filter((v) => v.bn && (words.has(v.fi.toLocaleLowerCase('fi')) || plainText(anchor.excerpt).toLocaleLowerCase('fi').includes(v.fi.toLocaleLowerCase('fi'))));
  if (!hits.length) return null;
  return {
    source: 'authored',
    answer: 'From the course word list:',
    breakdown: hits.map((v) => ({ fi: v.fi, en: v.en, note: v.bn })),
    caveat: 'Bengali meanings come from the word list and may not be checked by a human teacher yet.',
  };
}

export function closestAuthored(anchor: HelpAnchor, index: CourseIndex = getCourse()): TutorResponse | null {
  const cands = candidateHelp(anchor, index);
  for (const a of ['meaning', 'why', 'simpler', 'examples'] as const) {
    const r = authoredResponses(a, cands)[0];
    if (r) return r;
  }
  return null;
}

export function resolveAuthored(anchor: HelpAnchor, action: TutorAction, attempt: number, index: CourseIndex = getCourse()): TutorResponse {
  if (action === 'question') {
    return none(
      'The online teacher is off, so I can’t answer typed questions. Course help (written in advance) still works: try the buttons above.',
      'No AI was used. Turn on the online teacher in Settings if you want typed questions answered.',
    );
  }
  const cands = candidateHelp(anchor, index);
  const list = authoredResponses(action, cands);
  if (action === 'bengali' && list.length === 0) {
    const vb = vocabBengali(anchor, index);
    if (vb && attempt === 0) return vb;
    return none('There is no reviewed Bengali explanation for this yet. I will not guess a translation.');
  }
  if (list.length === 0) {
    return none(attempt === 0 ? 'There is no course help of this kind for this part yet.' : NO_MORE[action] ?? 'No more course help here.');
  }
  return list[attempt] ?? none(NO_MORE[action] ?? 'No more course help here.');
}

export class AuthoredProvider implements TutorProvider {
  readonly kind = 'authored' as const;
  constructor(private index?: CourseIndex) {}
  async ask(anchor: HelpAnchor, action: TutorAction, opts: { attempt: number }): Promise<TutorResponse> {
    return resolveAuthored(anchor, action, opts.attempt, this.index ?? getCourse());
  }
}
