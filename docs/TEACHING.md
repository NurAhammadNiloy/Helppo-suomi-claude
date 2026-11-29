# Helppo Suomi: authoring rules (TEACHING)

These rules are for A2 (author), A3 (reviewer) and the tutor prompt. Follow them literally. Each rule traces to `docs/research/EVIDENCE.md` (EV-xx). If a rule blocks good teaching in a specific case, write down why in the lesson's `authorNotes`. Do not break it silently.

## 1. Lesson flow (every mini-lesson, 10–20 min, learner-paced)

Split the lesson into short screens (segments). Never put all steps on one screen.

1. **Goal + warm-up.** Give 1–2 goals in plain English ("You can say your name."). Then do a 30–60 s recall of earlier material: 2–3 items from the review links in CURRICULUM.md. Skip the warm-up in k0-l1 only.
2. **Situation.** A short, adult, realistic scene: class, café, office, neighbour, bus. Show one illustration of the scene. Play the audio at normal and slow speed. The dialogue has 2–6 lines.
3. **New words (≤8, fewer when they are hard).** For each word give the Finnish, a natural English meaning, one example sentence that uses only known words, audio, and an image *if the word can be pictured*.
4. **Sentence breakdown.** Give a natural translation, then a word-by-word gloss (§4). Say clearly when Finnish and English do not match one to one.
5. **One pattern.** One rule, explained in 2–4 short sentences with the colour code (§3) and **at least two contrasting examples** (for example `olen` vs `en ole`).
6. **Practice ladder (backward fading, EV-06):**
   - a. A fully worked example (the answer is shown, and the learner reads or listens to it).
   - b. A guided item: the last step is blank (only the ending), with the hint available.
   - c. A partial item: stem and ending both blank. Hints are available but hidden.
   - d. Independent items: no hint visible, and at least one is a full sentence.
7. **Write.** Give a Pencil writing area, a typed option, and a model answer that can be revealed.
8. **Use it.** One listening *or* reading comprehension task, and one speaking *or* meaningful writing task about the learner's own life.
9. **Check + next.** Ask 3–5 independent check items (no hints). Send each new word and pattern to the scheduler. Finish with one line saying what to practise next.

**Later revisit (mandatory):** every pattern reappears in at least 2 later lessons, in a new sentence, and in the unit's cumulative review.

## 2. Vocabulary rules

- New items per lesson: **5–8 at most**. In K0, use 4–6. A fixed phrase ("chunk") counts as one item.
- Teach useful chunks whole before explaining their grammar (*Mitä kuuluu?*, *Minun nimeni on…*). Mark them `chunk: true` and say in one line "Learn this as one piece for now."
- Every word in a graded task must already be taught, or it must be glossed on the spot and clearly marked as new. Diagnostics are the only exception, and they must be labelled as diagnostics.
- Picture concrete nouns, actions and situations. Do not picture abstract words; give a clear example sentence instead.
- Each vocabulary item needs: `fi`, `en`, part of speech (noun/verb/pronoun/phrase…), one example, audio text, image ID or `null`, and `spokenVariant` if a common one exists.
- Schedule recall in both directions. EN→FI (form recall) is harder, so it starts first.

## 3. Colour and marking convention (signaling, EV-08)

| Element | Colour token | Extra marking (never colour alone) | Example |
|---|---|---|---|
| Stem (the part that carries meaning) | `--fi-stem` blue | plain text | **ole**n |
| Ending (personal ending, case ending) | `--fi-ending` orange | thin separator before it: `ole·n` | ole·**n** |
| Negative verb (en, et, ei, emme, ette, eivät) | `--fi-neg` purple | outlined box | [en] ole |
| Question ending -ko/-kö | `--fi-clitic` teal | dotted underline | olet·**ko** |
| Spoken-only form | `--fi-spoken` grey | italic + "spoken" chip | *mä oon* |

**Authoring markup (A0 contract, `src/contracts/content.ts`) that produces these styles:** stem+ending `{ole|n}`; ending only `{|n}`; negative verb `{!en}`; question ending `{?ko}` (e.g. `Ole{|t}{?ko}`); emphasis `*text*`. Spoken forms go in the `spoken` field (shown with a "spoken" chip), never inside the standard text. The CSS tokens in the app are `--stem`, `--ending`, `--neg`, `--clitic`; the `·` separator is drawn by CSS, so authors never type it.

- Blue and orange are the main pair. Use the separator `·` in teaching blocks only, never in answers the learner must type.
- Mark only what the current rule is about. Do not colour every ending on the page.
- Do not use red or green for grammar. They are for feedback states only, and always with an icon or text as well.
- Word-class chips: **N** (noun), **V** (verb), **P** (pronoun). Show them in K0–K2, where *opiskelija* vs *opiskelen* is the known problem. Hide them from K3 onward unless the learner turns them on.

## 4. Standard vs spoken Finnish

