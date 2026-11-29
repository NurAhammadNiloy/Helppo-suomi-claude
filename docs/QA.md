# QA report — Helppo Suomi (A6, independent)

Date: 2026-11-29 · Build under test: local `vite build` of the working tree on that date · Tester: A6 (did not build the app)

## 1. What was tested, and how

| Kind | Tool | What it can prove | What it cannot prove |
|---|---|---|---|
| **Synthetic e2e** | Playwright 1.49 **WebKit on Windows**, device profiles `iPad Pro 11` (portrait 834×1194) and `iPad Pro 11 landscape` | Routing, rendering, IndexedDB persistence, hide/reveal DOM + geometry, exam masking, tutor offline path, backup file, service-worker precache | Apple Pencil hardware, pressure/tilt, palm rejection, latency, iPadOS Safari quirks, real fonts (SF), real `fi-FI` voices, microphone, Home Screen install, airplane mode |
| **Unit/integration** | Vitest 2.1 + jsdom + fake-indexeddb (authored by other roles) | Geometry, eraser, history, serialization, grading, scheduler, tutor resolver/API fixtures | Anything in a real browser |
| **Static** | `tsc`, ESLint, `npm run build` (incl. content validation) | Types, lint, schema-valid content | Behaviour |
| **Real iPad** | — | — | **Not done. Every hardware check is "pending user verification"** → `docs/IPAD_TEST.md` |

All ink in e2e is drawn with **mouse pointer events** (`pointerType: "mouse"`, which the router accepts as a dev input). No Pencil (`pointerType: "pen"`) or touch events were synthesized. Speech synthesis and `MediaRecorder` are absent in Playwright WebKit, so only the honest "unavailable" states were observed.

Spec files: `tests/e2e/shell.spec.ts`, `book.spec.ts`, `ink.spec.ts`, `notebook.spec.ts`, `exercise.spec.ts`, `tutor.spec.ts`, `exam.spec.ts`, `data.spec.ts` (+ `helpers.ts`). Each test gets a fresh browser context (empty IndexedDB).

## 2. Command results (actual output)

| Command | Result |
|---|---|
| `npx playwright test` | **42 tests: 38 passed, 2 failed, 2 skipped** (21 per project: 19 pass, 1 fail, 1 skip). Failures = QA-001 (real content defect). Skips = offline navigation, unverifiable in Playwright WebKit (see §5). Stable over 3 consecutive runs. |
| `npx vitest run` | **277 passed / 277** (20 files). Note: the brief said 163; the suite has grown to 277. |
| `npx tsc --noEmit -p tsconfig.json` | exit 0, no errors (includes `tests/e2e`) |
| `npx eslint .` | exit 0 — **0 errors, 1 warning** (QA-005) |
| `npm run build` | exit 0 — content validation "16 lessons, 0 errors, 0 warnings"; PWA precache 22 entries (1.70 MB); Vite chunk-size warning (QA-006) |

## 3. Results mapped to acceptance tests

Legend: **PASS-S** = passed synthetically in both iPad projects · **FAIL** · **SKIP** · **PENDING** = needs real iPad (`docs/IPAD_TEST.md`).

### Ink (SPEC §6.6)
| ID | Synthetic evidence | Result |
|---|---|---|
| INK-01 | Not testable without Pencil (dots, ä, first stroke) | PENDING |
| INK-02 | Not tested (rotation/zoom alignment with real pen) | PENDING |
| INK-03 | Read mode: mouse drag creates no ink (`ink.spec` "Read mode") — touch/palm not synthesized | PASS-S (partial) / PENDING |
| INK-04 | Not tested (pinch, pointercancel) — unit tests cover cancel | PENDING |
| INK-05 | Undo ×2 → 2→1→0 strokes in IndexedDB, Undo disabled; Redo ×2 → 0→1→2, Redo disabled. Highlighter/eraser/lasso not e2e-tested | PASS-S (undo/redo only) |
| INK-06 | After a stroke: Hide English / Reveal all / Hide Finnish / Show both → every `[data-ink-page-id]` box identical to the pixel, canvas alpha sum unchanged, stroke count unchanged | PASS-S |
| INK-07 | Draw → "Saved" → reload → IndexedDB `inkPages['lesson:k1-l3-p1'].strokes.length === 1` and canvas non-empty | PASS-S |
| INK-08 | Draw and navigate away **without** waiting for Saved → stroke flushed, visible after Back. Notebook duplicate copies ink, all page/ink ids unique | PASS-S |
| INK-09 | `IDBObjectStore.put` on `inkPages` made to throw `QuotaExceededError` → `role=alert` error with Retry, no "Saved" label, stroke kept on screen, nothing stored; Retry after recovery → Saved + stored | PASS-S |
| INK-10 | Backup JSON contains the drawn stroke. Restore and PDF/PNG export **not** e2e-tested | PASS-S (export half) |
| INK-11 | Not testable (pressure) | PENDING |
| INK-12 | Precache verified; offline navigation not verifiable here | PENDING |

