# Real iPad + Apple Pencil test checklist

**Status: every check below is _pending user verification_.** None of it has been run on a physical iPad. The Playwright WebKit results in `docs/QA.md` are synthetic and do **not** count as hardware verification.

Fill in one copy of the header per test session. If you test both Safari and the installed Home Screen app, record them as two sessions. Their storage is separate on iPadOS.

| Field | Value |
|---|---|
| Date / tester | |
| iPad model (Settings → General → About → Model Name) | |
| iPadOS version | |
| Running in | ☐ Safari tab ☐ Installed Home Screen app (PWA) |
| Apple Pencil model | ☐ 1st gen ☐ 2nd gen ☐ USB-C ☐ Pro ☐ none (finger only) |
| App URL + build/commit | |
| Orientation(s) tested | ☐ portrait ☐ landscape ☐ Split View ☐ Slide Over |

Result codes: **PASS** · **FAIL** (write what you saw in Notes) · **N/A**. Leave "pending user verification" until you have actually done the step.

---

## 0. How to open the app on the iPad

| Option | Use for | Limits |
|---|---|---|
| **A. HTTPS deployment** (required for the full test) | Everything: install, offline, service worker, persistence | Needs a host. Build with `npm run build` and upload `dist/` to any static HTTPS host (for example Vercel, Netlify, Cloudflare Pages or GitHub Pages). The optional tutor needs `api/tutor.ts` deployed as a server function with env keys (see its header). Without it, the app runs offline-only, which is the expected default. |
| **B. Local network, quick look** | Reading, layout, Pencil drawing, exercises, tutor offline help | On the PC run `npm run dev` (it uses `vite --host`) and note the printed `Network:` address, for example `http://192.168.1.20:5173`. Open it in Safari on the iPad (same Wi-Fi; allow Node through the Windows firewall). Plain `http://` on a LAN address is **not a secure context**, so the service worker, Home Screen offline install and some storage APIs **will not work**. Do **not** test sections 7–8 this way. `npx vite preview --host` (port 4173) has the same limits. |

Installing (option A): Safari → Share → **Add to Home Screen** → open from the icon. In Safari, first wait until the top bar shows **"Offline ready"**.

Before any session: make a backup (Settings → Download backup) if this iPad already holds real learner work.

---

## 1. Apple Pencil — SPEC §6.6 (INK-01…12)

Built-in helper: **Notebook → "Open the Pencil calibration page"** (`#/notebook?calibration=1`) has line, dot, pressure and zoom exercises. Lesson-page tests use **Book → K1 → "Minä olen, sinä olet"** (`#/book/k1-l3`) unless stated. Tap **Write** in the toolbar to draw, **Read** to interact.

