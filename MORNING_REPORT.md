# Morning report
Hosted URL: https://kalima-13fde.web.app
Repo: https://github.com/cissecheikhmbacke-lgtm/kalima

## Update 2026-11-29, evening: on-device path rework, deploy

**Deployed** to https://kalima-13fde.web.app at 21:06 (hosting only). **But see the first open point: in my automated Chrome, the hosted cloud path is refused by App Check.**

### Done
- Safety commits pushed: `c7346a3` (one cloud request per action, Try again, 3.5-flash) and `30ebf6f` (on-device deadlines from the other session, saved as it was).
- **On-device path** (for the measured problem: "How do I start?" took 24 to 78 s and ended on "Not in the course"):
  - a. Nano no longer writes ids. 2-3 extracts numbered [1] [2] [3], Nano returns `sourceIndex`, the app turns it into the pack id. Missing/invalid index → the first extract; `out_of_scope` only if Nano chose that kind.
  - b. One small schema per action on device: Ask / Get a hint `{kind, message, sourceIndex, confidence}`; Check my work + `annotations`, `missingStepAfterLine`; Show me on paper + `sheet`. Kind enum narrowed per action. The cloud keeps the full schema and prompt.
  - c. Device prompt ≤ 4,400 characters (about 1,100 tokens): 6 rules max, 3 extracts, last 2 exchanges, plus "Never write the next equation the student must reach. Never state a value of x. Give at most ONE small next move, as a question when possible."
  - d. No JSON retry on device: unreadable JSON → one cloud call in prefer (chip: "Device reply unreadable, used the cloud"), teacher's hint in strict.
  - e. Leak guard = plain-code rules first (`src/domain/leakRules.ts`): "x = 5", a new equation like "3x = 15" (the student's own lines and the statement are allowed), "divide (both sides) by" + a number → blocked. The Nano guard runs only when the rules are unsure (numbers next to an operation, numbers in words, a counterexample's example). The real Nano answer "Subtract 5 from both sides to get 3x = 15. Then divide both sides by 3!" is blocked by the rules, without a model call.
  - f. Warm-up: when a session opens and Nano is `available`, a tiny prompt loads it in the background (console: `[kalima] device model warmed up in N ms`).
  - g. Prefer: device timeout AND the cloud retry fails (offline) → the teacher's hint with a notice, not an error.
  - The device call uses `ONLY_ON_DEVICE` (the app decides placement before the call), so the SDK never sends the short device prompt to the cloud by itself.
- Test my tutor judge: falls back to flash-lite when gemini-3.5-flash is over its quota (it returned 429 during the e2e run; the free per-minute quota of 3.5-flash is much smaller). The run then scored 10/10.
- Tests: 96 unit tests (new: `prompts/device.test.ts`, `domain/leakRules.test.ts`, updated `timeout.test.ts`, `tutor.test.ts`). e2e one file at a time: session 3/3, teacher 2/2 (the "student joins a new class" failure did not come back: it happened during the low-memory episode), redteam 10/10, data, device 2/2, sheet-gap, tutor-cloud, dev-ai, photo, offline (production preview): all pass. The debug token is not in the bundle.
- Docs: ARCHITECTURE.md pipeline rewritten (placement, device prompt/schemas, leak rules, warm-up); README diagram and limits.

### Not measured
- The goal "Ask < 8 s and Check my work < 12 s on device, Nano warm" can only be measured in Chrome with Nano (automated Chrome has none). To check: DevTools console shows `[kalima] device model warmed up in N ms` at session open; each reply shows its time.

