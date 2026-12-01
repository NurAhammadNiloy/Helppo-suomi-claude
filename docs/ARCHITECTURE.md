# Architecture — Helppo Suomi

Static TypeScript + React 18 app built with Vite 5, installed as a PWA (vite-plugin-pwa / Workbox). All learner data is local (IndexedDB via `idb`). The only server code is the optional, protected tutor endpoint `api/tutor.ts`.

## Modules

| Path | Owner | Responsibility |
|---|---|---|
| `src/contracts/` | A0 | Shared types + zod content schema (ink, content, learning records, help anchor) |
| `src/storage/db.ts` | A0 | The single IndexedDB database, migrations, serialized revision-checked ink writes, failure injection for tests |
| `src/storage/*` (other) | A5 | Repositories (notebooks, attempts, review cards, mistakes, settings), backup export/import |
| `src/content/` | A0 | Loads + indexes validated course JSON and illustration URLs |
| `content/` | A2 | Authored course JSON (`course.json`, `lessons/*.json`) and original SVG illustrations (`illustrations/`) |
| `src/ink/` | A4 | Ink engine: model ops, geometry, renderer, gesture state machine, `InkDocumentView`, `InkToolbar`, tool store, save status, export |
| `src/notebook/` | A4 | Notebook library + page management UI (uses `src/ink`) |
| `src/reader/` | A5 | Textbook reader: lesson page renderer (blocks), hide/reveal, word tap → translation/audio, Ask controls |
| `src/learning/` | A5 | Exercise engine + grading, scheduler, mistake log, review session, tests/exams |
| `src/tutor/` | A5 | Ask My Finnish Teacher: anchor building, authored help resolver, online adapter client, consent, saved explanations |
| `src/ui/` | A5 | App shell (Today / Book / Notebook / Review / Tests, Settings), shared UI primitives, audio (speech + recorder) |
| `api/tutor.ts` | A5 (agreed) | Optional provider-neutral server adapter (Vercel-style function). Keys from server env only |
| `tests/` | per role | Vitest unit/integration; `tests/e2e` Playwright (A6) |

## Page model
- Every page (textbook or notebook) has fixed LOGICAL dimensions: width **768**, height per page (notebook 1024; textbook pages are a uniform **768 × 1086** book page, A4 proportion — repaginated by `scripts/repaginate.py` from a `scripts/measure-pages.mjs` WebKit measurement; the contract still allows 600–2400 for exception pages).
- The textbook reader uses `InkDocumentView layout="book"`: one page (portrait) or a two-page spread (landscape) fitted to the view, turned by finger swipe (touch events; finger touches are never captured for ink in pen-only mode), edge arrows or ←/→. Off-spread pages stay mounted, hidden off-screen (`.ink-page--hidden`). The notebook keeps the vertical `scroll` layout.
- The page is rendered at logical size and scaled for presentation (`scale = viewportWidth / 768 × zoom`). Ink is stored in logical units; pointer client coords are mapped through the inverse page transform (`getBoundingClientRect` of the page box ÷ scale).
- Textbook content is immutable; ink lives in `InkPage` records with id `lesson:<pageId>` and stores `contentRevision`. If a page's content revision changes, the old ink is kept and pinned to its revision (shown with a notice) — never silently moved.
- Hide/reveal masks content inside fixed slots (no reflow); hidden text is `aria-hidden` and not selectable.

## Pointer routing (ink vs read)
- The ink document view listens to pointer events on the page container in the **capture** phase.
- **Ink mode:** `pointerType === 'pen'` (or `touch` when finger-drawing is enabled, or `mouse` for dev) starts a stroke; the event is stopped so content does not react. Finger touches are NOT captured in pen-only mode → native scroll and taps on content still work. To stop Safari scrolling while the Pencil draws, a non-passive `touchmove` listener calls `preventDefault()` only for `touch.touchType === 'stylus'`.
- **Read mode:** no ink; content is interactive (tap words, reveal, Ask, type answers, select text).
- Pinch zoom on the document is a custom two-finger gesture inside the ink view; elsewhere native behaviour is kept. No global `touch-action: none`.

## Persistence
- Ink: each completed stroke/edit → in-memory page update → `inkRepository.savePage` (serialized per page, revision check) → `Saving…` → `Saved` only after `tx.done`. Errors → visible error + Retry + suggestion to export backup.
- Flush pending ink on `visibilitychange: hidden`, page navigation and before route changes (`flushAllInk()`).
- Backup: versioned JSON export of all `BACKUP_STORES` with schema version, validated (zod) on import, restore preview, automatic pre-restore backup download.

## Tutor
- `HelpAnchor` is built from the VISIBLE block/selection only. Authored resolver maps (anchor.helpIds | conceptIds | lesson) + action → `TutorResponse`; repeated "simpler" returns the next different authored explanation.
- Online provider: client calls `/api/tutor` with `TutorRequest` (excerpt, action, question, bounded same-concept history). Disabled until configured and consented; disabled entirely in exams. Server validates input, limits length, timeouts, rate limit, never logs keys, returns structured JSON validated client-side.

## Audio
- `speechSynthesis` with a voice whose `lang` starts with `fi`; slow (rate 0.7) and natural (rate 1.0), repeat; cancel on navigation. If no Finnish voice → disabled buttons with explanation (never an English voice).
- Recording: `MediaRecorder` + `getUserMedia({audio:true})` requested only on tap; recordings kept in memory unless saved.

## Key decisions (lead)
- Vite 5.4 (Vitest 2.1 compatible), React 18.3, zod 3, idb 8, perfect-freehand 1.2 for pressure outlines, jsPDF for notebook PDF export, Playwright WebKit for e2e (not a substitute for real iPad tests).
- Content is JSON (not TS) so authors can edit it without touching app logic; validated at build (`npm run validate:content`).
