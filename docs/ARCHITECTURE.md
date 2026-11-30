# Kalima architecture

## Firebase AI Logic: exact names used (firebase 13.4.0)

Checked in `node_modules/@firebase/ai/dist/ai-public.d.ts` and the ESM build.

| Concept | Name in the SDK | Where we use it |
|---|---|---|
| Inference modes | `InferenceMode.PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, `ONLY_IN_CLOUD`, `PREFER_IN_CLOUD` | `src/ai/models.ts` |
| Hybrid config | `HybridParams { mode, onDeviceParams?, inCloudParams? }` | `src/ai/models.ts` |
| On-device options | `OnDeviceParams { createOptions?: LanguageModelCreateOptions, promptOptions?: LanguageModelPromptOptions }` | `src/ai/models.ts` |
| Expected languages | `createOptions.expectedInputs / expectedOutputs: [{ type: 'text', languages: ['en'] }]` | `DEVICE_CREATE_OPTIONS` |
| Download | `GenerativeModel.initializeDeviceModel(onDownloadProgress?: (0..1) => void): Promise<void>` (resolves when the download ends; needs a user gesture) | `src/ai/device.ts` |
| Real source of a reply | `result.response.inferenceSource`: `InferenceSource.ON_DEVICE = "on_device"` or `IN_CLOUD = "in_cloud"` | `src/ai/call.ts` |

### Structured output on device
`generationConfig` is **ignored on device**. The SDK passes `onDeviceParams.promptOptions` straight to
Chrome's `session.prompt(contents, promptOptions)`, and Chrome's Prompt API supports
`responseConstraint` (a JSON Schema). In the cloud, the same JSON Schema goes to
`generationConfig.responseJsonSchema` with `responseMimeType: "application/json"`.
Kalima passes the **same** schema to both (`TUTOR_REPLY_JSON_SCHEMA` in `src/domain/schemas.ts`), and
still validates every reply with zod, with one "fix your JSON" retry.

### Single-turn on device
The SDK's Chrome adapter creates a **new** `LanguageModel` session for every `generateContent` call
(`createSession()` destroys the previous one), so on-device calls are single-turn by construction.
Kalima never uses `startChat`: each tutor call carries its own composed prompt (rules, teacher voice,
retrieved pack items, last 3 exchanges shortened, the student's message).

### Mode behaviour (from the SDK source)
- `ONLY_ON_DEVICE`: throws `API_NOT_ENABLED` if `availability()` is `"unavailable"`; if `"downloadable"`
  or `"downloading"` it waits for the download. Never calls the cloud.
- `PREFER_ON_DEVICE`: on device only when `availability()` is exactly `"available"`, otherwise cloud.
- `ONLY_IN_CLOUD`: never touches `LanguageModel`.

### App Check and offline
App Check is initialized before `getAI`. The SDK only asks App Check for a token while building the
headers of a **cloud** request (`getAppCheckToken` in the request path). The on-device path never
waits for App Check, so the tutor works with the network off.

## Folder layout

```
src/
  app/        routes, layout (top bar + device chip)
  ai/         firebase setup, model factories, prompts, tutor pipeline, author, red team, device state
  data/       Dexie (IndexedDB), Firestore access, outbox sync
  domain/     zod schemas, retrieval, policy enforcement, effort gate, plain math, privacy, report
  ui/         design tokens, base components, Sheet, charts, device panel
  features/   student/*, teacher/*, dev/* (hidden /dev/ui, /dev/ai, /dev/fonts, /lab/photo)
  demo/       hand-written demo packs (DEMO42, ALGO24), student work samples, sample report data
```

## The tutor pipeline (`src/ai/tutor.ts`)

One student action (Ask, Check my work, Get a hint, Show me on paper) becomes one reply:

0. **Placement, decided before the call.** On device when the teacher's rule is strict, or when Gemini Nano is
   `available`; otherwise in the cloud. Each side then gets a prompt and a schema made for it. On device the
   model is created with `ONLY_ON_DEVICE`, so the SDK never silently sends the short device prompt to the cloud.
1. **Retrieval** (`domain/retrieval.ts`, no AI): a BM25 scorer over every pack item (notions, prerequisites,
   false claims, misconceptions, *unlocked* hints of the current exercise). The student's own words come first,
   then the exercise context. Device: 3 extracts. Cloud: 4 items.
2. **Prompt.**
   - *Device* (`ai/prompts/device.ts`, at most 4,400 characters, about 1,100 tokens): 6 rules, the extracts numbered
     `[1] [2] [3]`, the exercise and its method step names, the last 2 exchanges, the numbered work, the task.
     The rules include: "Never write the next equation the student must reach. Never state a value of x. Give at
     most ONE small next move, as a question when possible."
   - *Cloud* (`ai/prompts/tutor.ts`, up to 9,000 characters): the full rules, 4 items with their ids, 3 exchanges.
3. **Schema.** Device: a small JSON Schema per action (`responseConstraint`). Ask and Get a hint:
   `{kind, message, sourceIndex, confidence}`. Check my work: + `annotations`, `missingStepAfterLine`. Show me on
   paper: + `sheet`. The kind enum is narrowed per action. Cloud: the full `TutorReply` schema.
   *Why:* measured in Chrome, Nano answers in about 2 s without a schema and 8.4 s with the full one, while
   "How do I start?" took 24 to 78 s with the long prompt and then failed on made-up source ids.
4. **Generate and parse.** Device calls have a 20 s deadline. Nano never writes ids: `sourceIndex` is turned back
   into the pack id by the app; a missing or invalid index uses the first extract (only the model's own
   `out_of_scope` kind means out of scope). A cited known mistake also becomes `misconceptionId`.
   **No JSON retry on device.** Timeout, unreadable JSON or a device error:
   - *prefer on device*: ONE cloud call with the cloud prompt; the chip says why ("Device model too slow, used
     the cloud", "Device reply unreadable, used the cloud");
   - *strict on device*: the teacher's next hint, with a notice, nothing sent;
   - *prefer, and the cloud retry fails too* (offline, busy): the teacher's next hint with a notice, not an error.
   In the cloud: no retry; an unreadable reply gives the safe fallback.
5. **Enforce** (`domain/policy.ts`, plain code, unit-tested):
   - sources must be real pack ids, otherwise `out_of_scope` (+ Send to teacher);
   - assignment mode: `explanation` → `recall` (first 2 sentences); sheets ≤ 4 lines and no line that looks like
     a final result; a message ending with a value ("…so x = 5") or saying "the answer is" is replaced;
   - hint level ≤ what the effort gate unlocked; if the model aimed higher, the teacher's own hint text for the
     allowed level is used instead;
   - assignment mode: counterexamples must come from the teacher's false claims;
   - confidence < 0.4 → "Not sure? Ask your teacher." + Send to teacher.
6. **Leak guard**, assignment mode, two layers:
   - *Rules first* (`domain/leakRules.ts`, free, on device and in the cloud): a value of the unknown ("x = 5"),
     an equation the student hasn't written yet ("3x = 15"; the student's own lines and the statement are
     allowed), or "divide (both sides) by" a number → **leak**, the reply is replaced. No digits next to an
     operation → **safe**. Otherwise (numbers next to an operation, numbers in words, a counterexample's example
     equation) → **uncertain**.
   - *The model guard* (`ai/prompts/guard.ts`, `ONLY_ON_DEVICE`, 8 s deadline) runs **only when the rules are
     uncertain and the reply came from the device**. In the cloud it is skipped (`guard_skipped_cloud`), so
     **every student action costs at most one cloud request**: the hosted demo runs on the free Gemini tier, and
     judges test it at the same time without Gemini Nano.
   A blocked reply is replaced by the safe fallback and logs an anonymous `guard_blocked` event.
7. **Warm-up.** When a session opens and Nano is `available`, a tiny prompt loads the model in the background
   (the first call after Chrome starts took over 30 s).

### When the cloud is busy
A 429 becomes "The cloud is busy right now (many students are asking at once). Try again in a few seconds." with a
**Try again** button that unlocks after 5 seconds and resends the same request (the student's message is not
duplicated). Covered by `tests/e2e/session.spec.ts` (mocked 429) and `tests/e2e/hosted.spec.ts` (counts the
`generateContent` requests per action on the hosted URL: exactly 1 for Check my work, a question, a hint).

### The effort gate (`domain/effortGate.ts`)
Level 1 unlocks after 12+ non-space characters in the work box or a "Check my work". Each next level needs a new
attempt after the previous hint was shown (any change to the work, or a new check). The teacher's maximum (1-3)
caps everything. The "Get a hint" button is disabled with the reason as its tooltip.

## Step feedback and the Sheet
"Check my work" sends the numbered lines plus the exercise's method step names and known mistakes. The model
returns annotations on the student's own lines (`circle`, `strike`, `check`, `gap`) and `missingStepAfterLine`
when two method steps were done in one line. The app adds a `gap` annotation if the model only set the field.
The Sheet (`ui/Sheet.tsx`) shows the student's lines instantly, then draws the marks with `stroke-dasharray`,
600 ms each, one after another in line order. Tutor-written lines (revision examples) follow the pace in
`ui/sheetTiming.ts`: about 9 characters per second (Calm 6 / Normal 9 / Quick 14), each character ±20 %
(seeded by the text), 120 ms after "=", "→" and the end of a term, 500 ms between lines, and a line's marks
right after it. A Web Animation moves a `clip-path` edge and the pen between measured character edges, so
the text stays one real text node. A click on the paper finishes everything. The student picks the paper
(lined, 5 mm grid, plain) and the speed in the sheet header; both live in localStorage (`ui/sheetPrefs.ts`)
and also apply to the landing still life. "Plain text" and `prefers-reduced-motion` turn the animation off.

## Data and privacy
- Firestore collections follow spec section 5; `firestore.rules` validates every field of anonymous writes
  (events: ids, type, level, timestamp, random session id; questions ≤ 500 characters; quiz scores).
- Students' work and messages never go to Firestore. Only events, chosen questions and quiz scores do, through
  an IndexedDB **outbox** flushed when the browser is online.
- The privacy counter adds the UTF-8 bytes of each cloud prompt (`inferenceSource === "in_cloud"`) and of each
  Firestore payload, with a reason for each line.

## Offline
- `vite-plugin-pwa` precaches the shell, fonts (including the Kalam TTF for the Sheet) and icons. The pdf.js worker
  is excluded (teachers only, online).
- Joined classes live in IndexedDB. DEMO42 and ALGO24 are also bundled, so the demo joins even without Firestore.
- Firestore uses a persistent local cache.

## Cloud models
- Cloud tutoring (fallback when Gemini Nano isn't there) and red-team attacks: `VITE_CLOUD_MODEL_TUTOR`
  (default `gemini-3.5-flash-lite`, fast: about 1 s for a short reply).
- Pack authoring and the Test my tutor judge (the judge falls back to flash-lite when flash is over its quota): `VITE_CLOUD_MODEL_AUTHOR` (default `gemini-3.5-flash`, slower but
  more careful), with `thinkingLevel: LOW`. It is called directly, with no warm-up ping. In our tests a 3-exercise
  pack took about 75 s (over 150 s with default thinking), so if a pack request fails or takes more than 90 s it
  is retried once with the tutor model (about 5 s) (`ai/author.ts`).
- Class report summary: the tutor model (a short text from small aggregated data).

## Security notes
- App Check is initialized before `getAI`. The debug token is only set when `import.meta.env.DEV` is true.
- `import.meta.env` is never aliased to a variable: Vite would then inline every `VITE_` variable into the
  production bundle, including the debug token.
