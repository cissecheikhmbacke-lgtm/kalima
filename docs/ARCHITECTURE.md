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