| ID | Exact steps | Pass criteria | Result | Notes |
|---|---|---|---|---|
| INK-01 | Write mode, Pen. On a ruled notebook page and on lesson page 1, write `Minä opiskelen suomea.` at normal speed, dotting both ä and the full stop with quick taps. Repeat 3×. | Every stroke appears, including the **first stroke after switching to Write**. Dots on ä and the full stop appear as dots. No straight "connector" lines between strokes, no gaps at stroke starts. | pending user verification | |
| INK-02 | Write a short word in each of the 4 corners of a lesson page. Scroll down and back. Rotate the iPad. Zoom to 200% (toolbar Zoom in, or pinch with two fingers). Write a new word at 200%. Zoom back to fit. | Old ink stays exactly on the same letters/lines after scroll, rotation and zoom. New ink starts **under the Pencil tip** (no offset) at every zoom. | pending user verification | |
| INK-03 | Touch = "Pencil only". Rest your palm and a finger on the page while writing a sentence. Lift the Pencil, then drag one finger up/down. | No ink from palm or finger. Finger drag scrolls the page after the Pencil lifts. Writing is not interrupted by the palm. | pending user verification | |
| INK-04 | (a) Pinch-zoom with two fingers, then immediately write. (b) Start a stroke and slide the Pencil off the screen edge, or let an iPadOS alert/notification interrupt it. (c) Write, then tap the browser Back gesture/button and return. | No stuck zoom/draw mode, no stray line to the screen edge, no completed stroke lost. | pending user verification | |
| INK-05 | Write two words. Highlighter over one. Eraser over part of the other. Undo ×3, Redo ×3. Lasso select a word → move it → copy/duplicate it. Undo the move. | Each tool does what it says. Undo/redo step through exactly those actions in order. Lasso move/copy keeps the stroke shape. Undo returns it. | pending user verification | |
| INK-06 | On lesson page 1, write next to the dialogue and circle a word in the vocab table. Toolbar: Hide English → Hide Finnish → Reveal all → Reset → Show both. | The page does not jump or reflow. Ink stays on the same words. Hidden text shows only grey covers, and long-pressing a cover does not reveal or select the hidden text. | pending user verification | |
| INK-07 | Write on a lesson page and a notebook page. Wait for **"Saved"** in the toolbar. Pull to refresh/reload. Then switch to another app for 2 min, return. Then force-quit Safari / the PWA and reopen. | All ink is back on the same pages in the same place every time. "Saved" never shows before saving finished. | pending user verification | |
| INK-08 | Write on lesson page 1, then within 2 s jump to page 2, 3, 4, 5, 6 via the page navigation, writing one stroke on each. In a notebook: duplicate a page, move pages up/down, write on the copy. Reload. | Every stroke is on the page where it was written. Duplicate has an independent copy (editing the copy does not change the original). | pending user verification | |
| INK-09 | Hard to cause on purpose. If Settings → Storage shows the iPad almost full, write and observe. Otherwise mark N/A (synthetic quota test passed, see QA.md). | If saving fails: a visible error with **Retry**, never "Saved". The ink stays on screen. A backup is suggested. | pending user verification | |
| INK-10 | Notebook page with writing → **Export page (PNG)** and **Export PDF**; open the files. Lesson → **Print / export pages**. Settings → **Download backup**. Then Settings → Delete everything (type DELETE) → Restore that backup file. | Exports show page content + handwriting. After restore, all strokes are back **and still editable** (erase one to check). | pending user verification | |
| INK-11 | With Pencil: Pen and Pencil tools, light vs firm pressure, tilt for the pencil tool. Then Settings/toolbar Touch → allow finger drawing and draw with a finger. | Pencil: thickness follows pressure and the strokes stay readable. Finger (no pressure): uniform readable strokes. No tool claims pressure it does not get. | pending user verification | |
| INK-12 | After the install in §0 (opened at least once online, "Offline ready" shown): turn on **Airplane mode**. Force-quit and reopen the app. Open K0 and K1 lessons, write on a page, open the notebook and write, wait for Saved, reopen. | App, lessons and pictures load. Writing works and is saved locally. Nothing asks for network except the optional online teacher. | pending user verification | |

## 2. Ask my teacher — SPEC §7A

| ID | Exact steps | Pass criteria | Result | Notes |
|---|---|---|---|---|
| HELP-01 | `#/book/k0-l5` (or k1-l3). Tap the **Ask my teacher** button on the dialogue block. Also select the single word `opiskelen` with a long-press and choose Ask in the small menu (if the menu appears). | The sheet shows the selected text and lesson title. "What does this mean?" gives the reviewed course help. "Compare with a similar word" contrasts *opiskelija / opiskella*. | pending user verification | |
| HELP-02 | In the same sheet: **Explain more simply** twice, then **Show more examples**. | The two simpler texts are different and short. The examples are appropriate, with English meanings. | pending user verification | |
| HELP-03 | Ask on a rule block about a stem/ending (k0-l5 page 2) and on an illustration (image block caption). | Help is about stem + ending / the pictured concept. The Ask button is reachable with VoiceOver. | pending user verification | |
| HELP-04 | On an annotated page (has ink), open Ask in **portrait** (bottom sheet) and **landscape** (side sheet). Rotate while open. Zoom. Tap in the question box so the keyboard opens and type a question. Close. | Ink and page do not move. You return to the same reading position. The keyboard does not cover the input. No accidental stroke or text selection. | pending user verification | |
| HELP-05 | Airplane mode (or no online teacher configured): use the quick buttons, then type a free question. | Course help works. The typed question gets an honest message ("Online teacher is off…" / closest course help). Nothing pretends to be live AI. | pending user verification | |
| HELP-07 | (a) Hide English, then Ask on a dialogue: the quote must not contain the hidden English. (b) Start **Tests → K1 → Start the test**, go to the Book and try Ask. | (a) No hidden text in the quote. (b) Ask is disabled with an explanation. After submitting the test, Ask works again. | pending user verification | |
| HELP-09 | Save an explanation ("Save explanation"), reload the app, try to find it again, then try to delete it and "Clear history". | It is still saved with its lesson/block, and deleting it works. **Known defect QA-002: there is currently no screen that lists saved explanations; expect FAIL on "find again / delete".** | pending user verification | |

