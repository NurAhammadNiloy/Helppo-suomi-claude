# Task ledger

Development method: lead agent (A0) + specialist subagents with exclusive write scopes. Subagents run in the same workspace (repo had no commits, so no worktrees) with non-overlapping paths. Lead installs all dependencies; no agent edits `package.json`/lockfile.

| ID | Owner | Task | Depends on | Write scope | Deliverable | Status |
|---|---|---|---|---|---|---|
| T0 | A0 | Scaffold, contracts, DB, loader, validator, AGENTS.md, ARCHITECTURE.md | — | root config, `src/contracts`, `src/storage/db.ts`, `src/content`, `scripts/` | Typechecking contracts | done |
| T1 | A1 | Evidence review, teaching rules, curriculum inventory | — | `docs/research/`, `docs/CURRICULUM.md`, `docs/TEACHING.md` | 3 docs | done |
| T2 | A4 | Ink engine + notebook + ink tests | T0 | `src/ink/`, `src/notebook/`, `tests/ink/` | `InkDocumentView`, `InkToolbar`, notebook UI (74 tests) | done |
| T3 | A5 | App shell, reader, learning engine, tutor, storage repos, audio | T0 | `src/ui/`, `src/reader/`, `src/learning/`, `src/tutor/`, `src/storage/` (not db.ts), `api/`, `tests/learning/`, `tests/tutor/`, `src/main.tsx`, `src/App.tsx` | Working app (83 tests) | done |
| T4a | A2-K0 | K0 lessons, exercises, help, SVG illustrations | T1 | `content/lessons/k0-*`, `content/illustrations/{index-k0.json,k0-*.svg}` | Validated lesson JSON | done |
| T4b | A2-K1 | K1 lessons, exercises, help, SVG illustrations | T1 | `content/lessons/k1-*`, `content/illustrations/{index-k1.json,k1-*.svg}` | Validated lesson JSON | done |
| T5 | A3 | Independent Finnish/pedagogy review of K0/K1 + grading fixtures | T4 | `docs/reviews/`, `tests/fixtures/` | Review: 33 defects (2 critical) → 31 fixed, R-028 deferred, R-030 partial; 111 grading fixtures pass; K0/K1 now ai-reviewed | done |
| T6 | A0 | Integration: reader + ink + real content | T2,T3,T4 | integration files | Working vertical slice (PageHost→InkDocumentView, toolbar, notebook, print ink, update guard, SW injectManifest, 104 pages fit) | done |
| T7 | A6 | Independent QA: e2e, ink, tutor, masking, persistence, iPad checklist | T6 | `tests/e2e/`, `docs/QA.md`, `docs/IPAD_TEST.md` | QA: 42 e2e (40 pass, 2 offline skips), QA-001/002/007 fixed | done |
| T8 | A2/A3 | K2, K3 content + review | T5,T7 | `content/`, `docs/reviews/` | K2 done + reviewed (docs/reviews/K2-review.md); K3 NEXT | in progress |
| T9 | A0 | Release candidate: lint/typecheck/test/build, README, status matrix | all | docs | README, docs/STATUS.md | done (pilot) |

## Notes
- Concurrency raised to 4 while A2 was split into two independent unit authors (K0, K1) with disjoint files; justified as a real independent task (spec §2 allows increase).
- Contract change (A0): added `{?ko}` question-ending markup; illustration index may be split into `index*.json`.

## Agent model policy (efficiency)
- Strong model (Opus-class, default effort): A2 Finnish authoring, A3 Finnish review, A4 Pencil engine, A6 final QA, A0 integration.
- Mid model (Sonnet-class): routine mechanical work — doc formatting, content audits, simple fix-ups from a precise defect list, README.
- Small model (Haiku-class): read-only lookups/checks only.
- Resume interrupted agents (SendMessage) instead of starting new ones; one agent per independent task; no duplicate work.

## Resume checklist (if a session/usage limit interrupts)
1. `npm run validate:content` and `npx vitest run` to see current state.
2. Check this ledger's Status column; resume in-progress agents, else re-brief from their row.
3. Gates remaining: T5 review → T6 integration → T7 QA → T8 K2/K3 → T9 release.
- 2026-11-29: first usage-limit interruption hit A2-K0, A2-K1, A4, A5 mid-task; all resumed with context intact.

## Continuation list (priority order)
1. **User: run docs/IPAD_TEST.md on the real iPad** (deploy `dist/` to HTTPS first). Report Pencil feel, palm, pressure, zoom/rotation alignment, audio voice, mic, offline. Fix what fails before more content.
2. **Human check of K0/K1 Finnish + Bengali** by a Finnish teacher/native speaker if possible; set reviewStatus `human-reviewed` only then.
3. **T8: K2 then K3** — author (strong model, one agent per unit, CURRICULUM.md §K2/K3), independent review (strong model), apply fixes (Sonnet), measure pages (`scripts/measure-pages.mjs` + `fit-pages.py`), K1–K3 cumulative oral exam.
4. Review R-028 (split K1 number dictation into 5 items); QA-003/004 lang tagging; QA-005 lint warning; schema `bnReviewed` flag.
5. P1: selection resize/rotate, side-by-side book+note in wide landscape, drag-to-reorder note pages, dictation P1 kinds.
6. Then K4–K9 in reviewed batches.
- Generators used by authors lived in the session scratchpad (temporary); the JSON in content/ is now the source of truth.

## K3 plan (agreed direction, 2026-12-01) — aligned to the learner's Suomen mestari 1 contents page (topics only, nothing copied)
SM1 ch1–2 gaps to catch up in K3: weekdays; letter names/spelling (aakkoset); numbers > 10 + asking prices (hinnan kysyminen) + spoken numbers; consonant + intonation + diphthong pronunciation; **k-p-t gradation** (gentle rule intro, then verbtype-1 practice: type-1 examples: ymmärtää→ymmärrän, nukkua→nukun, lukea→luen, kirjoittaa→kirjoitan, ottaa→otan).
SM1 ch3 topics: weather, seasons, months, times of day, adjectives, asking for help, personal details; t-plural.
Genitive: K4 as planned unless the learner asks for K3 (decision pending).
Size: ~8–9 lessons + rev + test; one author agent (Opus) + one reviewer-fixer (Opus); lead fits pages + deploys.
UX review of k0-l1 in progress → apply its quick wins before/alongside K3.