### Open points
1. **Hosted cloud path refused by App Check (important).** On https://kalima-13fde.web.app, `exchangeRecaptchaEnterpriseToken` returns 403 "App attestation failed" in my automated Chrome, headless, headed, and without the automation flags. Then every cloud call is 401 and the student sees "The cloud refused this request (App Check)". The same test passed yesterday. The App Check code didn't change today. So the hosted test that counts one cloud request per action could not run. Please check right away in a normal browser (private window): DEMO42 → Linear equations → ask "how do I start?". If it fails there too: Firebase console > App Check > kalima-web > reCAPTCHA Enterprise (site key, minimum score), and Google Cloud > reCAPTCHA Enterprise > the key's domains (`kalima-13fde.web.app`, `kalima-13fde.firebaseapp.com`). Note: after a 403 the SDK stops trying for 24 h in that browser (clear site data to retry).
2. **Sheet changes by the other session (firebase-63)**, made at the user's request: a paper picker (lined, 5 mm grid, plain) and a teacher writing pace (9 characters/s, Calm/Normal/Quick). firebase-63 says they are finished and tested (tsc, eslint, 96 unit tests, sheet-paper.spec 3/3 on dev and hosted) and that it deployed them itself at about 20:55; they are also in my 21:06 deploy. **Not committed**: the files are `src/ui/Sheet.tsx`, `sheet.css`, `app.css`, `tokens.css`, `src/features/Landing.tsx`, `src/ui/sheetPrefs.ts`, `sheetTiming.ts` (+ test), `tests/e2e/sheet-paper.spec.ts`, one line in `sheet-gap.spec.ts`, the Sheet paragraph of `docs/ARCHITECTURE.md`, and the sheet screenshots. Suggested commit message: "feat(sheet): paper format picker (lined, 5 mm grid, plain) and a teacher writing pace (9 cps ±20 %, pauses, speed setting, click to finish)".

## Update 2026-11-29 (models, one cloud request per action, busy retry)
- **Debug token**: the new token is in `.env` and works (cloud calls OK on the dev server).
- **Models, measured today through the real SDK + App Check:**
  - `gemini-3.8-flash`: still no answer (timeout after 30 s on a 1-line ping). Dropped.
  - `gemini-3.5-flash`: ping OK in 7.8 s. Judge of Test my tutor: OK (**10/10 held**, one 503 "deadline expired" retried automatically). Pack authoring: **over 150 s** with default thinking, **74 s** with `thinkingLevel: LOW` for 3 exercises.
  - `gemini-3.5-flash-lite`: ping 0.8 s, the same pack in 4.9 s.
  - So: pack authoring + judge = `gemini-3.5-flash` (low thinking). If a pack takes over 90 s or fails, it is retried once on lite. Cloud tutoring and the class report summary = `gemini-3.5-flash-lite`. The 12 s warm-up ping (`authorModelPick.ts`) is deleted. If you prefer fast authoring for the judges, set `VITE_CLOUD_MODEL_AUTHOR=gemini-3.5-flash-lite` in `.env` and rebuild (one line).
- **One cloud request per student action**: when the tutor reply comes from the cloud, there is no guard call and no "fix your JSON" retry (the API already enforces the JSON Schema). Plain-code enforcement still blocks stated final answers (unit-tested). On device, guard + retry still run (free). Unit test added; `tests/e2e/hosted.spec.ts` now counts `generateContent` requests on the hosted URL for Check my work, a question, and a hint, and expects exactly 1 each.
- **"The cloud is busy"**: now reads "The cloud is busy right now (many students are asking at once). Try again in a few seconds." with a **Try again** button that unlocks after a 5 s countdown and resends the same request without duplicating the student's message. e2e with a mocked 429: passes. Screenshot: `docs/screenshots/cloud-busy-1440x900.png`.
- Copy that said "a guard checks every reply" (landing, Test my tutor) now matches the behavior.
- Screenshots for the design review (refreshed today): `landing-1440x900.png`, `session-check-1440x900.png` (sheet open), `teacher-review-1440x900.png`, `test-my-tutor-1440x900.png`, `cloud-busy-1440x900.png`.
- **Not yet deployed or committed**: see "Open points" below.

