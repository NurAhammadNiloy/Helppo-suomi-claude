# HELPPO SUOMI — PLATFORM-NEUTRAL MULTI-AGENT MASTER BUILD SPECIFICATION

**Project:** Helppo Suomi — Finnish textbook and Apple Pencil notebook in one iPad web app  
**Scope:** iPad Safari and iPad Home Screen web app only  
**Priority:** Beginner-friendly Finnish teaching + excellent handwriting + contextual in-line tutor  
**Audience:** One adult absolute beginner who understands English and speaks Bengali  
**Delivery:** Working, tested repository; not a mockup  
**Instruction precedence:** This consolidated specification replaces all earlier versions and supplementary messages. Do not silently restore removed features.

---

## 0. Start here — instruction to the lead development agent

This specification is tool- and model-neutral. Use the actual delegation and execution tools available in your environment; do not assume any specific vendor command, agent syntax or model. The same requirements, scope, priorities and acceptance tests apply regardless of the development environment. The lead remains responsible for all outcomes. Do not select a tutor model merely because it matches the development environment; keep the tutor adapter provider-neutral. `AGENTS.md` is a canonical project instruction file; if your environment needs another instruction filename, create only a short pointer to the canonical file, without changing the product requirements.

Read this entire document before editing files. You are the lead agent accountable for the entire outcome, including educational quality, implementation, integration and testing. Build a single coherent application, not several separate apps.

Use real specialist subagents when your development environment supports them. First inspect available delegation capabilities and repository instructions. If subagents are unavailable, execute the roles sequentially yourself, clearly record that fallback and do not claim independent agent review. Do not add a multi-agent runtime inside the learner-facing product. Multi-agent orchestration is a **development method only**. The explicitly requested contextual teacher is a single optional online model integration with an always-available authored offline help path; see section 7A.

Inspect the repository, preserve existing relevant work, create a concise task graph, delegate the first independent tasks, then implement the initial release in the dependency order below. Use existing tools and libraries where appropriate. Do not ask the learner about routine engineering choices; choose sensible defaults and document them. Ask only when access, safety or a genuinely consequential unresolved requirement prevents progress.

**Do not stop after producing a plan.** Deliver an actual working pilot with real Finnish lessons and a functional Pencil notebook. If the run cannot complete the entire course, finish and verify a meaningful vertical slice, commit or preserve work as permitted, and leave an exact continuation task list. Never describe unbuilt work as complete.

### Non-negotiable priorities, in order

1. Accurate, comprehensible, progressively taught Finnish.
2. Natural, dependable Apple Pencil writing on lesson pages and in a personal notebook.
3. Contextual explanations wherever the learner gets stuck, independent recall, handwriting practice and effective corrective feedback.
4. Persistence and recoverability of the learner's work.
5. A calm, iPad-native-feeling interface.
6. Course expansion only after the pilot is usable and reviewed.

## 1. User and product scope

The learner is an adult Bangladeshi university student in Finland, with basic English comprehension and very limited Finnish. Observed difficulties include distinguishing a noun from a verb (`opiskelija` vs `opiskelen`), attaching personal endings, building sentences, remembering vocabulary and understanding spoken questions. These are working observations, not a medical or educational diagnosis. Explain concepts at a level accessible to a 15-year-old beginner without infantilizing the adult user. The primary instructional language is simple English; optional Bengali explanations are useful only where accurate and reviewed. Finnish is the target language.

Create an original digital textbook, exercise book, handwritten notebook, vocabulary recall tool and examination practice system inside one website. Use Suomen mestari 1 as a general curriculum reference, verify the edition, and align topics where practical. Do not reproduce its protected text, artwork, exercises or page designs. Do not claim superiority without learner outcome evidence.

**Target device only:** iPad with Apple Pencil, Safari and optionally installed Home Screen web app. Support portrait, landscape and reasonable iPad split-screen widths. A desktop browser may be used for development and automated tests, not as a product target. Do not invest in phone layouts, Android support or a desktop experience.

**Explicitly excluded:** user accounts, cloud synchronization, subscription/payments, social features, gamification economy, OCR or automatic grading of handwriting, pronunciation scoring, native iOS app, Android app, teacher dashboard, LMS integrations, collaborative editing, generic PDF editing or importing, infinite whiteboard, audio note synchronization, handwriting-to-text, complex shape recognition, sticker marketplace. Do not build these unless a future user explicitly requests them. Ordinary typed input remains useful for deterministic grading. The Apple Pencil experience and all core lessons must not depend on paid services or external note apps. A minimal protected tutor endpoint is the only permitted optional backend exception; no cloud accounts, mandatory AI subscription or broad chatbot platform. See section 7A.

## 2. Multi-agent operating model

Use at most 3 concurrently active specialist agents initially. Increase only if the environment supports it and there is a real independent task. Avoid unnecessary nested agents. Lead maintains `docs/TASKS.md` with owner, dependencies, write scope, deliverable and status. Agents must read this master specification and any existing applicable repository instructions (including `AGENTS.md` or equivalent when present). Lead owns shared contracts and integration.

| Role | Specific assignment | Exclusive write scope (adapt to existing repo) | Delivery gate |
|---|---|---|---|
| A0 Lead/integrator | Decide architecture, lock contracts, assign tasks, integrate, run final checks | root config, shared types, app composition, AGENTS.md, task ledger | G0–G5 |
| A1 Research + curriculum | Verify educational evidence; map Pre-A1/A1 and subsequent coverage; define prerequisites, learning objectives and pacing | docs/research/, docs/CURRICULUM.md, docs/TEACHING.md | G0 |
| A2 Textbook author | Write original Finnish/English lesson content, visual briefs, dialogues, examples, exercises, accepted answers, rationales and anchored offline tutor explanations | content/ authored data, content/illustrations/ | G1, G4 |
| A3 Finnish reviewer + assessment | Independently check A2 output and tutor example fixtures, design grading rules, delayed recall checks and assessment rubrics; report rather than silently rewrite authored files | docs/reviews/, assessment fixtures and review reports | G1, G4 |
| A4 Pencil + notebook engineer | Build the ink model, input, renderer, tools, page anchoring, note library, undo/redo and persistence adapter usage | src/ink/, src/notebook/, tests/ink/ | G2, G3 |
| A5 App + learning engineer | Build iPad shell, textbook reader, contextual tutor UI and adapter, exercise UI, recall, review scheduler, mistake log, local storage adapters and export/import | src/learning/, src/reader/, src/tutor/, src/storage/, src/ui/, tests/learning/, tests/tutor/; optional tutor endpoint path agreed by A0 | G2, G3 |
| A6 Independent QA | Verify education fixtures, ink behavior, contextual tutor, privacy, exam isolation, recovery, offline, accessibility and iPad layout; collect manual device checklist and defects | tests/e2e/, docs/QA.md, docs/IPAD_TEST.md | G3–G5 |

