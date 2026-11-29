# AGENTS.md — Helppo Suomi (canonical project instructions)

Helppo Suomi is a Finnish textbook + Apple Pencil notebook in ONE iPad Safari / Home Screen web app for one adult absolute beginner (teaching language: simple English, optional reviewed Bengali). Full product spec: `docs/SPEC.md` (the master build specification). This file lists the invariants every contributor must keep.

## Priorities (in order)
1. Accurate, comprehensible, progressively taught Finnish.
2. Natural, dependable Apple Pencil writing on lesson pages and in the notebook.
3. Contextual help ("Ask my teacher"), independent recall, handwriting practice, corrective feedback.
4. Persistence and recoverability of learner work.
5. Calm, iPad-native-feeling UI. 6. Course expansion only after the pilot is reviewed.

## Invariants
- **Target:** iPad Safari 18.2+ / installed PWA only. No phone, Android or desktop product work.
- **Excluded:** accounts, cloud sync, payments, social, gamification, OCR/handwriting recognition, pronunciation scoring, native apps.
- **Local-first:** all learner data in IndexedDB via `src/storage/db.ts` only. Never send ink, recordings, notes or progress over the network. No `localStorage` for handwriting.
- **Ink coordinates** are logical page units (`PAGE_WIDTH = 768`). Never persist screen pixels. Zoom/resize change presentation only.
- **Textbook pages never reflow** when hide/reveal changes: masked content keeps its slot.
- **Saved means saved:** show "Saved" only after a committed IndexedDB transaction; surface errors with retry.
- **Exam mode:** no hints, reveal, translations, tutor or correctness before submission.
- **Hidden content** must not leak via aria labels, selection, tutor payloads or previews.
- **Audio:** `fi-FI` speech synthesis only; never substitute an English voice; honest unavailable states.
- **Tutor:** authored offline help always works. Optional online tutor goes through the server endpoint `api/tutor.ts`; keys only in server env; explicit consent; only visible selected text + question are sent.
- **Content:** original only (never copy Suomen mestari text/exercises/art). Every Finnish form reviewed. No placeholders presented as lessons. `reviewStatus` honest (`ai-reviewed` ≠ human).
- **Honesty:** never claim untested features work; separate synthetic tests from real-iPad tests.

## Shared contracts (lead-owned; change only with lead approval)
`src/contracts/*.ts`, `src/storage/db.ts`, `package.json`/lockfile, `vite.config.ts`, `tsconfig.json`.

## Commands
`npm run dev` · `npm test` · `npm run test:e2e` · `npm run typecheck` · `npm run lint` · `npm run validate:content` · `npm run build`

## Write scopes
See `docs/TASKS.md`. Do not edit another role's paths.