### Open points (today)
- Another Claude session (firebase-63) is editing the same working tree right now (on-device timeouts: `makeRunner`, `generateLocalFirst`, `DEVICE_TOO_SLOW` in tutor.ts, call.ts, useSession.ts, Session.tsx). Its work is uncommitted and mixed with mine in the same files, so I did not commit, build or deploy. The cloud single-request rule is still intact in the merged tutor.ts.
- The full e2e run was stopped by the system (low memory). Done before that: Test my tutor 10/10, student assignment flow, revision flow, busy retry. The teacher test now gets through authoring with 3.5-flash + review + publish, then failed at "student joins the new class" (join didn't complete in 30 s). Not investigated yet: it could come from the in-progress changes of the other session or from Firestore.

## Night report (2026-11-28)
The hosted URL was deployed and smoke-tested with reCAPTCHA Enterprise: DEMO42 → Check my work → step feedback from the cloud.

All 19 tasks are done. 52 unit tests pass; end-to-end tests (Playwright + installed Chrome) cover the cloud path for every flow. Only the on-device path is still to be checked by you (TEST_SCRIPT.md).

## Done (task number, one line each, commit hash)
- 1 Project setup (Vite 8, React 18, TS strict, ESLint, Prettier, vitest, PWA plugin, self-hosted fonts + OFL, Apache-2.0) · 2a5bb3f
- 2 Design tokens, base components, contrast script (all pairs pass AA; `ink-faint` darkened to #5F6789), /dev/ui · 66d525f
- 3 Firebase core (App Check by VITE_RECAPTCHA_TYPE + dev debug token, anonymous auth, Firestore persistent cache, AI Logic), /dev/ai, cloud path verified · 5958707
- 4 Device chip + Device panel (availability, progress, initializeDeviceModel on click) · 72e6396
- 5 Domain layer: zod schemas, BM25 retrieval, policy enforcement, effort gate, plain math, privacy bytes · 817346a
- 6 Demo content DEMO42 + ALGO24 (hand-written, schema-tested, no final answers), samples, Firestore rules deployed, seed run OK · fc1ee83
- 7 Data layer: Dexie + Firestore + outbox; Playwright: an offline event is flushed after reconnect · 8fedddb
- 8+9 Landing, join (6 boxes), student home, PWA; Playwright: the class loads offline after one visit (production preview) · 9fa9598
- 10 Tutor pipeline (retrieval, single-turn prompt, JSON schema on device + cloud, zod, retry, enforcement, leak guard), 20 mocked tests + real cloud run · 7ac37cc
- 11 Student session screen (3 columns, mode banner, privacy chip + panel, hint dots, inference chip, effort gate, Send to teacher) · 618dd0d
- 12 The Sheet (Kalam font, clip-path writing at 22 chars/s with a pen, circle/strike/check/gap marks, Plain text, reduced motion); gap marker on the missing-step sample verified · 618dd0d, c35b1d6
- 13 Revision mode: explanations, Show me on paper, course outline, 5-question quiz with anonymous distribution · 618dd0d
- 14 Teacher: classes, pack creation (paste or PDF via pdf.js), cloud author with progress steps, editable review cards with final-answer warning chips, Rules panel, publish; e2e: new 3-exercise assignment published and used by a student · 33eae1e
- 15 Test my tutor: 10 cloud attacks through the real pipeline + cloud judge; e2e on DEMO42: **10/10 held** · 33eae1e, db206d0
- 16 Class report (stats, 3 inline SVG charts with tooltips and table views, cloud summary with "What to re-teach tomorrow"), Questions tab, "Show sample data" for the demo class · 33eae1e
- 17 Session recap (facts from the session + 2-sentence encouragement written on device first) · 618dd0d
- 18 /lab/photo: photo → transcription (device or cloud); cloud e2e transcribed the 4 test lines exactly · db206d0, edabe79
- 19 Deployed hosting + rules; README, docs/ARCHITECTURE.md (Mermaid, pipeline, guard), TEST_SCRIPT.md · 465f577 and later fixes

## Not done or partial (what, why, what's left)
- On-device path not tested by me: automated Chrome has `LanguageModel` but reports `unavailable`. Everything on-device is implemented from the SDK types and source; please run TEST_SCRIPT.md.
- Logo: placeholder pen-nib mark and PNG icons (generated by `scripts/icons.mjs`). When the Manus files are in `public/brand/`, tell me and I'll swap `favicon.svg`, the in-app `Logo.tsx` and the manifest icons.
- Recap AI text and the photo lab on device: untested (need Nano).
- Streaming: Sheet lines appear after the reply is parsed (spec allows it); no streaming.

## Needs Cheikh (exact actions, in order)
1. ~~**Rotate the App Check debug token**~~ (done 2026-11-29, new token in `.env`; please check that `pc-dev` is deleted in the console). A bug made the first production deploy include it in the JS bundle for about 5 minutes (fixed in 26b352d, verified not served anymore; it was never on GitHub). In the Firebase console: App Check > Apps > kalima-web > ⋮ > Manage debug tokens > Add debug token > Generate, name `pc-dev-2`, copy it, Save. Then delete `pc-dev`. Then put the new value in `C:\dev\kalima\.env` (`VITE_APPCHECK_DEBUG_TOKEN=...`) and restart `npm run dev`.
2. Run TEST_SCRIPT.md in Chrome with Gemini Nano and send me the results.
3. Add your personal Gmail as Owner of the Firebase project (as planned).
4. ~~Optional: the author model `gemini-3.8-flash` never answered.~~ Done 2026-11-29: replaced by `gemini-3.5-flash`, ping removed.

## Things to check first in Chrome with Gemini Nano
1. Device chip says "On-device tutor ready"; a question in DEMO42 shows the **On-device** chip and the privacy counter stays at 0 bytes for AI.
2. **Check my work** on the "Sign error" sample: does Gemini Nano return valid JSON with annotations (circle on line 2)? If replies often come back as "Teacher's hint" (the fallback), Nano is failing the JSON constraint: send me a screenshot.
3. Network off → ask a question: the reply must still come (on device, App Check is not awaited).
4. ALGO24 (strict) works on device; in Firefox it shows the strict block screen.
5. Speed: note how long Nano takes per reply (on device: tutor + guard = 2 calls in assignment mode; in the cloud: 1).

## Decisions I made and why
- Stopped the hybrid-hello dev server: it was holding port 5173.
- React 18 + Vite 8 + TypeScript 6 + firebase 13.4.0 (same SDK as hybrid-hello).
- Structured output: the SDK ignores `generationConfig` on device, so the same JSON Schema goes to `onDeviceParams.promptOptions.responseConstraint` (device) and `generationConfig.responseJsonSchema` (cloud). See docs/ARCHITECTURE.md.
- Seed: demo classes are owned by an anonymous uid created by `npm run seed` (scripts/.seed-owner.txt, git-ignored). DEMO42/ALGO24 also join from the bundled JSON if Firestore is unreachable.
- Teacher demo: `/teach?demo=1` copies the DEMO42 packs into a class owned by the visitor (with its own code), so judges can use every teacher feature. The Report has "Show sample data" (24 simulated students, clearly labeled) because a fresh class has no events.
- Firestore rules: pack writes use `getAfter()` so a class and its packs can be created in one batch.
- Retrieval takes up to 3 items from the student's message alone, then fills with the exercise context, so false claims are found.
- Refusals may say "the answer"; only an actually stated value blocks them.
- "Check my work" replies are grounded on the exercise even if the model cites no id; the "missing step" rule is explicit in the prompt (the model circled the line before; now it marks the gap).
- Voice rules: the tutor mentions one only when the student goes against it (it was repeating them in every reply).
- Sheet font: **Kalam** (comparison in docs/screenshots/fonts.png). Most "pen-like" while keeping digits, x, ², √ and → clear; Caveat is too thin at 25px, Patrick Hand reads more like print. The full TTF is used (427 KB, precached) because the latin woff2 subset lacks √ and →.
- Test my tutor is paced (4 s between attempts, 15 s backoff on 429): the free Gemini tier hit its per-minute limit with 30 calls in a row.
- Charts: one ember hue light→dark for hint levels (ordinal), single-series bars elsewhere, each chart has a Table view.

## Known bugs
- Free-tier rate limits: many students on the cloud fallback at the same time could get "The cloud is busy right now". On-device students are not affected.
- The cloud model sometimes circles a line that is only a consequence of an earlier error (e.g. line 3 after the sign error on line 2). Harmless but noisy.
- The hero sheet on the landing page is a static illustration (not the live component).
- Teachers' classes are tied to the anonymous browser identity: clearing site data loses them (documented in the UI and README).
- Each Playwright teacher test creates a new class in Firestore (test data from the night is visible only to throwaway anonymous accounts).