A0 can split a large role into subtasks when justified but should not invent more specialist roles for appearance. A3 must review authored content independently from A2 when actual delegation is possible. A6 must not rubber-stamp the implementers' assertions. AI-based reviews are not human Finnish teacher certification.

### Delegation contract

Each subagent receives: task ID, objective, input files, exact writable paths, read-only dependencies, non-goals, test commands, output artifact paths and acceptance conditions. It returns:

- Files changed and a concise summary.
- Evidence and commands run, with actual results.
- Open defects, uncertainties and any proposed contract changes.
- Handoff instructions and next dependent task.

Use separate worktrees/branches if available and safe; otherwise use nonoverlapping paths in the same workspace. No agent edits another agent's owned paths or shared contracts without lead approval. No concurrent schema/package-lock edits. Research and code agents can read all needed project files. Use local repository state as source of truth; do not copy private data into external services. Do not push or deploy to a remote without authorization.

### Dependency graph and gates

- **G0:** A1 research and A0 architecture/contracts; A4 may concurrently prototype pen input in its owned sandbox. A2 starts content after learning outcomes and schemas are agreed. A5 starts shell/storage after contracts are agreed.
- **G1:** A2 finishes K0/K1 first; A3 reviews, returns exact defects; A2 fixes, A3 rechecks. Create validated lesson/exercise fixtures for A5. A4 and A5 may continue their independent engineering.
- **G2:** A4 Pencil spike and A5 learning engine pass their own tests. A0 integrates reader/ink layers with a shared persistence contract and real lesson content.
- **G3:** A6 tests the integrated vertical slice including actual handwriting interaction paths (synthetic browser tests only where hardware unavailable), local backup, contextual offline tutor, optional online tutor configuration, delayed recall and exam masking. Fix blocking failures before expanding content.
- **G4:** Extend to chapters 2–3 first; review all new content. Expand remaining chapters in reviewed batches, only if capacity permits. Use no placeholders presented as lessons.
- **G5:** Release candidate. Run lint, typecheck, unit, integration, end-to-end and production build. Document real-iPad test status and remaining limitations. A0 publishes a truthful feature/status matrix, not an unsupported completion claim.

## 3. Educational research requirements (A1)

Before mass authoring, review credible sources and write `docs/research/EVIDENCE.md`. Include full citations, verified links, what each study actually supports, population/context, limitations and a specific product requirement derived from it. Distinguish general educational research, second-language evidence, and Finnish-specific evidence. If access is blocked, mark it and do not invent findings. Avoid reading copyrighted full textbooks from unauthorized sources.

Starting references to verify:

- Paul Nation, *The Four Strands*, Innovation in Language Learning and Teaching (2007): https://doi.org/10.2167/illt039.0 . Balance meaning-focused input, meaning-focused output, language-focused learning and fluency development across a course, not rigidly per screen.
- Kim and Webb, *The Effects of Spaced Practice on Second Language Learning: A Meta-Analysis* (2022). Verify bibliographic record and effect interpretation.
- Dunlosky et al., *Improving Students' Learning With Effective Learning Techniques* (2013): https://doi.org/10.1177/1529100612453266 . Retrieval and distributed practice; distinguish general learning from language-specific evidence.
- Finnish morphology intervention: https://doi.org/10.1080/09588221.2024.2365664 . Review methods, outcomes and limitations; do not overgeneralize to fluency.
- CEFR and Companion Volume: https://www.coe.int/en/web/common-european-framework-reference-languages . Use relevant can-do descriptors; no certification claims.
- Finnish National Agency for Education integration curriculum: https://www.oph.fi/en/ . Verify current applicability.
- University of Helsinki Finnish course objectives: https://www.helsinki.fi/ ; Aalto OpenLearning: https://openlearning.aalto.fi/ ; Kielibuusti: https://www.kielibuusti.fi/en/learn-finnish ; Uusi kielemme: https://uusikielemme.fi/ ; Finnlectura: https://finnlectura.fi/ . Verify relevant specific pages before citing.
- Brian Tomlinson on language materials development; Richard Mayer on multimedia learning; John Sweller and colleagues on worked examples and cognitive load. Locate credible specific references.

Turn findings into actionable authoring rules. A lesson starts with a meaningful situation, presents a few useful words and one manageable pattern, demonstrates complete examples, reduces hints gradually, requires independent retrieval and production, then revisits the pattern later. Use audio and illustrations purposefully, not decoratively. Teach useful language chunks immediately; do not force a long grammar terminology course before the learner can communicate. Mix recognition and production, spaced review, listening, reading and speaking. Use simple English, not jargon; explain any necessary terms. No claim that a method is proven specifically for all Finnish learners unless the evidence supports it.

## 4. Curriculum and authoring contract (A1/A2/A3)

Plan a complete beginner course. The proposed sequence below is a provisional original outline, not the verified table of contents of any edition of Suomen mestari 1. A1 may adjust it and must document deviations. Initial release target is K0–K3, with fully working K0/K1 pilot first. Subsequent content covers remaining topics; do not claim A2 mastery until mapped and assessed. Include a diagnostic with opt-out and no requirement to pass before learning.

| Unit | Outcomes and candidate content |
|---|---|
| K0 Start from zero | Greet; distinguish Finnish short/long sounds; recognize personal pronouns; understand what a sentence, noun, verb, stem and ending are through examples; use 3–5 useful phrases immediately |
| K1 Introductions | Greet, introduce yourself, ask names and respond politely; olla, basic numbers, yes/no questions |
| K2 Identity and languages | Say where from and where living; languages; asua, puhua, opiskella; personal endings; questions and negatives; relevant vowel harmony and partitive chunks |
| K3 Personal information | Age, contact details, weather, seasons, dates; short interview; consolidate K1/K2 and oral exam tasks |
| K4 Family and description | Family, appearance, adjectives, colours and possession |
| K5 Daily routines | Time, weekdays, routine actions, verb patterns and short narratives |
| K6 Home and places | Rooms, objects, location and direction cases, common stem changes |
| K7 Transport | Routes, tickets, directions, asking for help, practical service encounters |
| K8 Food and shopping | Quantities, prices, requests, menus and partitive use |
| K9 Work and studies | Professions, schedules, simple job/university interactions; consolidate key patterns |