### Ask my teacher (SPEC §7A)
| ID | Synthetic evidence | Result |
|---|---|---|
| HELP-01 | k0-l5 dialogue block Ask → sheet with lesson title + quote containing "opiskel"; "What does this mean?" → authored answer, provenance "Course help (draft…)"; "Compare" mentions *opiskella* | PASS-S |
| HELP-02 | "Explain more simply" twice → two different, non-trivial texts | PASS-S |
| HELP-03 | Not e2e-tested (diagram caption Ask) | not run |
| HELP-04 | Opening and closing the sheet leaves every page box identical; scroll position kept (portrait bottom sheet + landscape side sheet). Rotate/zoom/keyboard: PENDING | PASS-S (geometry) |
| HELP-05 | No tutor configured: label "Online teacher is off — typed questions get the closest course help"; free-text question answered from course help, no "Online AI teacher" label, **zero `/api/` requests** | PASS-S |
| HELP-07 | Hide English → hidden translations absent from the Ask quote. Exam active → zero enabled Ask buttons in the book, banner shown | PASS-S |
| HELP-09 | Save explanation → reload → 1 `explanations` record carrying lesson + block id. **But saved explanations cannot be viewed or deleted anywhere in the UI** → QA-002 | **PARTIAL / defect** |
| HELP-06/08/10 | Only Vitest fixtures (`tests/tutor/api.test.ts`) — not re-verified by A6 | not run |

### Hide/reveal (SPEC §7)
| Check | Result |
|---|---|
| Hide Finnish: every masked node is `aria-hidden`, `visibility:hidden`, `user-select:none`; warm-up and dialogue Finnish absent from the accessibility snapshot, English still present | PASS-S |
| No reflow: all 6 k1-l3 page boxes and every block box on page 1 identical after hide, after revealing one item, after Show both | PASS-S |
| Reveal one item → only that slot unmasked; Reset re-masks it; Show both returns to the default (exercise answers stay masked) | PASS-S |
| Finnish quoted inside English rule/callout prose is not masked (by design?) and not tagged `lang="fi"` | Observation → QA-004 |
| Programmatic `Range` selection still contains masked text in WebKit (`user-select` is only honoured for user selection). Real finger/Pencil selection: PENDING | Info |

### Exam (SPEC §7, §8)
| Check | Result |
|---|---|
| K1 test active: 25 items; no Hint / Show answer / reveal / Ask / "I think my answer is right" buttons; DOM contains no "Correct answer", "Model answer", `ok-text`, `data-state`, mask covers or tutor sheet; typing + Enter gives no correctness | PASS-S |
| Leaving to the book: banner "A test is in progress", Ask disabled; "Continue test" restores the typed answer | PASS-S |
| Submit → confirm → "n / m correct (checked automatically)" + 25 correction cards with "Correct answer:" | PASS-S |

### Exercises / mistakes
| Check | Result |
|---|---|
| Fill-blank correct (`ex-k0-l5-3`) → positive feedback, input locked | PASS-S |
| Fill-blank wrong with an authored common mistake (`ex-k0-l5-15`, "opiskelija") → specific feedback; exactly one `mistakes` record; shown in `#/review/mistakes` | PASS-S |
| "Show answer" without trying (first translate item) → no mistake record | PASS-S |

