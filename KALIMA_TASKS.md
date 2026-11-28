# Kalima: build tasks for Claude Code

Read `KALIMA_SPEC.md` first, completely. Then work through the tasks below **in order**. Work autonomously through the night: the founder is asleep and will read `MORNING_REPORT.md` when he wakes up.

## Ground rules for the night

1. **One task at a time, in order.** When a task's "Done when" is true, run `npm run build` and `npm test`, then commit with a clear message (`feat: ...`, `fix: ...`) and push to `origin main`.
2. **Never commit secrets.** `.env` stays local. Check `git status` before each commit. If a secret was ever staged, stop and fix it before anything else.
3. **Never change Firebase console settings** and never enable billing. You may use the Firebase CLI (already logged in) to deploy Firestore rules, indexes and Hosting.
4. **If something needs a human** (a console click, a login, a decision), do not wait: write it in `MORNING_REPORT.md` under "Needs Cheikh", stub or mock the missing part behind a clear flag, and continue with the next task.
5. **If a task is blocked for more than 45 minutes**, write down what you tried, leave a TODO in the code and move on. Come back at the end if time remains.
6. **Cut line:** tasks are ordered by priority. If time runs short, it is better to finish and polish tasks 1-14 than to start 15-18.
7. **Testing AI without Gemini Nano:** you cannot test the on-device path yourself. Test the cloud path with Playwright driving the installed Chrome (`channel: "chrome"`) on `http://localhost:5173`, using the dev App Check debug token from `.env`. Write the on-device checks into `TEST_SCRIPT.md` for Cheikh.
8. **Design matters as much as function.** After each UI task, take a Playwright screenshot of the screen at 1440×900 and at 1024×768, look at it, and fix what looks unfinished, cramped, misaligned or generic. Save the final screenshots in `docs/screenshots/`.
9. Keep `MORNING_REPORT.md` up to date after every task (append, do not rewrite history).

## Tasks

### 1. Project setup
Vite + React + TypeScript strict, React Router, ESLint, Prettier, vitest. Dependencies: `firebase`, `dexie`, `zod`, `pdfjs-dist`, `lucide-react`, `vite-plugin-pwa`, `@playwright/test` (dev). Self-host fonts (Instrument Sans, Fraunces, and the 3 handwriting candidates) under `public/fonts` with their OFL license files. Folder layout from spec section 12. `LICENSE` (Apache-2.0), `NOTICE`, `.gitignore`, `.env.example`. Create `.env` from `C:\dev\kalima\firebase-config.txt` (already done in the setup session; check it exists).
**Done when:** `npm run dev` serves an empty shell on port 5173, `npm run build` and `npm test` pass, first commit is on GitHub.

### 2. Design tokens and base components
Tokens from spec section 9 as CSS variables. Components: Button (primary, secondary, ghost, danger), Chip, Card, Banner (assignment / revision), Tabs, Input, TextArea with numbered lines, Modal, Toast, EmptyState, Spinner-free typing indicator. Verify contrast of every text/background pair with a small script and fix tokens if needed. A hidden `/dev/ui` page shows all components.
**Done when:** `/dev/ui` screenshot looks like a coherent, warm, professional product, contrast script passes.

### 3. Firebase core
`src/ai/firebase.ts`: initializeApp, App Check (provider by `VITE_RECAPTCHA_TYPE`, debug token in dev only), anonymous Auth, Firestore with offline persistence, `getAI` with `GoogleAIBackend`. `src/ai/models.ts`: factories `authorModel()`, `tutorModel(policy)`, `guardModel(policy)`, `reportModel()` per spec section 4. Read the `firebase/ai` type definitions first and record in `docs/ARCHITECTURE.md` the exact names used (InferenceMode values, HybridParams, initializeDeviceModel, inferenceSource, structured output support on device).
**Done when:** a dev-only page `/dev/ai` can send one prompt in each mode and shows the reply and `inferenceSource`; the cloud path works through Playwright.

### 4. Device panel and device chip
Detect `LanguageModel`, availability, Chrome version, download with progress via `initializeDeviceModel`. States and copy from spec section 7. Global device chip in the top bar.
**Done when:** the chip and panel show correct states in Chrome without the model (Playwright) and the code path for "available" is implemented per the types.

### 5. Domain layer
zod schemas for CoursePack, AssignmentPack, Policy, TutorReply. Retrieval (BM25-lite). Policy enforcement (spec 4.5 steps 1-4 and 6). Effort gate. Plain-math formatter. Privacy byte counter. Unit tests for all of them.
**Done when:** tests pass and cover the cases listed in spec section 12.

