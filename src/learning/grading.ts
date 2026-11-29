/**
 * Deterministic typed-answer grading (A5). Pure — no I/O.
 *
 * Policy (SPEC §7):
 *  - Unicode NFC, trim, collapse internal whitespace, case-insensitive (Finnish locale).
 *  - Ignore sentence punctuation (. ! ? between and after sentences) and, where allowed, commas.
 *  - Capital letters never change the score; a capital-letter difference inside a sentence (suomessa vs Suomessa) adds a reminder.
 *  - Typographic apostrophes/quotes are unified.
 *  - Letters are NEVER altered: ä ≠ a, ö ≠ o, å kept, double letters kept (tuli ≠ tuuli).
 *  - Only curated alternatives from `acceptedAnswers` are accepted (e.g. pronoun drop). NO fuzzy matching.
 *  - `mistakes[].match` gives mistake-specific feedback by normalized equality.
 *  - Diagnostic hints (missing dots / long sound) are feedback only and never make an answer correct.
 */

export type NormalizeOptions = { ignoreCommas?: boolean; keepCase?: boolean };

export function normalizeAnswer(input: string, opts: NormalizeOptions = {}): string {
  const ignoreCommas = opts.ignoreCommas ?? true;
  let s = input.normalize('NFC');
  s = s.replace(/[\u2018\u2019\u02BC`\u00B4]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"');
  s = s.replace(/[\u00A0\u2000-\u200B\u202F\u3000]/g, ' ');
  if (ignoreCommas) s = s.replace(/,/g, ' ');
  s = s.trim().replace(/\s+/g, ' ');
  // final sentence punctuation (possibly repeated, possibly with spaces/closing quotes)
  s = s.replace(/[\s.!?…"]+$/u, '');
  // Sentence boundaries inside an answer are not graded: "Anteeksi. En ymmärrä" = "Anteeksi, en ymmärrä" (review R-003).
  s = s.replace(/\s*[.!?;:…]+(\s+|$)/gu, ' ');
  s = s.trim().replace(/\s+/g, ' ');
  return opts.keepCase ? s : s.toLocaleLowerCase('fi');
}

/**
 * Case key for capital-letter checking (review R-013): keeps the case of every word except the first word
 * of each sentence, so "Hän on suomessa" ≠ "Hän on Suomessa" but "hän on Suomessa" = "Hän on Suomessa".
 */
function caseKey(input: string, opts: NormalizeOptions): string {
  const sentences = input.normalize('NFC').split(/(?<=[.!?])\s+/u);
  const lowered = sentences.map((x) => x.trim().replace(/^(\P{L}*)(\p{L})/u, (_m, pre: string, ch: string) => pre + ch.toLocaleLowerCase('fi'))).join(' ');
  return normalizeAnswer(lowered, { ...opts, keepCase: true });
}

export type GradeResult = {
  /** 'empty' means nothing to grade (no attempt is recorded). */
  status: 'correct' | 'incorrect' | 'empty';
  /** Accepted answer that matched (original authored form). */
  matched?: string;
  /** Mistake-specific authored feedback, if any matched. */
  feedback?: string;
  /** Deterministic diagnostic hint (feedback only, never acceptance). */
  diagnostic?: string;
};

export type Gradable = {
  acceptedAnswers: string[];
  mistakes?: { match: string; feedback: string }[];
};

/** Strip Finnish/Swedish diacritics — used ONLY to produce a diagnostic hint, never to accept. */
function foldDots(s: string): string {
  return s.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/å/g, 'a');
}
/** Collapse doubled letters — used ONLY for a diagnostic hint. */
function collapseDoubles(s: string): string {
  return s.replace(/(\p{L})\1+/gu, '$1');
}

export function gradeTyped(input: string, ex: Gradable, opts: NormalizeOptions = {}): GradeResult {
  const n = normalizeAnswer(input, opts);
  if (!n) return { status: 'empty' };
  for (const a of ex.acceptedAnswers) {
    if (normalizeAnswer(a, opts) !== n) continue;
    if (caseKey(a, opts) === caseKey(input, opts)) return { status: 'correct', matched: a };
    // Same letters, different capitals inside the sentence (e.g. suomessa vs Suomessa): still correct
    // (A3 assessment recommendation), but the learner is told the capital-letter rule.
    return { status: 'correct', matched: a, diagnostic: `Remember the capital letters: ${a}` };
  }
  const mistake = ex.mistakes?.find((m) => normalizeAnswer(m.match, opts) === n);
  let diagnostic: string | undefined;
  const acc = ex.acceptedAnswers.map((a) => normalizeAnswer(a, opts));
  if (acc.some((a) => foldDots(a) === foldDots(n))) {
    diagnostic = 'Check the dots: ä and a (ö and o) are different letters in Finnish.';
  } else if (acc.some((a) => collapseDoubles(a) === collapseDoubles(n))) {
    diagnostic = 'Check long sounds: a double letter (like uu or ll) changes the word. tuli ≠ tuuli.';
  }
  return { status: 'incorrect', feedback: mistake?.feedback, diagnostic };
}

/** Choice grading (index-based). */
export function gradeChoice(selected: number | null | undefined, correctIndex: number): GradeResult {
  if (selected === null || selected === undefined || selected < 0) return { status: 'empty' };
  return { status: selected === correctIndex ? 'correct' : 'incorrect' };
}