### Persistence / data / offline
| Check | Result |
|---|---|
| Lesson ink, notebook ink survive reload (IndexedDB + canvas) | PASS-S |
| Notebook: create (Ruled), add Ruled page, draw, reload, duplicate (ink copied, ids unique), move to Trash, Restore | PASS-S |
| Backup: `.json` download with `app:'helppo-suomi'`, numeric `backupVersion`/`dbVersion`/`exportedAt`, all 10 `BACKUP_STORES` arrays, the drawn stroke; no `recordings`; a fixture token written to kv `tutorAccessToken` does **not** appear (neither key nor value) | PASS-S |
| Restore from file | not e2e-tested (unit-tested in `tests/learning/backup.test.ts`) |
| Service worker registers, controls the page after one reload, "Offline ready" shown; precache holds `index.html`, main JS/CSS, SVG illustrations, manifest (all 18 unique manifest URLs) | PASS-S |
| Reload / new navigation with `context.setOffline(true)` | **SKIP** — Playwright WebKit fails every load ("WebKit encountered an internal error"), even `fetch()` from the SW-controlled page. Emulation limit, not evidence either way → PENDING on iPad |

### Accessibility quick checks
| Check | Result |
|---|---|
| Every visible button on the k1-l3 reader has an accessible name | PASS-S |
| Every visible button in the "Writing tools" toolbar ≥ 44×44 CSS px | PASS-S |
| `prefers-reduced-motion: reduce` → no visible element keeps a transition/animation > 50 ms | PASS-S |
| Audio buttons disabled with reason ("unavailable: No Finnish voice on this device"); recording shows "not supported in this browser" | PASS-S (honest fallback) |
| Language tagging of English options | FAIL → QA-003 |
| VoiceOver, contrast, keyboard-only | not run → PENDING |
| No console errors / page errors on all 6 destinations + deep routes | PASS-S |

## 4. Defects

| ID | Sev | Title |
|---|---|---|
| QA-001 | minor | k1-l4 page 2 content runs into the footer |
| QA-002 | major | Saved explanations are write-only: no way to view or delete them (HELP-09) |
| QA-003 | minor | English answer options are tagged `lang="fi"` |
| QA-004 | minor | Finnish inside English prose is not tagged `lang="fi"` (and not masked by Hide Finnish) |
| QA-005 | minor | ESLint warning: effect without dependency list in `useInkViewState` |
| QA-006 | minor | 936 kB main JS chunk; PDF libraries not lazy-loaded |

**QA-001 (minor) — k1-l4-p2 overflows its page.**
Steps: open `#/book/k1-l4`, wait for fonts, read `.lesson-page[data-page-id="k1-l4-p2"]`. Expected `data-overflow="false"`. Actual `data-overflow="true"`, content 2174 px + 34 px footer reserve > 2200 px page (both orientations). The last block (vocab `k1-l4-b14`) runs about 8 px into the page footer. Where: `content/lessons/k1-l4.json`, page `k1-l4-p2` (`"height": 2200`). Measurement: `src/reader/overflow.ts:15`. Caveat: Windows WebKit fonts differ from iPad SF, so the real margin may differ. Fix: raise the height to 2260 or trim a block; add a margin of ≥ 40 px for font variance on every page close to its limit; add this e2e (`book.spec.ts` "all real K0/K1 lessons") to the content gate.

**QA-002 (major) — Saved explanations can't be retrieved or deleted.**
Steps: Ask on any block → any action → "Save explanation" → "Saved on this iPad". Then try to find the explanation again. Expected (SPEC §7A, HELP-09): the local note keeps its anchor and provenance, can be reopened, and deleting it works. Actual: the only call site is `explanationsRepo.add` (`src/tutor/TutorSheet.tsx:176`). `explanationsRepo.all` / `byLesson` / `remove` (`src/storage/repos.ts:63-71`) are never used. No screen lists saved explanations. Reopening the sheet does not mark an item as saved. The only way to delete one is "Delete everything". Fix: add a "Saved explanations" list (for example a Review tab, or a lesson-level panel via `byLesson`) with open-at-anchor, provenance and Delete. Mark already-saved responses when the sheet reopens.