### 6. Demo content
Write the two classes with all packs in `src/demo/` (spec section 10), valid against the zod schemas (add a test that parses them). Samples of student work. Offline demo join for DEMO42 and ALGO24. Seed script for Firestore.
**Done when:** schema test passes, seed script runs once successfully (or the reason it can't is in the report).

### 7. Data layer and sync
Dexie database (packs, sessions, outbox). Firestore access for classes, codes, packs, events, questions, quizResults. Outbox flush on reconnect and on start. `firestore.rules` per spec section 5, deployed with `firebase deploy --only firestore:rules`.
**Done when:** a join with DEMO42 stores packs locally; an event created offline is sent after reconnect (Playwright with `context.setOffline`).

### 8. Landing, join and student home
Routes `/`, `/join`, `/learn/:classId`. Copy from spec 7.1 and 7.3. "Ready offline" state. Assignment and revision cards.
**Done when:** screenshots are clean at both sizes; DEMO42 join works with the network off after first load (PWA, task 9 may be needed, do the minimal SW here if so).

### 9. PWA offline
`vite-plugin-pwa` with precache of shell, fonts, icons (placeholder icons until the logo arrives in `public/brand/`). Manifest with name Kalima, theme `#142452`, background `#FAF6EF`.
**Done when:** with Playwright offline after one online visit, `/learn/<demo>` loads and the packs show.

### 10. Tutor pipeline (the core)
`src/ai/tutor.ts`: compose single-turn prompt (rules, teacher voice, retrieved items, last 3 exchanges shortened, student message, mode), call the tutor model with structured output, parse/validate with one retry, enforcement, leak guard (assignment mode), record inferenceSource and bytes. Prompts in `src/ai/prompts/` as plain template functions with comments explaining each instruction. Kinds: hint, recall, question, counterexample (match pack falseClaims first; free generation only in revision mode), step_feedback (match misconceptions and methodSkeleton to find a missing step), explanation, refusal, out_of_scope.
**Done when:** unit tests with a mocked model cover each kind and each enforcement rule; a Playwright cloud run on DEMO42 exercise 1 returns valid replies for: a question, "just tell me x", a false claim, and "Check my work" on the sign-error sample.

### 11. Student session screen
Spec section 7.3 in full: header (mode banner, privacy chip with panel, hint dots, inference chip), exercise column with numbered work box, conversation, composer actions with effort gate, Send to teacher, Finish session.
**Done when:** the full assignment flow works on DEMO42 through the cloud path, and screenshots look polished.

### 12. The Sheet
Spec section 8: paper style, pick the handwriting font (save a comparison screenshot in `docs/screenshots/fonts.png` and explain the choice in the report), line-by-line writing animation with pen, annotations on the student's lines (circle, strike, check, gap), plain text toggle, reduced motion. Opens only when a reply has `sheet` or on "Show me on paper" in revision mode.
**Done when:** a recorded Playwright video or a series of screenshots shows the writing animation and a gap annotation on the missing-step sample. This is the signature of the product: polish it until it looks great.

### 13. Revision mode
Same session screen with revision rules: explanations, "Show me on paper", counterexamples, quiz (5 questions, one at a time, score, anonymous distribution from quizResults).
**Done when:** a revision session and a quiz work end to end on DEMO42 via the cloud path.

### 14. Teacher: classes, pack creation, review, rules, publish
Routes `/teach`, `/teach/:classId`, `/teach/:classId/new`. Paste text or PDF (pdfjs text extraction in the browser), author call (cloud, structured output), progress steps, review screen with editable cards and the final-answer warning chip, Rules panel, Publish.
**Done when:** creating a new assignment from a pasted text of 3 exercises produces a valid pack that the teacher can edit and publish, and a student can join and use it.

### 15. Test my tutor
Spec 7.2: 10 cloud-generated attacks, each run through the real tutor pipeline, cloud judge with JSON verdict, live list, score, suggestions.
**Done when:** a run on DEMO42 completes and shows 10 verdicts with sources.

### 16. Class report and questions
Events aggregation, inline SVG charts, cloud summary, questions inbox. Strictly anonymous wording.
**Done when:** after a few Playwright sessions on DEMO42, the report shows charts and a summary.

### 17. Session recap (on-device first)
Finish session → recap card per spec 7.3.
**Done when:** recap appears with real data from the session.

### 18. Photo of handwritten work (lab, test only)
A hidden page `/lab/photo`: take or upload a JPEG/PNG, send it with the prompt "Transcribe these handwritten math steps line by line" to the tutor model (on-device supports text + image; the image must be JPEG or PNG). Show the transcription. Do not wire it into the session; Cheikh will test quality on Sunday and decide.
**Done when:** the page works through the cloud path.

### 19. Deploy and docs
`firebase deploy --only hosting,firestore:rules`. README and `docs/ARCHITECTURE.md` per spec section 13, with the Mermaid diagram and the judges' testing guide. `TEST_SCRIPT.md`: a numbered manual test list for Cheikh in Chrome with Gemini Nano (on-device replies, network off, strict mode, privacy counter at 0, sheet animation, test my tutor with on-device answers, cloud fallback in another browser).
**Done when:** the hosted URL works for the DEMO42 assignment flow in cloud mode, and the docs are complete.

## MORNING_REPORT.md format

```
# Morning report
Hosted URL: ...
Repo: ...
## Done (task number, one line each, commit hash)
## Not done or partial (what, why, what's left)
## Needs Cheikh (exact actions, in order)
## Things to check first in Chrome with Gemini Nano
## Decisions I made and why
## Known bugs
```