## 3. Audio (Finnish speech)

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Settings → **Finnish audio**: note what it says. On iPad: Settings → Accessibility → Spoken Content → Voices → Finnish (download "Satu" or another fi-FI voice if missing). | The app states honestly whether a Finnish voice exists. | pending user verification | |
| With a Finnish voice: on `#/book/k1-l3` tap **Listen** and **Listen slowly** on a word, an example and a dialogue line; use **Repeat the whole dialogue**. | Finnish pronunciation (not English), slow is clearly slower, repeat replays, starting another clip stops the previous one, leaving the page stops audio. | pending user verification | |
| Remove/disable the Finnish voice (or test on a device without it) and reopen the app. | Audio buttons disabled with "No Finnish voice on this device". **Never** an English voice reading Finnish. The dictation exercise offers the reading alternative. | pending user verification | |
| Mute switch / silent mode / Bluetooth headphones. | Behaviour noted (speech synthesis may follow the ringer switch). | pending user verification | |

## 4. Microphone: record and replay

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Open an oral exercise (k1-l3 page 6, "Listen. Then say where you are now"). Tap Record. | The microphone permission prompt appears **only after tapping**. | pending user verification | |
| Allow → speak 3 s → stop → replay. | Your recording plays back. No pronunciation score is claimed. | pending user verification | |
| Deny permission (or Settings → Safari → Microphone → Deny) and try again. | Clear message on how to allow it. The exercise is still usable ("answer out loud"). | pending user verification | |

## 5. Home Screen install (PWA)

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Option A URL in Safari → Share → Add to Home Screen. | Icon and name "Helppo Suomi". Opens full-screen without the Safari UI. | pending user verification | |
| Status bar, safe areas, rotate in the installed app. | No content under the status bar/home indicator. Toolbar reachable. | pending user verification | |
| Deploy a new build, open the installed app. | "Update available" banner. Ink/notes intact after **Update now**. | pending user verification | |

## 6. Orientation, Split View, Slide Over

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Portrait: chapters drawer (☰) opens/closes. Landscape: sidebar visible. | No clipped pages or hidden toolbar buttons. Toolbar buttons are easy to hit (≥ 44 pt). | pending user verification | |
| Split View 50/50 and 1/3 with another app; Slide Over. Write on a page in each. | Layout adapts. Ink is aligned and new strokes start under the tip. | pending user verification | |

## 7. Offline (airplane mode) — requires option A

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Online: open Today, Book, one K0 and one K1 lesson, Notebook, Tests. Wait for "Offline ready". | Badge shown. | pending user verification | |
| Airplane mode → force-quit → reopen (Safari tab **and** installed app). | Shell, all K0/K1 lessons, images, exercises, tests and the authored tutor help work. Writing saves. | pending user verification | |
| Settings → Online teacher while offline (if configured). | Clear offline state. Course help is still offered. | pending user verification | |

## 8. Backup and restore

| Step | Pass criteria | Result | Notes |
|---|---|---|---|
| Create some data: ink on 2 lesson pages, a notebook with 2 pages, 1 wrong exercise, 1 saved explanation, a bookmark. Settings → **Download backup**. Check that the file is saved in Files. | One `.json` file. Opening it as text shows no access code. | pending user verification | |
| Settings → Delete everything (type DELETE). Then Restore → choose the file → confirm the preview. | All data is back. Ink is editable. A pre-restore backup was downloaded automatically. | pending user verification | |
| "Ask browser to keep my data": tap and note the result. | Honest result (granted/denied). | pending user verification | |

## 9. Open defects to look for on device
See `docs/QA.md` §4 (QA-001 … QA-006). If you see one of them on the iPad, record it in Notes with the QA ID. Write any new problem as a new row with steps, expected, actual and a screenshot/screen recording.