**QA-003 (minor, a11y) — English options marked Finnish.**
Steps: `#/book/k1-l3`, comprehension `ex-k1-l3-15` ("Where is Rahim?" → "In Bangladesh / In Finland / At home"). Expected: English options carry `lang="en"` (or inherit it). Actual: every option is wrapped in `<span lang="fi">` (`src/learning/exercises/ExerciseView.tsx:330`; same for choice options at `:146`). VoiceOver will read English with Finnish phonetics. Fix: add an `optionsLang` field to the content schema (default `fi` for choice, `en` for comprehension questions), or tag per option.

**QA-004 (minor, a11y/pedagogy) — Finnish in English prose.**
Steps: `#/book/k1-l3` → Hide Finnish → callout "Not yet … (*Minä olen opiskelija.*)". Actual: the Finnish stays visible and readable to assistive technology, and the emphasis element carries no `lang="fi"`. Masking inline examples in explanations may be intended; missing `lang` is not. Where: `src/reader/markup.tsx:64` (`<em>` without `lang`). Fix: render `*…*` Finnish emphasis with `lang="fi"`. Decide and document whether Hide Finnish also covers inline examples.

**QA-005 (minor) — lint warning.** `src/ink/components/InkToolbar.tsx:36`: the `useEffect` has no dependency list and calls `setState`. It is guarded by `h === bound.current`, so it is safe today but fragile. Fix: use `useSyncExternalStore`, or add the guard comment with `// eslint-disable-next-line react-hooks/exhaustive-deps` and a reason.

**QA-006 (minor, perf) — bundle size.** `dist/assets/index-*.js` is about 936 kB, and jsPDF (358 kB) and html2canvas (202 kB) are precached. The first load over a slow connection on iPad matters less once the app is cached, but update downloads are large. Fix: `import()` jsPDF only in notebook PDF export, and check whether all lesson JSON needs to be in the main chunk.

Not defects, but notable:
- WebKit `Range`/`Selection.toString()` includes masked text when the selection is made by code. User selection respects `user-select:none`. Verify with a finger/Pencil long-press on the iPad.
- Every lesson is labelled "Draft content", and authored help says "draft — not yet reviewed by a human". That is honest, but G3 content review is not done.

## 5. What could not be verified here
- Everything Apple-Pencil-specific (INK-01/02/03 palm/04/11), real touch scrolling vs drawing in pen-only mode, pinch zoom.
- Offline reload / airplane mode (INK-12, HELP-05 in airplane mode): Playwright WebKit offline emulation breaks even service-worker-served loads. Only the precache contents and SW control were verified.
- Real `fi-FI` speech (slow/normal/repeat), microphone record/replay, Home Screen install, storage persistence/eviction, split view, VoiceOver.
- Online tutor (no credentials; not configured). Live AI behaviour is **unverified** and must not be claimed.
- Restore from backup in the UI, PDF/PNG export output, lasso/eraser/highlighter in e2e (unit tests only).

## Lead resolutions (after A6 run)
| ID | Status | Resolution |
|---|---|---|
| QA-001 | fixed | `k1-l4-p2` height 2200 → 2300; `scripts/fit-pages.py` margin raised to 60 for font differences. E2E "no page overflows" passes in both projects. |
| QA-002 | fixed | New Review → **Saved explanations** tab (`src/learning/review/ReviewPage.tsx`): lists saved help with provenance, "Open in lesson", Delete (confirm). HELP-09 e2e extended to cover list + delete. |
| QA-007 (new, lead) | fixed | Ask-my-teacher bottom sheet stayed open after navigating away (covered content in portrait). Now closes when leaving its lesson (`src/tutor/TutorContext.tsx`). |
| QA-003, QA-004 | open (minor a11y) | `lang` tagging of mixed-language options / inline Finnish emphasis. |
| QA-005 | open (minor) | ESLint warning in `InkToolbar.tsx:36` (guarded effect). |
| QA-006 | won't fix now | jsPDF is already dynamically imported; it stays precached on purpose so PDF export works offline. |

Re-run after fixes: `npx playwright test` → **40 passed, 2 skipped** (offline reload not testable in Playwright WebKit); `npx vitest run` → **277 passed**; lint 0 errors / 1 warning; build OK. Content is now `ai-reviewed` (independent AI review + fixes), still not human-reviewed.
