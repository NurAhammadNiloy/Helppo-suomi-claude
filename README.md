# Helppo Suomi

A Finnish textbook and Apple Pencil notebook in one iPad web app. It is for one adult absolute beginner, taught in simple English with optional Bengali.

**Target:** iPad Safari 18.2+ and the installed Home Screen app. Phones, Android and desktop are not supported product targets.
**Live:** https://helppo-suomi-claude.vercel.app (Vercel; every push to `main` redeploys).  
**Status:** this is a working pilot. Units K0 and K1 are complete and AI-reviewed, and nothing has been tested on a physical iPad yet. See the [feature status](docs/STATUS.md) before relying on anything.

## Run it
```powershell
npm install
npm run dev        # http://localhost:5173 (also on your LAN, for a quick look on the iPad)
```
Other commands:
- `npm test` runs the unit tests (Vitest).
- `npm run test:e2e` runs the end-to-end tests in Playwright WebKit with iPad profiles. Install WebKit first with `npx playwright install webkit`.
- `npm run lint` and `npm run typecheck` check the code.
- `npm run validate:content` checks the lessons.
- `npm run build` produces a production build in `dist/`.

The page-fit check needs a dev server running on port 5199:
```powershell
node scripts/measure-pages.mjs . out.json
python scripts/fit-pages.py out.json
```

## Open it on the iPad
- **Quick look, without offline or install:** run `npm run dev` on a computer on the same Wi-Fi, then open `http://<computer-ip>:5173` in Safari.
- **Full experience** (offline, Home Screen app, durable storage) needs **HTTPS**:
  1. Deploy the static `dist/` folder to any static HTTPS host (for example Vercel, Netlify or GitHub Pages).
  2. Open the URL in Safari, then tap **Share → Add to Home Screen**.
  3. Open the app once while online. Settings should show "Offline ready".
- Finnish audio uses the iPad's own voice. To install it, go to **Settings → Accessibility → Spoken Content → Voices → Finnish**. If no Finnish voice is installed, the app disables the audio buttons; it never uses an English voice instead.
- Physical test checklist: [docs/IPAD_TEST.md](docs/IPAD_TEST.md). There is also a Pencil calibration page under **Notebook → Pencil calibration**.

## Your data
- Everything is stored only on the iPad, in IndexedDB. That includes handwriting, notes, progress, mistakes and saved explanations. There are no accounts and no cloud.
- **Back up regularly:** go to **Settings → Backup → Export**. You get a JSON file that restores everything, including editable ink. PDF and PNG exports are readable copies only.
- iPadOS can delete website data, for example if the app is unused for weeks or storage gets low. The app asks Safari to keep its data, but that is not guaranteed.

## Optional online teacher
- Ask My Finnish Teacher always works offline, using the course's own reviewed explanations.
- An optional AI teacher can be added through the server function `api/tutor.ts`, for example on Vercel. Set these environment variables **on the server only**:
  - `TUTOR_ACCESS_TOKEN`: a secret you also type into the app's Settings.
  - `TUTOR_PROVIDER`: `anthropic` or `openai-compatible`.
  - `TUTOR_API_KEY` and `TUTOR_MODEL`.
  - Optionally, `TUTOR_BASE_URL` and `TUTOR_MAX_REQUESTS_PER_DAY`.
- The AI provider may charge fees.
- Only the selected visible text, your typed question and a short history of questions about the same item are sent. It runs only after you explicitly consent.
- **Not live-tested:** no credentials were available during development, so only test doubles were used.

## Project docs
- [AGENTS.md](AGENTS.md): invariants for contributors.
- [docs/SPEC.md](docs/SPEC.md): the full product specification.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app is built.
- [docs/research/EVIDENCE.md](docs/research/EVIDENCE.md), [docs/TEACHING.md](docs/TEACHING.md) and [docs/CURRICULUM.md](docs/CURRICULUM.md): the educational basis.
- [docs/reviews/K0-K1-review.md](docs/reviews/K0-K1-review.md): the Finnish review.
- [docs/QA.md](docs/QA.md): the QA report.
- [docs/STATUS.md](docs/STATUS.md): feature status.
- [docs/TASKS.md](docs/TASKS.md): task ledger and continuation list.

Course content is original. Suomen mestari 1 was used only as a general topic reference; no text, exercises or images were copied from it.