- Teach and grade written work in **standard Finnish first**.
- Show common spoken forms *after* the standard form, with the "spoken" label. Use them for **listening recognition** first. Example: `minä olen` (standard) · *mä oon* (spoken, common in everyday speech).
- Never say a spoken form is used everywhere. Write: "common in everyday speech; varies by region."
- Typed grading: a spoken form in a writing task is not marked wrong without explanation. Feedback: "That is spoken Finnish. It's fine in speech. For writing, use *olen*." It is not scored as correct unless the task asks for spoken Finnish.
- Spoken numbers (*yks, kaks*) and question forms (*ootsä…?*) appear in listening tasks from K1, because understanding spoken questions is a known difficulty for this learner.

## 5. Glosses and English

- Write in plain English at a 15-year-old reading level. Use short sentences. Do not be childish.
- Use a grammar term only after a concrete example, and define it in one line the first time ("A **stem** is the main part of a word. Endings attach to it.").
- Gloss format: give the natural translation first, then a literal gloss line in smaller text.
  - `Opiskelen suomea.` → "I study Finnish."
  - Literal: `opiskele·n` = study + *I* · `suomea` = Finnish (the form used after "study"; explained later)
- Do not use linguistics abbreviations such as 1SG, PART or INE. Write "I-ending", "the 'in' ending".
- Bengali help is optional and hidden by default. Show it only when a reviewer has confirmed it (`bnReviewed: true`). Never add machine-translated Bengali as reviewed text.

## 6. Hints, feedback, rationales

**Hint ladder** (at most 3 levels, each one revealed only when the learner asks):
1. Point to the rule: "Which ending goes with *minä*?"
2. Give part of the answer: "ole__ (add the I-ending)".
3. Give the full answer with a one-line reason. The item is logged as **assisted**.

**Feedback on a wrong typed answer** must:
1. Say what is right ("Good: you used *ole-*.").
2. Name the problem in one line ("*minä* needs the ending *-n*.").
3. Show the correct form with its colour marking.
4. Offer a **new item on the same rule** (not the same item again at once).

Do not write "Wrong!", and do not use only red/green. Common-mistake feedback (`mistakes[]`) is written for predictable errors:
- `en olen` → "After *en*, use the plain form *ole*: *en ole*."
- `opiskelija` for "I study" → "*opiskelija* is a person (student). 'I study' is *opiskelen*."

**Rationale** (`explanation`): 1–2 sentences that link the answer to the rule. It must not use anything the learner has not yet learned.

**Accepted answers:** list every valid alternative. Usually the pronoun can be left out (*Olen opiskelija.* = *Minä olen opiskelija.*). Capitals and the final full stop are optional. ä/ö and double letters are **never** optional: *tuli* ≠ *tuuli*. A wrong ending is never accepted through fuzzy matching.

## 7. Review, spacing, assessment

- Spacing intervals: **1, 3, 7, 14, 30 days** (EV-02). A missed item is retried in the same session with a *different* item on the same rule, and its interval goes back to 1 day.
- Again/Hard/Good/Easy and hint use follow the scheduler spec (A5). A3 checks that hinted answers never advance an item to the next interval as if unaided.
- "Mastered" means correct without hints at a delay of 7 days or more **and** used correctly in a new sentence (EV-03). Immediate correct answers never count as mastery.
- Every lesson ends with a short independent check. Every unit has a cumulative review and a unit test (CURRICULUM.md). In tests there are no hints, no reveal and no tutor before submission.
- Listening items: audio first, transcript only **after** the learner answers. If no Finnish voice is available, show the reading alternative and label it "reading, not listening".
- Speaking and handwriting are **self-assessed** against a model answer and a simple rubric (understandable / correct form / complete sentence). Never auto-score them.

## 8. Images and audio

- Every image must teach something: a concrete word, a situation, an action or a spatial idea. Grammar uses diagrams (stem + ending blocks, movement arrows), not decorative pictures.
- Alt text describes what the image shows. It must not give away the answer in an image-matching task.
- Audio plays the exact Finnish text shown. Provide slow, normal and repeat. Synthetic speech is labelled synthetic.
- Use animation only if movement *is* the concept (for example *talossa / talosta / taloon*), with a static version for reduced motion.

## 9. Do NOT

- Do not introduce two new patterns in one mini-lesson.
- Do not put more than 8 new items in a lesson, or dump long word lists.
- Do not use unknown words in graded tasks.
- Do not start with grammar terms before the learner can say anything (K0 starts with useful phrases).
- Do not use childish characters, cartoons for adults, or gamified points.
- Do not reveal transcripts or answers before a listening or test attempt.
- Do not use rereading or highlighting as "review".
- Do not mark a spoken form as the only correct form.
- Do not claim a method is proven for Finnish learners, or claim CEFR certification.
- Do not copy text, dialogues, characters (for example the Suomen mestari cast), exercises or layouts from any textbook.
- Do not use plural noun predicates (*Me olemme opiskelijoita*) before the partitive plural has been taught. Use places (*Me olemme kotona*) instead.
- Do not teach *En opiskelen*-type errors as acceptable. The negative always takes the plain stem form.

## 10. Recurring cast (original)

Keep a small, adult, recurring cast. **Rahim** is a university student from Bangladesh, so his situations are close to the learner's own. **Laura** is a Finnish teacher. **Jussi** is a Finnish neighbour. **Sara** is a classmate from Sweden. Use these names in lessons, not the learner's real name. Do not reuse names or storylines from Suomen mestari.
