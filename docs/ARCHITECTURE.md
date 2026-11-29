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

1. **Retrieval** (`domain/retrieval.ts`, no AI): a BM25 scorer over every pack item (notions, prerequisites,
   false claims, misconceptions, *unlocked* hints of the current exercise). Up to 3 items come from the
   student's own words, the rest from the exercise context; 4 items in total.
2. **Prompt** (`ai/prompts/tutor.ts`): rules first (assignment: never a final answer), the teacher's voice
   rules, the 4 items with their ids, the current exercise with its method step *names*, the last 3 exchanges
   shortened, the numbered work box, then the task. Capped at 9,000 characters (about 2,500 tokens).
3. **Generate** with the tutor model. Placement follows the teacher's policy. `inferenceSource` is recorded.
4. **Parse**: zod (`TutorReplySchema`). If invalid and the reply came from the device, one "fix your JSON" call
   (in the cloud the API already holds the model to the JSON Schema, so no retry). If still invalid: the safe fallback
   (the next unlocked teacher hint, or "I'm not sure. Try rephrasing, or send this question to your teacher.").
5. **Enforce** (`domain/policy.ts`, plain code, unit-tested):
   - sources must be real pack ids, otherwise `out_of_scope` (+ Send to teacher);
   - assignment mode: `explanation` → `recall` (first 2 sentences); sheets ≤ 4 lines and no line that looks like
     a final result; a message ending with a value ("…so x = 5") or saying "the answer is" is replaced;
   - hint level ≤ what the effort gate unlocked; if the model aimed higher, the teacher's own hint text for the
     allowed level is used instead;
   - assignment mode: counterexamples must come from the teacher's false claims;
   - confidence < 0.4 → "Not sure? Ask your teacher." + Send to teacher.
6. **Leak guard** (`ai/prompts/guard.ts`): in assignment mode, for hints, reminders, counterexamples and step
   feedback, a second tiny call asks "Does this message give the final answer or a complete solution to the
   exercise below? `{"leak": true|false}`". It uses the same placement as the tutor, so in strict mode it never
   touches the cloud. A `true` replaces the reply with the safe fallback and logs an anonymous `guard_blocked` event.
   **The guard runs only when the tutor reply came from the device** (free, local). When the reply came from the
   cloud it is skipped (`guard_skipped_cloud`), so **every student action costs exactly one cloud request**. The
   hosted demo runs on the free Gemini tier, judges test it at the same time without Gemini Nano, and a second
   request per action would double the chance of a 429. Step 5 (plain code) still checks every cloud reply.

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
The Sheet (`ui/Sheet.tsx`) shows the student's lines instantly, then draws the marks with `stroke-dasharray`.
For tutor-written lines (revision examples), each line is revealed with `clip-path` at about 22 characters per
second with a pen icon on the edge and 250 ms between lines. "Plain text" and `prefers-reduced-motion` turn
the animation off.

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
- Pack authoring and the Test my tutor judge: `VITE_CLOUD_MODEL_AUTHOR` (default `gemini-3.5-flash`, slower but
  more careful), with `thinkingLevel: LOW`. It is called directly, with no warm-up ping. In our tests a 3-exercise
  pack took about 75 s (over 150 s with default thinking), so if a pack request fails or takes more than 90 s it
  is retried once with the tutor model (about 5 s) (`ai/author.ts`).
- Class report summary: the tutor model (a short text from small aggregated data).

## Security notes
- App Check is initialized before `getAI`. The debug token is only set when `import.meta.env.DEV` is true.
- `import.meta.env` is never aliased to a variable: Vite would then inline every `VITE_` variable into the
  production bundle, including the debug token.
