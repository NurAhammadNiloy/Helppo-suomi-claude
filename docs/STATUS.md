# Feature status (truthful matrix): 2026-11-29

Status meanings:
- **Done (synthetic):** built and checked by automated tests in jsdom or Playwright WebKit with iPad profiles.
- **Pending device:** needs a real iPad and Apple Pencil. See [IPAD_TEST.md](IPAD_TEST.md).
- **Partial / Not built:** only partly built, or not built.

None of this is verified on hardware, and no physical iPad test has been done.

| Area | Feature | Status |
|---|---|---|
| Content | K0, 8 lessons: diagnostic, l1–l5, review, test | Done. AI-reviewed and all review fixes applied. **No human teacher review yet** |
| Content | K1, 8 lessons: l1–l6, review, test | Done. AI-reviewed and all review fixes applied. **No human teacher review yet** |
| Content | K2, 8 lessons: l1–l6, review, test (32 test items incl. transfer) | Done. AI-reviewed: 0 critical, 0 major, 14 minor (12 fixed, 2 open). **No human teacher review yet** |
| Content | K3–K9 | Not written. Shown in the app as "Planned". K3 outline is in CURRICULUM.md |
| Content | 61 original SVG illustrations, help on every key teaching block, 111 grading fixtures | Done |
| Content | Bengali | Partial. Single-word glosses only, and none reviewed by a human. Full Bengali explanations were removed |
| Reader | Textbook pages at fixed logical size: 104 pages, no overflow in WebKit | Done (synthetic). iPad font check pending device |
| Reader | Colour-coded stems and endings, word-by-word breakdowns, dialogues, rules, vocab with images | Done (synthetic) |
| Reader | Hide/reveal (Finnish, English, item, all, reset), with no reflow and no leak to screen readers | Done (synthetic) |
| Reader | Word tap (meaning and audio), bookmarks, last position, print/PDF with handwriting | Done (synthetic) |
| Pencil | Pen, pencil and highlighter, pressure when real, whole and partial eraser, lasso move/copy/delete, undo/redo | Done (unit plus mouse e2e). **Pending device** |
| Pencil | Pen-only palm handling, stylus scroll blocking, pinch zoom, writing alignment under zoom and rotation | Built. **Pending device** (cannot be verified synthetically) |
| Pencil | Autosave per stroke, honest Saved/Error with Retry, restored after reload | Done (synthetic, includes failure injection) |
| Notebook | Notebooks, page templates, reorder, duplicate, trash/restore, notes from lessons, PDF/PNG export | Done (synthetic). Export appearance pending device |
| Learning | 10 exercise kinds, exact grading (ä/ö and long sounds kept), mistake feedback, override | Done |
| Learning | Spaced review in both directions (1/3/7/14/30 days), mistake notebook, honest progress counts | Done |
| Tests | K0/K1 chapter tests with exam masking: no hints, reveal, tutor or correctness before submit | Done (synthetic) |
| Tutor | Ask My Finnish Teacher, offline course help: varied simpler explanations, examples, compare, practice, save, delete | Done (synthetic) |
| Tutor | Optional online AI teacher (`api/tutor.ts`) with consent, limits and injection handling | Built and tested with doubles. **Not live-tested** (no credentials) |
| Audio | fi-FI speech: slow, natural and repeat, with an honest no-voice state | Built. **Pending device** |
| Audio | Microphone record and replay | Built. **Pending device** |
| Data | IndexedDB, versioned migrations, backup export/import (validated, preview, pre-restore backup) | Done (synthetic) |
| PWA | Service worker precache, offline-ready indicator, update waits while ink is unsaved | Built. Offline reload **pending device** (Playwright WebKit cannot test it) |

**Deployment:** https://helppo-suomi-claude.vercel.app is live on Vercel Hobby, linked to GitHub `main`. Its service worker and manifest are served (HTTP 200). The learner opened it on an iPad on 2026-11-29 and Today plus the K0/K1 chapter list rendered. The structured device checks in IPAD_TEST.md have not been done yet.

**Latest automated results:**
- Unit tests: 324/324 pass (156 independent grading fixtures, 100% dialogue-word meaning coverage).
- E2E: 40 pass and 2 skipped (offline), on the iPad portrait and landscape profiles.
- Typecheck is clean. Lint has 0 errors.
- Content: 24 lessons, 176 pages, 0 errors, no overflow.
- Build succeeds.
