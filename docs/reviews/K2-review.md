# Review K2 (independent language and assessment review)

**Reviewer:** independent AI reviewer (not the author of K2). **Date:** 2026-11-30. **Scope:** `content/lessons/k2-l1` … `k2-l6`, `k2-rev`, `k2-test` (pages, dialogues, vocab, exercises, accepted answers, mistakes feedback, help entries), `content/illustrations/index-k2.json` (alt / altNeutral), `content/glossary.json` (K2 entries), and a source check of 5 SVGs (k2-helsinki, k2-map-from-india, k2-dhaka, k2-speak-little, k2-negative-diagram).

> **This is an AI review. It is not a native-speaker check and not a qualified-teacher certification.** It does not replace a check by a native Finnish speaker or a Finnish-as-a-second-language teacher. Content stays `ai-reviewed`, never `human-reviewed`, until a human does that check.

**Method.** I dumped every Finnish string, accepted answer, mistake and help entry with one script and read them in lesson order. Then I ran automatic checks with the real normaliser (`src/learning/grading.ts`):
1. duplicate accepted answers after normalising;
2. `mistakes[].match` values that normalise to an accepted answer;
3. word-order answers that cannot be built from the tiles;
4. graded Finnish words not in K0–K2 vocab, glossary or K0–K1 answers.

Checks 1–3 found nothing. Check 4 found only inflected forms of the taught paradigms (asumme, puhuvat, opiskele, Asuuko …), plus *maasta* (accepted only as an extra, never required) and the transfer items in k2-test, which are intended. I checked the defect classes from the K0–K1 review (R-001 … R-033) again for K2.

## 1. Verdict per lesson

| Lesson | Verdict | Critical / major | Minor |
|---|---|---|---|
| k2-l1 | release | none | K2R-001, K2R-006, K2R-011, K2R-012 |
| k2-l2 | release | none | K2R-006 |
| k2-l3 | release | none | K2R-006 |
| k2-l4 | release | none | K2R-005, K2R-006, K2R-007, K2R-012 |
| k2-l5 | release | none | K2R-006 |
| k2-l6 | release | none | K2R-002, K2R-003, K2R-004, K2R-006, K2R-008, K2R-009, K2R-013 |
| k2-rev | release | none | K2R-010 |
| k2-test | release | none | K2R-014 (engine note) |

**Counts:** critical 0 · major 0 · minor 14 · **total 14**. Fixed 12, open 2 (both minor, author/engine notes).

## 2. Defects

| ID | Content id | Severity | Problem | Correction applied (before → after) | Source | Status |
|---|---|---|---|---|---|---|
| K2R-001 | k2-l1-b9 `explanation` (page k2-l1-p3 → revision 2) | minor | “In words with ä, ö or y (and only e/i), the ending is -stä” is unclear English. The real rule: no a/o/u → -stä. | → “If the word has no a, o or u (for example it has ä, ö, y, or only e and i), the ending is {\|stä}, as in *Mistä?*” | Finnish vowel harmony (standard grammar) | fixed |
| K2R-002 | k2-l6-b12 callout (page k2-l6-p3 → revision 2) | minor | “*-ko sinä* often becomes *-tsä*” would give *puhuttsä*. The *t* is the person ending; *-tko sinä* → *-tsä*. | → “*-tko sinä* often becomes *-tsä* (puhu-t-ko sinä → puhu-tsä)” | standard spoken-Finnish description (AI knowledge) | fixed |
| K2R-003 | ex-k2-l6-9 `explanation` | minor | “ymmärrät has only ä” is false (it has y and ä). | → “ymmärrät has y and ä and no a, o or u → -kö” | — | fixed |
| K2R-004 | ex-k2-l6-3 `hints[0]` | minor | “o is a back vowel” uses a term never taught. | → “opiskelet has o → -ko” | — | fixed |
| K2R-005 | h-k2-l4-mita `simpler[0]` | minor | “Mitä + verb = what do you …? … Mitä kuuluu?” — *Mitä kuuluu?* means “How are you?”, so the example contradicts the rule. | → “Mitä + verb = what do you …? *Mitä opiskelet?* = What do you study? (You also know *Mitä kuuluu?* = How are you? from K1. There it is a fixed phrase.)” | — | fixed |
| K2R-006 | ex-k2-l1-15, ex-k2-l2-16, ex-k2-l3-17, ex-k2-l4-16, ex-k2-l5-18, ex-k2-l6-18 `prompt` | minor | Duplicated instruction: “Listen to Laura. Listen. Then answer.” | → “Listen to Laura. Then answer.” (same for each speaker) | — | fixed |
| K2R-007 | ex-k2-l4-15 `rubric[2]` | minor | “The subject ends in -a” — *subject* is ambiguous (grammar subject vs school subject). | → “The school subject ends in -a (suomea, tietotekniikkaa).” | — | fixed |
| K2R-008 | ex-k2-l6-19 `modelAnswers[1]` | minor | “Asun, Helsingissä.” — unnatural comma. | → “Asun. Asun Helsingissä.” | — | fixed |
| K2R-009 | ex-k2-l6-20 `modelAnswers`, `explanation` | minor | In k2-l2 Rahim uses polite *te* with Laura, but the model for “ask Laura” offers only *Puhutko*. | Added “Puhutteko englantia?”, “Puhutteko te englantia?”; explanation + “Polite: Puhutteko (te) englantia?” | k2-l2-b4 note | fixed |
| K2R-010 | ex-k2-rev-20 `passage[].speaker` | minor | Cast continuity: Laura (Sara’s teacher) asks Sara her name at the “international office”. | speaker “Laura” → “Office worker” (3 lines) | TEACHING §10 cast | fixed |
| K2R-011 | index-k2 il-k2-map-from-bangladesh / -india / -finland `altNeutral` | minor | All three were “A map: an arrow starts in the orange country”, so a VoiceOver user could not tell the items of ex-k2-l1-7 apart. | → Bangladesh: “… a small country east of the big South Asian country”; India: “… a big country in South Asia”; Finland: “… in the far north of Europe”. No country name is given. | K0–K1 R-026 | fixed |
| K2R-012 | ex-k2-l1-12, ex-k2-l4-13 `acceptedAnswers` | minor | Common contracted English missing (other items accept “Where’s Sara from?”). | + “Laura's Finnish.”; + “Sara's studying Finnish.” | K0–K1 R-005 | fixed |
| K2R-013 | k2-l6-b4 line 5, v-k2-mita-kielta | minor | *Mitä kieltä sinä puhut?* is correct, but Rahim answers with three languages; *Mitä kieliä (sinä) puhut?* is the more natural question for several. | none — the singular chunk is fine for A1. Author may add *Mitä kieliä?* later as recognition. | AI judgement | open |
| K2R-014 | ex-k2-l1-11, ex-k2-l1-19, ex-k2-l3-8 and all items that teach lowercase nationality/language | minor | The engine never scores capitals, so *Olen Bangladeshilainen* is graded correct (only a reminder is shown). The lowercase rule for nationalities and languages is taught but cannot be assessed. This is the same engine policy as K0–K1 R-013. | none (engine policy). Fixture records the current behaviour. | grading.ts policy | open |