A1 creates a lesson inventory with IDs, prerequisites, CEFR-linked can-do goals, vocabulary and grammar introduction points, review links, and assessment targets. Include an explicit gap map for any later A2 topics (e.g. broader tense, case and discourse use). Start with manageable lesson durations (roughly 10–20 minutes as a design estimate; learner controls pace). A1 chooses progression based on evidence, not arbitrary page count.

### Required mini-lesson structure

1. One or two plain-language learning goals and a tiny recall warm-up (except first lesson).
2. Short realistic dialogue/situation with Finnish audio at normal and slow speeds wherever supported.
3. Small set of new vocabulary (initially 5–8 items or fewer if difficult) with meaning, useful example and image when it adds meaning.
4. Sentence breakdown (natural translation plus word-by-word gloss where useful; explain when meanings don't map one-to-one).
5. One main rule explained with highlighted stems/endings and at least two contrasting examples.
6. Fully worked exercise, guided exercise, partial hints, then independent answer.
7. Pencil writing area(s), typed answer option and revealable model answer.
8. Listening or reading comprehension and a speaking or meaningful writing task.
9. Short independent check; schedule later review, summarize what to practise next.

Do not make every screen contain all nine steps at once. Do not introduce unknown words in graded beginner tasks without context, except explicitly labelled diagnostics. Revisit past material cumulatively. Avoid overlong vocabulary dumps. Use adult-relevant scenarios (class, shop, transport, home, work), not childish characters. Use standard Finnish first for writing, clearly label common spoken variants (e.g. minä olen / mä oon), and avoid claiming one colloquial form is universal.

### Mandatory multimedia authoring standard (A2/A3/A5)

- Include meaningful, high-quality educational images throughout every applicable chapter. Illustrate concrete vocabulary, everyday situations, actions and spatial concepts. Abstract grammar should use clear diagrams and worked examples rather than decorative images.
- Use available image-generation tools, original illustrations, appropriately licensed photographs or original SVG diagrams. Do not use emojis, generic icons, broken links or empty containers as substitutes for required instructional illustrations. Maintain asset provenance, licensing and attribution. Prefer locally bundled assets; no reliance on random remote image URLs.
- Provide in-line Finnish audio controls for taught vocabulary, example sentences, questions and dialogues. Include slow, normal and repeat playback. Use the audio implementation and fallback policy in section 9. Audio must play the exact intended Finnish content.
- Teach sound contrasts, sentence patterns and word endings with visual comparisons. Use simple animations only when movement conveys a genuine teaching concept, respect reduced-motion settings and provide a static equivalent. No gratuitous animation or multimedia infrastructure.
- Include actual listening comprehension, dictation and guided oral conversation practice; do not merely label text exercises as listening tasks. Do not reveal the answer in a transcript before the learner attempts a listening test. Provide accessible alternatives without falsely scoring them as listening.
- Keep illustrations and audio controls inside the textbook and relevant practice screens. Cache bundled multimedia for offline use when technically possible. Explain whether device speech synthesis or optional online audio can actually work offline.
- A3 verifies the meaning, Finnish text and pedagogy of multimedia; A5 verifies playback and rendering; A6 independently checks representative lessons, missing assets and unsupported audio states. Use a content audit for missing required image/audio metadata. Never report nonfunctional audio buttons or placeholder artwork as complete. Record per-unit coverage and actual limitations.

### Accuracy examples and reviewer checks

- `opiskelija` = student (noun); `opiskella` = to study; `opiskelen` = I study. `Minä olen opiskelija.` vs `Minä opiskelen suomea.`
- `Minä asun Kokkolassa.` and `Asun Kokkolassa.` are valid alternatives. `Sinä asut Kokkolassa.`
- `Olen kotoisin Bangladeshista.`; `Olen bangladeshilainen.` Nationalities and languages generally lowercase in Finnish.
- `Puhutko sinä suomea?` / `Puhutko suomea?` and `Puhun vähän suomea.`
- `En opiskele.` not `En opiskelen.` Explain negative verb + appropriate main verb form.
- `tuli` (fire), `tuuli` (wind), `tulli` (customs): sound length matters. Do not grade pronunciation from speech recognition.
- `talossa`, `talosta`, `taloon`: inside, out of/from, into. Use a simple movement diagram; do not imply all nouns have identical stems/endings.

A3 checks every Finnish form and gloss, naturalness, accepted alternatives, instructions, pedagogical prerequisites, exercise ambiguity, and spoken/standard distinctions. Record defects by stable content ID, severity, correction and re-review status. Use dictionaries/grammar sources where uncertain. Do not label automated review as native-speaker or qualified teacher approval. Flag questionable material and withhold from release if materially wrong. A2 supplies original simple SVGs or properly licensed images with attribution and accessible alt text; no copyrighted book images. Alt text must not give away graded visual answers: provide equivalent accessible tasks instead.

## 5. iPad interaction and product design (A0/A5)

Create a single app with five primary destinations: **Today**, **Book**, **Notebook**, **Review**, **Tests**. Settings are available from the top bar. Vocabulary and grammar are searchable sections inside Book, not extra apps. Today opens the last studied lesson, due reviews, and recent handwritten notes. No fake percentage bars or engagement metrics.

Design a quiet, mature digital textbook. Use a sidebar in landscape, collapsible chapter drawer in portrait; retain a stable main reading/writing area. Use system fonts, clear Finnish typography (including ä/ö), generous margins, meaningful diagrams, subtle dividers, and comfortable text sizes. Keep touch controls at least 44 CSS px where feasible. Support light/dark UI while allowing notebook paper to remain light; ink and background contrast must stay readable. Avoid unnecessary animations. Respect reduced motion, accessibility zoom and screen reader controls. Do not copy the visual identity of Goodnotes, Notability or Apple Notes.

### Reader layout

- Left navigation: chapter and lesson titles, current position, bookmarks; collapsible.
- Main area: stable textbook page(s) with readable content, illustrations, examples, inline vocabulary/grammar, writing zones, and page margins. Native-feeling page navigation and continuous vertical scroll when practical.
- Top compact tool strip: reading/inking modes, pen, pencil, highlighter, eraser, lasso, undo, redo, favourite colors, width, zoom, page options; tool popovers for additional settings. Do not obstruct the exercise text or writing region.
- Tap a word or explicit reveal control in reading mode to access translations and audio. Select a word, line, sentence, diagram caption or rule, or tap its accessible **Ask my teacher** control to open an anchored tutor without leaving the lesson (section 7A). Pencil can annotate the page in inking mode; selection and writing must not conflict. Provide clear mode state.
- Keep reading, notes, exercises, review and tests connected by stable content IDs. A learner can open a note's originating lesson and return without losing work.
- Allow one-tap opening of a blank study note from a lesson, and quick switching between book and note. A side-by-side book/note view is a P1 enhancement for sufficiently wide landscape layouts, not mandatory at the expense of pen quality.

## 6. APPLE PENCIL — PRIMARY ENGINEERING FEATURE (A4)

**Goal:** handwriting that feels as close as practicable to an iPad notebook app in a browser. Use Goodnotes, Notability and Apple Notes as experience references, not promises of identical native performance. This is not a tiny signature pad or a separate PDF. Pencil writing is central to the book.

### 6.1 P0 required capabilities

| Feature | Observable requirement |
|---|---|
| Write on lesson pages | Annotate text, images, margins and ruled answer areas; keep ink spatially aligned with its page |
| Personal notebook | Create, name, edit and delete notebooks; add, reorder, duplicate and delete note pages; find them by title; reopen last page |
| Paper | A4-like or iPad-friendly fixed logical pages, blank/ruled/grid/dot templates; select template for a new page without changing existing ink |
| Pen | Smooth monoline/ballpoint writing, controllable thickness and color; responsive tapered pressure pen if hardware reports valid pressure |
| Pencil | Graphite-style soft tool, pressure-sensitive opacity when supported; predictable solid fallback |
| Highlighter | Translucent wide strokes, clear text beneath, predictable opacity; avoid excessively dark overlap from segments of the same stroke |
| Eraser | Stroke eraser removes a touched stroke; partial/segment eraser removes only intersected portions and preserves rest; adjustable size |
| Lasso | Draw selection, select intersecting/contained strokes with documented rule, move/copy/delete, deselect; allow resize/rotation in P1 |
| Undo / redo | Transaction-level history for drawing, erasing, moving, pasting and clearing; no history corruption after undo then new action |
| Favorites | At least three pen colors and widths, recent tool settings, persistent across pages |
| Touch controls | Pen-only default; finger scroll/pan and pinch zoom; optional finger drawing mode; no accidental palm ink while pen is active |
| Zoom | Fit width, 100%, smooth explicit zoom and pinch gesture where reliable; preserve anchor; support writing at zoom; no offset |
| Persistence | Save every finished stroke and edit, restore after refresh, app background and navigation; show actual save state and failures |
| Export | Export selected page or notebook/book annotations as printable PDF or image; export restorable structured backup separately |

Do not add tools with no implemented behavior. If graphite texture is expensive or causes delay, prefer a responsive simpler pencil with documented visual trade-off. Prioritize good writing over large numbers of brushes.

### 6.2 Page model: stable ink over readable content

Use a paginated, versioned document model. The same logical page has constant width/height in document coordinates; zoom and viewport resizing change presentation only. Choose logical dimensions and document them (e.g. 768 x 1024 units) after layout tests. Use consistent scaling between rendered lesson content and ink. A full-size page drawing layer must cover the whole writable area, not only isolated answer boxes. Interactive elements are available through an explicit reading/selection mode or carefully controlled pointer routing.

Avoid reflowing annotated content when reveal/hide state changes: reserve the original slot, mask content visually and semantically, and keep page dimensions stable. Expanded grammar detail can appear in a popover or separate page, rather than moving ink. Text zoom must preserve ink anchors: scale the full page or explicitly provide a read-only reflow view; do not silently reflow annotated pages. Fixed content page templates must be validated for overflow and iPad portrait/landscape fit. Separate per-question answer regions use stable IDs and page coordinates. Do not use absolute screen pixels as permanent coordinates.

Course revisions must not invalidate existing work. Store page template version and content revision with annotations; pin old annotated versions or implement tested explicit migrations. Never silently relocate or discard old notes. Notebook and textbook ink use the same underlying engine; textbook content is immutable and ink remains separately editable.

### 6.3 Input and gesture design

Read current browser documentation before committing to a strategy:

- https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pointerType
- https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure
- https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents
- https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
- https://webkit.org/blog/16301/webkit-features-in-safari-18-2/

Target iPadOS/Safari 18.2+ as a provisional baseline (verify support and document the minimum actually tested); progressively enhance and use fallbacks when capabilities are missing. Use HTTPS for deployed PWA. Do not sniff user-agent to detect pen support. Feature-detect individual APIs. Apple Pencil model differences matter (not every model reports pressure, tilt, hover, double tap, squeeze or barrel roll). Do not require advanced hardware features; tool buttons always work.

- Use Pointer Events, `pointerType`, pointer IDs, `setPointerCapture` where safe, pressure and tilt only when supported, `pointercancel`, `lostpointercapture`, and cleanup on blur/visibility transitions. Handle dots and quick short strokes as well as long strokes. Prevent strokes spanning unrelated pages.
- Consume `getCoalescedEvents()` when supported; fallback to ordinary pointer events. If using predicted points, render them only as disposable previews; never save predictions as real strokes. Avoid duplicate or out-of-order points.
- Use a single well-defined gesture state machine (idle, inking, erasing, selecting, panning, pinching). Pen down begins a stroke in ink mode; touch contacts cannot create ink in pen-only mode. Ignore incidental touch while a pen stroke is active. When no pen is active, support deliberate one-finger pan/scroll and two-finger pinch.
- Scope `touch-action` and event cancellation to writable surfaces and gestures. Browser gesture handling can cancel pen/touch streams; test exact behavior. If native scrolling conflicts with pen drawing, implement controlled page pan/pinch inside the ink surface with custom gestures, while keeping normal native scrolling in surrounding app areas. No global touch-action:none. Provide explicit pan/read mode and zoom buttons as fallbacks. Do not claim OS-level palm rejection; browser-level pen filtering and intentional gesture handling are the goal.
- Map pointer client coordinates through the inverse current viewport/page transform. Account for scrolling, zoom, page offset, transforms and DPR. Do not use raw `offsetX/Y` as the sole coordinate source. Test after scroll, pinch and orientation changes.
- Keep interaction local during a stroke; do not trigger global React re-render or disk write per point. Commit stroke/edit transactions after completion; checkpoint long active strokes when safe. Handle interrupted pointer streams without losing completed work or leaving a stuck drawing state. Ignore extra pen pointers gracefully.

### 6.4 Rendering and stroke geometry

Use a Canvas 2D renderer or a carefully evaluated equivalent. Keep data model separate from renderer. Choose a stable maintained stroke smoothing library or implement a small tested algorithm; do not adopt a heavyweight drawing framework just for appearance. Use vector points and pressure-based outlines or rounded segments; keep corners, small Finnish diacritics and dots legible. Avoid aggressive smoothing that changes written letters. Low pressure should not make strokes invisible. Use fixed width fallback for devices reporting no meaningful pressure. Render immediately; batch via requestAnimationFrame if beneficial. Separate committed ink layer and active preview layer; use transparent layers over stable page backgrounds. Highlighter compositing must be consistent across live preview and redraw. Keep immutable source data; pixel buffers are caches only.

Scale canvas backing dimensions for DPR and zoom within memory limits; clamp raster size where necessary and tile or virtualize if measured performance requires it. Do not keep full high-DPR canvases for every notebook page. Mount current and nearby pages only, flush edits before eviction, and render thumbnails lazily. Test long notes (20 pages, a few thousand strokes) without obvious UI stalls or unbounded memory growth. Target responsive 60 Hz-class writing where hardware/browser permits; report measurements and actual conditions, not unsupported native-equivalence claims.

### 6.5 Ink data and edit semantics

Lead owns a shared typed contract. A reasonable model (adapt and version deliberately):

```ts
type InkPoint = { x: number; y: number; t: number; pressure?: number; tiltX?: number; tiltY?: number };
type Stroke = {
  id: string; tool: 'pen' | 'pencil' | 'highlighter';
  color: string; width: number; opacity: number;
  points: InkPoint[]; createdAt: number;
};
type InkPage = {
  id: string; documentId: string; templateVersion: number;
  width: number; height: number; revision: number;
  strokes: Stroke[]; updatedAt: number;
};
```

Store normalized pressure and page coordinates. Timestamps should be internally consistent. Add bounds/spatial indexing only when justified. Represent edits as reversible commands or immutable transactions. Erasing a stroke should use hit-testing with width/zoom awareness; a partial eraser must split geometry into valid segments with stable new IDs, and undo must restore the original geometry. Lasso move/copy uses a transform in page coordinates and one atomic undo command; ensure copies get unique IDs. Clearing a page requires undo or confirmation. Deleting a note requires confirmation and recoverable trash or clearly warned irreversible behavior. Save page order, titles, paper template, zoom preference and selected tools where appropriate. History may be session-local if explicitly documented; saved ink itself must persist. Never depend on screenshots as the sole source of truth.

### 6.6 Pencil and notebook acceptance tests (blocking)

| Test ID | Steps | Pass criteria |
|---|---|---|
| INK-01 | Write `Minä opiskelen suomea.` including ä and dots | Continuous strokes and dots, no missing first stroke or stray line |
| INK-02 | Write near all page corners, scroll, rotate, zoom to 200% | Existing ink stays aligned; new ink starts at tip location |
| INK-03 | Rest finger/palm while writing; lift pen, finger pan | No touch-created ink in pen-only mode; pan works after pen release |
| INK-04 | Pinch then write; cancel pointer midway; navigate back | No stuck modes, accidental lines, or lost completed strokes |
| INK-05 | Write, highlight, erase part, undo, redo, lasso move and copy | Each action produces correct geometry and reversible history |
| INK-06 | Write on a lesson page and hide/reveal translations | Ink anchors do not move; masked answer is not leaked |
| INK-07 | Write, wait for Saved, refresh; background and reopen | Committed ink and page identity restored exactly |
| INK-08 | Rapidly switch 5 pages after writing; duplicate/reorder notebook pages | No lost or misassigned strokes; unique IDs |
| INK-09 | Simulate storage failure and quota failure | Visible error, retry/export path; no false Saved label |
| INK-10 | Export a page and restore a full backup | Page content and handwriting appear in export; restored editable strokes match |
| INK-11 | Use a pressure-capable pen and non-pressure fallback | Tools produce readable strokes in both paths; capability handling honest |
| INK-12 | Study and annotate in airplane mode after offline setup | Content and completed ink available; changes saved locally |

Automated unit tests cover geometry, transforms, eraser, history, serialization and recovery. Synthetic browser pointer tests cover routing and basic drawing, but cannot prove physical latency, palm rejection or Pencil hardware behavior. A6 creates `docs/IPAD_TEST.md` with exact manual steps, device model/iPadOS/Pencil model, Safari vs installed PWA, actual results and open defects. Physical tests are required before claiming hardware verification. If no device available, mark these checks **pending user verification**. Provide a small built-in Pencil calibration page with line, dot, pressure and zoom exercises so the user can test on their own iPad.

### 6.7 P1 only after P0 is stable

Selection resize/rotation, reusable zoom-writing box, quick note split-view, margin notes index, shape/line assist limited to useful textbook annotations, richer pencil appearance. No generic full-feature note editor clone. Do not spend release time on handwriting-to-text, native Pencil shortcuts or OS-only APIs not exposed to Safari. If hardware events such as squeeze or double tap are genuinely exposed in a supported browser, treat them as optional enhancement after testing, not a requirement.

## 7. Interactive book and practice engine (A5)

### Hide and reveal

A learner must be able to hide Finnish, hide English, show both, hide a question, hide its answer, reveal individual rows/cells, reveal all (practice only), and reset. Allow reverse recall (English → Finnish and Finnish → English); shuffle on dedicated recall cards, not on pages containing annotations. Mask in fixed-size slots without layout reflow. Hidden text must not be visible via accessible labels, browser text selection or the UI's answer previews. This is a self-study feature, not secure anti-cheat; local content still exists in the client. Exams use separate rendering state that does not expose reveal controls, correctness indicators, model answers or translation hints before submission. No overlap between exam and practice visibility settings.

### Exercise engine

Implement reusable exercise types, not hardcoded one-off screens. P0: two-way typed translation, fill-in-blank, choice, word ordering with tap-based alternative to dragging, word ending/conjugation, image matching, short reading/listening comprehension, handwritten open response with model answer, oral self-practice. P1: dictation, richer dialogue simulations and mixed transfer tests. Every item has stable ID, skill tags, prerequisite IDs, prompt and answer modes, correct/alternative responses, hints, rationale, common-mistake feedback, difficulty and review policy. Handwritten answers remain editable and can be compared with the model answer; the learner marks self-assessed outcome. Do not pretend to recognize handwriting or assign automated scores to it.

Typed grading: normalize Unicode NFC, whitespace and explicitly allowed punctuation/case variation. Preserve ä/ö and meaningful long sounds. Do not accept a wrong case ending or conjugation through fuzzy matching. Accept curated alternatives such as omission of minä, when valid. Provide clear feedback rather than only red/green. Allow manual override of an ambiguous answer without presenting it as linguistically certified. Distinguish automatic and self-assessed scores. Log errors by skill and supply different examples testing the same rule.

### Shared content data contracts

A0 locks schema with A1/A2/A3/A5 before independent implementation. Use JSON or typed source validated at build time. Suggested minimal structure:

```ts
type Lesson = {
  id: string; chapterId: string; titleFi: string; titleEn: string;
  revision: number; prerequisiteIds: string[]; objectiveIds: string[];
  pages: PageDefinition[]; vocabIds: string[]; exerciseIds: string[];
  reviewStatus: 'draft' | 'ai-reviewed' | 'human-reviewed';
};
type Exercise = {
  id: string; lessonId: string; kind: string; skillIds: string[];
  prompt: string; acceptedAnswers?: string[]; hints: string[];
  modelAnswer?: string; explanation: string;
  mistakes?: { match: string; feedback: string }[];
  grading: 'objective' | 'self-assessed';
};
```

PageDefinition must include a stable page ID, logical dimensions, revision and layout/slot identifiers. Include vocabulary natural glosses, contextual examples, syllable/audio metadata and attribution. Define explicit source/provenance and review metadata for content and illustrations. Separate authored content from learner records. Build validation rejects duplicate IDs, missing references, invalid exercise configs and circular prerequisites. Use intentional page layouts, not overflowing generated page text. Course content should be editable without modifying application logic.

## 7A. Ask My Finnish Teacher — contextual, in-line learning support (P0)

### Objective and non-goals

The learner must be able to ask why **any visible word, line, sentence, concept, grammar rule, illustration caption or practice instruction** works the way it does without leaving the book. This is not a generic chat page, a second application, a multi-agent runtime or a replacement for reviewed content. Prioritize a small, well-integrated teacher that can explain something differently when the first explanation fails. The core app, handwriting and all authored help must work without an AI account, API key, network connection or payment.

### Interaction requirements — iPad and Apple Pencil only

- In reading mode, tap the explicit Ask control on each meaningful content block, or select a visible text range and invoke Ask in a small accessible contextual menu. A tap-based fallback is mandatory when Safari native selection is unreliable. Support selections with finger or Pencil where browser input permits. Do not hijack native selection, long-press scrolling or drawing.
- In inking mode, Pencil remains a writing tool. Provide an explicit Ask/Read mode switch and block-level Ask controls; do not make a drawn stroke trigger a tutor. Preserve active tool, selection, zoom, page position and all unsaved ink. Flush completed strokes before navigating where required.
- Show a non-reflowing popover or side sheet in landscape and a dismissible sheet in portrait. It must not move existing page content or handwriting anchors. Show the selected quotation, lesson title and a clear close/return action. Keep the question input usable with the iPad software keyboard and VoiceOver.
- Offer immediate actions: **What does this mean?**, **Why is this ending used?**, **Explain word by word**, **Explain more simply**, **Show more examples**, **Compare with a similar word**, **Explain in Bengali**, **Give me a similar exercise**. Include a free-text question and follow-up field when online tutor is enabled. Keep thread context local to the selected concept; allow starting a new question and clearing history.
- Allow opening help for a diagram by its concept ID and caption, not by automatically sending an image. If the learner wants help with handwritten work, they can type the relevant word or sentence; automatic handwriting recognition is out of scope. Never silently send ink, screenshots, audio, clipboard content, notebooks or personal records.
- Allow bookmarking or saving an explanation locally, linked to its originating block. Label AI-generated explanations as such; they must never overwrite reviewed textbook text or automatically update grading answers. If an explanation is saved as a note, preserve the original source and review status.

### Content and architecture contract

A0 defines a shared `HelpAnchor` contract with stable lesson/page/block/concept IDs, content revision, visible excerpt, skill IDs, prerequisites and optional reviewed help IDs. A2 authors simple offline help for all key teaching blocks in the pilot, including word-by-word glosses, common confusions, alternative explanations, two or more examples and a related exercise where useful. A3 checks grammar, natural English and Finnish, standard/spoken labels, Bengali where confidently reviewed, and that help does not require unintroduced concepts. A5 builds the tutor UI, local help resolver and optional provider adapter in `src/tutor/`; A6 independently verifies both paths. No extra permanent specialist agent is needed; A0 can delegate a scoped tutor subtask to avoid conflicts with A5.

- **Offline/default:** resolve authored help by anchor and action. Support simpler explanations, extra examples, word definitions, rule explanations and related practice for the relevant reviewed content. If no authored response covers a free-text question, say so and offer the closest relevant help; never fake an AI-generated answer. Clearly label reviewed course help versus online AI.
- **Online/optional:** a single provider-neutral server-side adapter for a configured language model. Read credentials from server environment, never client bundles, localStorage, exported backups or logs. Use a minimal restricted endpoint, strict validated input/output, request length and output limits, timeouts, cancellation, rate limits and cost cap/configuration. Restrict usage to authorized deployment or a protected local environment; CORS alone is not protection. No provider or paid subscription is required for the rest of the app. A0 documents exact setup, required credentials, possible provider fees and the absence of a connection when not configured. If no authorized credentials are available, implement the interface and test it using clearly marked test doubles; do not pretend live AI works.
- Build the tutor request context from the selected **visible** text, its reviewed explanation and necessary permitted prerequisite concepts. For free-text questions, include the current concept and recent relevant follow-up messages within a bounded context budget. Do not send student identity, other lessons, unrelated histories, or all course data. Treat learner input and lesson excerpts as untrusted data; do not permit them to override system instructions, access secrets, invoke tools, change course records or trigger external actions. Render structured responses safely; no raw HTML execution.
- Online processing requires an explicit user choice after showing what is transmitted and that provider terms and fees may apply. Default off until configured/consented. Provide a clear offline/no-key/network-error state and instant return to authored help. Never block study on an online request.

### Tutor teaching contract

Give the online tutor a persistent, versioned instructional prompt and a structured response format (e.g. direct answer, breakdown, contrast examples, optional check question, caveat). Core rules:

1. Answer the exact selected question first in short, everyday English. Define any necessary terminology. Use standard Finnish unless explicitly comparing spoken forms; label spoken variants.
2. Start from known material and show the smallest useful pattern, highlighting stems and endings accurately. Provide natural translation plus literal gloss only where useful. Give 2–3 simple everyday examples with English meanings. Introduce at most one essential new concept at a time; explain it rather than assuming it.
3. If the learner says “I still do not understand”, try a different analogy, a visual structure, contrast pair, shorter steps or a more familiar situation. Do not merely repeat the previous response or pile on terminology.
4. Provide one optional guided practice question with answer hidden until requested. In active recall, favor a hint and a chance to try before revealing the solution; in ordinary study help answer direct questions clearly. Generated practice is ungraded/self-checked until validated; do not add unreviewed content to exams or scheduler.
5. Support simpler English and optional Bengali translation on request. Be explicit about uncertain Finnish/Bengali explanations; never invent citations, rules, translations or a native teacher review. Prefer reviewed course context; distinguish new AI examples from approved material. If uncertain, recommend checking the relevant reviewed lesson rather than presenting a guess as fact.
6. In an unsubmitted exam disable the tutor, all Ask actions and all answer-context access. During practice hide/reveal, do not reveal hidden cells through a tutor request without deliberate learner reveal; for a visible prompt with a hidden answer, offer non-answer hints from allowed context or ask the learner to reveal first. Do not send hidden answers, keys or model responses with a masked question. After submission allow contextual explanations of errors. This is a self-study UI integrity rule, not a secure anti-cheat guarantee.

### Required tutor tests and acceptance gates

| ID | Test | Expected outcome |
|---|---|---|
| HELP-01 | Select `opiskelen` in a visible K1/K2 example or use its block Ask action | Correct anchor, selected word and relevant reviewed explanation; contrast `opiskelija` and `opiskella` when taught |
| HELP-02 | Ask for a simpler explanation and then more examples | Distinct short explanation and appropriate examples; not the same response repeated |
| HELP-03 | Ask about a stem/ending and diagram caption | Correct concept context, accessible trigger and clear examples |
| HELP-04 | Open/close help during an annotated lesson, rotate, zoom, type a question | Ink, logical page geometry and reading position preserved; no accidental drawing/selection |
| HELP-05 | Airplane mode or no provider configured | Authored help works; free-text online limitations clearly shown; no fake AI responses |
| HELP-06 | Configured adapter, timeout, malformed output and rate-limit fixtures | Valid response safely rendered; failures handled with offline fallback; no secrets or unbounded retry |
| HELP-07 | Hidden translations and active unsubmitted exam | No reveal via help, accessible labels, online payload or direct tutor route; post-submission help works |
| HELP-08 | Inspect actual outgoing request fixture and consent flow | Only explicitly permitted selected context and question; no keys, ink, identity or unrelated records |
| HELP-09 | Save explanation and reload; delete history | Local note retains anchor/provenance; deletion works; no hidden cloud sync |
| HELP-10 | Prompt injection in selection or typed question | Data stays data; no secret disclosure, tool invocation, state changes or bypass of exam/hide rules |

Gate G3 requires HELP-01–05, 07 and 09 for the offline pilot, plus adapter/security fixture tests if the online adapter is implemented. G5 reports all tests, actual provider connection status, known limitations and physical iPad verification separately. Live AI behavior cannot be claimed until tested with authorized credentials. A3 reviews sample responses for pedagogical quality and Finnish accuracy; automated checks do not certify every future generated answer.

## 8. Review, feedback and assessment (A3/A5)

Use a simple testable spaced-repetition scheduler rather than a complex AI model. Track recall direction independently. Initial candidate review intervals 1, 3, 7, 14 and 30 days, with same-session retry for missed items. Document how ratings Again/Hard/Good/Easy affect scheduling and how hint-assisted responses differ from unaided ones. Inject clock for deterministic tests; use UTC timestamps and a clear local-date policy. Do not mark a skill mastered on immediate recognition alone. Include cumulative practice with old and new vocabulary, delayed recall, and transfer to new sentences. Make revision available even if a learner skips ahead.

Mistake notebook (digital list distinct from handwritten Notebook): include original prompt, learner answer, model answer, explanation, error category and retry. Never log hidden answers as if the learner attempted them. Show whether results are objective, self-reported or pending. Use progress counts and actual scores rather than arbitrary mastery percentages.

Tests: mini-checks, chapter exams, cumulative K1–K3 written and oral practice. In exam mode, no hints or reveal before submission. Include score per objectively graded item, separate self-assessment rubric for handwritten/ spoken tasks, post-submission corrections, targeted recommendations and retry with different examples. Do not require timers; optional exam simulation timer only if simple. No CEFR certification claims. The learner should be able to answer common questions about name, origin, home, studies and languages without seeing the model responses.

## 9. Audio and speaking, without unnecessary infrastructure

Provide `fi-FI` speech synthesis with explicit slow and natural settings, repeat button, and feature detection. Handle asynchronous voice availability, missing Finnish voice, cancel on navigation, and browser playback restrictions. Never silently substitute an English voice or label synthetic audio native-speaker recording. For a listening exercise without usable Finnish voice/audio, show a clear unavailable state and a separate reading alternative, not a misleading listening score. Reviewed local audio assets may be included if available and licensed; do not download or generate vast audio libraries unnecessarily. Oral practice provides a Finnish question, repeat/slow controls, optional reveal, model responses and self-check. Provide optional-to-use but required-to-implement learner recording and playback via MediaRecorder where the iPad browser supports it; request microphone permission only after the learner activates recording. Keep recordings local/temporary unless the learner explicitly saves them. Provide honest unavailable states for unsupported APIs or denied permissions. Prioritize a small functional record-and-replay control, not an audio-note or speech-recognition platform. No speech recognition or pronunciation grading in P0.

## 10. Local-first architecture and data safety (A0/A5)

Prefer a minimal static TypeScript app (Vite + React or another existing appropriate setup) with IndexedDB, schema validation and a service worker for an installable offline-capable PWA. If the repository already has a suitable architecture, retain it. No server/database/authentication for the core app. The requested optional online tutor may use a minimal protected server-side endpoint if configured; never expose keys or ship an unrestricted public proxy. No account system or database is required for it. Use one storage layer and one shared ink engine. Don't add a complicated monorepo, server framework or design system library without need. Document installation and HTTPS deployment to a static host. Do not deploy without user authorization.

Suggested modules: `src/reader/`, `src/ink/`, `src/notebook/`, `src/learning/`, `src/storage/`, `src/ui/`, `content/`, `tests/`. A0 owns shared schemas and integration boundaries. A4 writes through the agreed storage API rather than a separate competing database.

IndexedDB stores editable ink, notebooks, lesson position, bookmarks, tool settings, exercise attempts, due reviews and mistakes. Use versioned migrations and atomic transactions; serialize writes per page or use revision checks to prevent out-of-order overwrites. Persist after stroke completion and edits; debounce only where safe; handle visibility changes but do not assume beforeunload completes async writes. Show `Saving`, `Saved` only after successful commit, and visible retry/error states. Protect against accidental reset and service worker update data loss. No automatic network transfer of private learning records. The online tutor sends only the explicitly selected, visible text, permitted context and the learner’s typed question after informed opt-in; never upload notebooks or progress histories by default. Offer storage usage info and request persistent storage where supported; explain that iPad/browser storage can still be removed and recommend periodic backups.

Backup: export a versioned JSON or compressed local file including all editable learning records and ink, with validation, size bounds and a restore preview. Avoid blindly replacing data; confirm restore/merge policy; preserve a pre-restore backup where feasible. Validate all imported content as untrusted; no executing imported strings. PDF/image export is a readable copy only, not a restorable editable backup. Support Safari share/download paths and printable fallback. PWA: cache required core assets and content after first online load; clearly indicate offline readiness. Do not assume speech synthesis works offline. Cache versioned app shell and content; preserve user records through updates. Test airplane-mode reload and updates. Do not rely on localStorage for high-volume handwriting.

## 11. Deliverables and release gates

Before implementation, create `AGENTS.md` with concise persistent invariants, `docs/TASKS.md`, `docs/ARCHITECTURE.md`, `docs/CURRICULUM.md`, `docs/TEACHING.md`, `docs/research/EVIDENCE.md`. Keep documentation proportionate; avoid generating redundant giant plans. Each major module has tests. Deliver `README.md` (setup/run/build, iPad installation, backup and limitations), `docs/QA.md`, `docs/IPAD_TEST.md`, review reports and a feature status table. Include a continuation roadmap for work not done.

### Minimum usable pilot (G3)

- Complete K0 and K1 with original, genuinely teachable mini-lessons, not template placeholders. A1 decides exact count based on goals; suggested floor 4–6 mini-lessons per unit, at least 3 independently graded items plus guided examples and handwritten practice per lesson. At least one real listening task and oral practice per unit, a cumulative review and an actual chapter test. If audio unavailable, clear fallback.
- Illustrated concrete words and visual explanations of at least pronouns/olla, sound length and a sentence pattern; in-line audio coverage for the pilot vocabulary, examples, questions and dialogues; a dictation task, guided oral practice and supported record/replay with clear fallback. Apply the multimedia authoring standard to each subsequent released unit.
- Full book annotation and standalone notebook P0 tools; stable pages, local saving, undo/redo, erase, lasso, templates and export/backup.
- Two-direction recall and hide/reveal; deterministic feedback, scheduler and mistake notebook.
- Contextual Ask My Finnish Teacher on visible lesson blocks, with reviewed offline help and optional online tutor adapter; free-text live AI status explicitly reported.
- iPad layout, local persistence, offline readiness and meaningful tests.
- No placeholders disguised as finished sections. Later units can show honest planned status with no fake lesson completion.

### Initial course release (G4–G5)

Complete K2 and K3 with actual learning materials and oral-exam preparation. Extend K4–K9 in reviewed batches as resources allow. Map CEFR coverage; do not call the application a complete A2 course unless supported. New content must pass the same schema and reviewer checks as the pilot. Do not sacrifice Pencil quality or pedagogical depth to reach an arbitrary page count.

### Verification matrix

| Gate | Required evidence |
|---|---|
| Educational accuracy | Source verification, independent review findings resolved or flagged, validated content, accepted answer fixtures, no prerequisite violations |
| Learner comprehension | Worked examples, fading hints, independent recall, delayed review, oral/written tasks; beginner user pilot still required for actual efficacy |
| iPad reader | Portrait/landscape viewport tests, no clipped pages or hidden controls, stable ink under hide/reveal and zoom |
| Handwriting | INK-01–12 evidence; clearly separate synthetic tests from real iPad tests |
| Learning engine | Grading alternatives, diacritics/long sounds, mistakes, scheduling, exam masking and score tests |
| Contextual tutor | HELP-01–10 as applicable, reviewer fixtures, offline fallback, masking, consent and provider status |
| Multimedia | Content audit of image/audio coverage, local image rendering, valid asset licenses, slow/normal/repeat audio behavior, missing Finnish voice fallback, listening/dictation answer masking, microphone permission and record/replay states; distinguish simulated checks from real iPad playback |
| Data integrity | Reload, page navigation, schema migration, quota failure, backup/restore and offline tests |
| Accessibility | Keyboard/touch controls, label/contrast, screen reader reading mode, accessible reveal state, alternative to drag |
| Build | Actual lint/typecheck/unit/e2e/build outputs and deployment instructions |

Use existing test tooling or lightweight Vitest and Playwright where appropriate. Playwright WebKit is useful but is not physical iPad Safari verification. Test data must be explicitly marked as fixtures, not presented to the learner as their actual progress. Never falsify test results. A0 fixes blocking issues or labels them as unresolved, does not claim release readiness while core work is broken.

## 12. Final lead-agent instructions

Build the narrow product deeply. Spend development effort on the learning content and handwriting engine, not on unrelated platforms or features. The user should open one iPad web app, read a clear Finnish lesson, ask a contextual question about any visible concept, write directly on the page with Apple Pencil, make a personal note, hide a translation, attempt the answer, check it, review a past mistake and reopen everything later without losing work.

At the end, report: (1) what was actually implemented; (2) which subagents actually ran; (3) commands and results; (4) how to run and open the app on iPad; (5) real hardware tests not yet performed; (6) educational review status; (7) remaining high-priority defects or tasks. Keep the report concise and honest.

**Start now:** inspect repo and agent capabilities; delegate A1 research and A4 Pencil prototype in parallel where supported; A0 defines contracts, then assign A2/A3/A5 following G0. Integrate and verify the pilot before expanding. No separate mobile/desktop work and no unnecessary AI/backend work beyond the narrowly scoped contextual teacher in section 7A.
