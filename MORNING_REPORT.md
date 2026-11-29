# Morning report
Hosted URL: https://kalima-13fde.web.app (deployed in task 19)
Repo: https://github.com/cissecheikhmbacke-lgtm/kalima

## Done (task number, one line each, commit hash)
- 1 Project setup (Vite 8, React 18, TS strict, ESLint, Prettier, vitest, PWA plugin, self-hosted fonts + OFL, Apache-2.0) · 2a5bb3f
- 2 Design tokens, base components, contrast script (all pairs pass AA; `ink-faint` darkened to #5F6789), /dev/ui · 66d525f
- 3 Firebase core (App Check by VITE_RECAPTCHA_TYPE + dev debug token, anonymous auth, Firestore persistent cache, AI Logic), /dev/ai, cloud path verified with Playwright · 5958707
- 4 Device chip + Device panel (availability, progress, initializeDeviceModel on click) · 72e6396
- 5 Domain layer: zod schemas, BM25 retrieval, policy enforcement, effort gate, plain math, privacy bytes, 24 unit tests · 817346a
- 6 Demo content DEMO42 + ALGO24 (hand-written, schema-tested, no final answers), samples, Firestore rules deployed, seed script run OK · fc1ee83
- 7 Data layer: Dexie + Firestore + outbox; Playwright: an offline event is flushed after reconnect · 8fedddb
- 8+9 Landing, join (6 boxes), student home, PWA; Playwright: the class loads offline after one visit (production preview) · 9fa9598
- 10 Tutor pipeline (retrieval, single-turn prompt, JSON schema on device + cloud, zod, retry, enforcement, leak guard), 20 mocked tests + a real cloud run on DEMO42 ex1 (question, "just tell me x", false claim, Check my work) · 7ac37cc

## Not done or partial (what, why, what's left)

## Needs Cheikh (exact actions, in order)

## Things to check first in Chrome with Gemini Nano

## Decisions I made and why
- Stopped the hybrid-hello dev server: it was holding port 5173, which Kalima needs.
- React 18 + Vite 8 + TypeScript 6 + firebase 13.4.0 (the version already proven in hybrid-hello).
- Structured output: the SDK ignores `generationConfig` on device, so the same JSON Schema goes to `onDeviceParams.promptOptions.responseConstraint` (device) and `generationConfig.responseJsonSchema` (cloud). See docs/ARCHITECTURE.md.
- Seed: the demo classes are owned by an anonymous uid created by `npm run seed` (saved in scripts/.seed-owner.txt, git-ignored). Joining DEMO42/ALGO24 also works from the bundled JSON if Firestore is unreachable.
- Firestore rules: pack writes use `getAfter()` so a class and its packs can be created in one batch.
- Retrieval takes up to 3 items from the student's message alone, then fills with the exercise context, so false claims are found (seen in the real cloud run).
- Refusals may say "the answer"; only an actually stated value blocks them (a canned refusal replaces it).

## Known bugs