## 3. Checked and correct

- **Verb paradigms:** asua, puhua, opiskella in all six persons, all negatives (en/et/ei/emme/ette/eivät + stem), and all questions (Asutko, Asuuko, Puhutteko, Opiskeleeko, Asuvatko) are correct. ymmärtää transfer forms (ymmärrämme, ymmärrätte, eivät ymmärrä) are correct, and the stem is given in the cue.
- **Place and origin forms:** Bangladeshista, Bangladeshissa, Suomesta, Intiasta, Ruotsista, Kokkolassa, Helsingissä (k → g correctly taught as a chunk), Dhakassa. Nationality and language words: suomalainen, bangladeshilainen, ruotsalainen, suomea, englantia, ruotsia, bengalia, tietotekniikkaa. All lowercase where required.
- **Spoken forms** (labelled, recognition only, never accepted in writing): mä/sä/se, me asutaan, me puhutaan, me opiskellaan, ne asuu, ne opiskelee, me ei puhuta, Puhutsä suomee?, Asutsä?, mut, ruotsii. All correct.
- **-ko/-kö:** the harmony rule and examples are correct. Distractors (Puhutkö, Opiskeletkö, Ymmärrätko) are real harmony errors.
- **Accepted answers:** pronoun drop, polite/plural *te*, and he/she variants are covered. No wrong form is accepted. The marked word orders that are accepted (*Bangladeshista olen kotoisin*, *Helsingissä he asuvat*, *Laura puhuu hyvin suomea*) are grammatical.
- **Choices:** every choice item has exactly one defensible answer.
- **Tests:** k2-test has no hints. Listening text appears after answering. Transfer items (ymmärtää me/te/eivät, Asuvatko, Puhuuko) use only taught endings on a known stem.
- **altNeutral:** never names the answer.
- **SVGs:** the Helsinki cathedral (white, green domes, steps, sea), the India map (orange India, arrow ends in Finland, Bangladesh east of India), Dhaka (dense buildings, sun), the small speech bubble with “?”, and the negative diagram (puhu+n → en puhu) all show their concept.
- **Bengali:** K2 has no `bn` / `bengali` strings, so there is nothing to remove.

## 4. What is good

- One clear pattern per lesson, and the same three-verb pattern is reused (asua → puhua → opiskella → negative → question). The cognitive load is well controlled.
- Very good contrast teaching: -ssa/-sta, Missä/Mistä, opiskelija/opiskelee, puhuu/ei puhu. Mistake feedback targets exactly these confusions (Suomessa for Suomesta, asutaan, opiskelija, En puhun, Puhutkö).
- The help `simpler` explanations really differ from each other: a box picture, a rhyme, a song, “a turn in the road” and an echo answer.
- The cast and places are consistent (Rahim and Jussi in Kokkola, Laura in Helsinki teaching online, Rahim’s family in Dhaka). The situations are adult and realistic.
- The K0 sound-length and *hän/he* items are kept in circulation in k2-rev, as the K0–K1 review suggested.

## 5. Fixtures

I appended 45 K2 cases to `tests/fixtures/grading-k0-k1.json` (156 in total). They cover -ssa/-sta, spoken forms rejected in writing, harmony, the negative stem, noun/verb, pronoun drop, polite *te*, the contractions added in K2R-012, and the transfer items. `tests/learning/fixtures.test.ts`: all 159 tests pass.

## 6. Could not verify

- **Native naturalness** of the dialogues (K2R-013 is an AI judgement).
- **Audio/TTS:** whether *Puhutsä suomee*, *me ei puhuta* and the long vowels in *asuu / opiskelee* are pronounced correctly.
- **Visual rendering:** I checked the SVGs from their source only, not as rendered images. The other 12 SVGs were checked through their alt text.
