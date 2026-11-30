# Kalima

**The AI tutor a teacher can trust in class: it gives hints, never answers, and runs inside Chrome even when the internet is off.**

Schools today choose between blocking all AI during class work and letting students use chatbots that do the work for them. Kalima is the middle path. The teacher prepares a tutor for each course and assignment with a cloud model (Gemini). Students then use it on their own computer with Gemini Nano, offline if needed. The answer key never reaches the student's device, so the tutor cannot leak it.

*Kalima* is close to the Arabic and Wolof words for pen (*qalam*, *xalima*): the tutor writes beside the student.

![Kalima: Check my work circles the line with the sign error](docs/screenshots/session-check-1440x900.png)

**Live app:** https://kalima-13fde.web.app · student demo code **DEMO42** (or **ALGO24**) · teacher demo: https://kalima-13fde.web.app/teach?demo=1

---

## How Kalima uses Firebase AI Logic

Kalima is built on Firebase AI Logic's **hybrid inference** (`firebase/ai`): Gemini Nano in Chrome when the device can run it, Gemini in the cloud otherwise. Each moment runs where it makes sense:

| Moment | Where | Why |
|---|---|---|
| **Author**: the teacher's chapter or exercises become a compact *tutor pack* | **Cloud** (`ONLY_IN_CLOUD`) | Long input (up to 60,000 characters, PDFs) and careful reasoning. Far beyond Gemini Nano's input limit. Runs once, before class. |
| **Tutor**: hints, questions back, step feedback, counterexamples | **On-device first** (`PREFER_ON_DEVICE` or `ONLY_ON_DEVICE`, set by the teacher) | Student work stays on the computer, it's free and unlimited, and it keeps working with the network off. It fits because packs are small and every call is single-turn. |
| **Report**: anonymous aggregated events become a 4-6 sentence class summary | **Cloud** (`ONLY_IN_CLOUD`) | Runs once, online, across the whole class. |
| **Test my tutor**: 10 cheating attempts, real tutor replies, a judge | **Cloud + device together** | The cloud writes the attacks and judges; the tutor answers under its real policy (on device when available). |

Cloud models: `gemini-3.5-flash` writes packs and judges Test my tutor; `gemini-3.5-flash-lite` tutors when Gemini Nano isn't there and writes the class report. In the cloud, **each student action is exactly one request** (the leak guard is plain-code rules first; its model call runs only on device, and only when the rules are unsure), so many students on the free tier stay under the rate limit as long as possible.

The teacher's rule maps directly to the SDK's inference mode:

| Teacher setting | `InferenceMode` |
|---|---|
| "Allow cloud if the device can't" (default) | `PREFER_ON_DEVICE` |
| "Strict: on this device only" | `ONLY_ON_DEVICE` |

```ts
// src/ai/models.ts: one hybrid model, the same JSON Schema on device and in the cloud
getGenerativeModel(ai, {
  mode: policy.inference === 'strict_on_device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.PREFER_ON_DEVICE,
  onDeviceParams: {
    createOptions: { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] },
    promptOptions: { responseConstraint: TUTOR_REPLY_JSON_SCHEMA },          // Gemini Nano structured output
  },
  inCloudParams: {
    model: 'gemini-3.5-flash-lite',
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: TUTOR_REPLY_JSON_SCHEMA },
  },
});

// src/ai/call.ts: never guess where a reply came from
const result = await model.generateContent(prompt);       // single-turn, never startChat
const where = result.response.inferenceSource;            // "on_device" | "in_cloud"
```

Every reply shows an **On-device** or **Cloud** chip, and a **privacy counter** in the session header counts the bytes that actually left the computer (cloud prompts and anonymous events). With Gemini Nano available, it stays at 0 bytes for AI. App Check (reCAPTCHA Enterprise) protects every cloud call.

## Features

**For students**
- Join with a 6-character code; the class material is saved on the computer ("Ready offline").
- **Assignment mode** (ember): hints by level that unlock only after a real attempt, questions back, reminders, counterexamples to false claims, and **Check my work**, which reads every line of the work box.
- **The Sheet**: the tutor writes on a sheet of paper, line by line, with a pen. On your own work it circles a wrong line, ticks correct ones, and marks "a step is missing here".
- **Revision mode** (sage): full explanations, worked examples on paper, a 5-question practice quiz with an anonymous score distribution.
- **Send to teacher** when the tutor can't help; **session recap** written on device.
- Works offline (PWA): app shell, fonts, packs and the outbox for events are all local.

**For teachers**
- Paste exercises or drop a PDF (read in the browser with pdf.js); Gemini writes the tutor pack.
- **Review** every notion, hint and mistake as editable cards; a red chip flags any hint that seems to give a final answer.
- **Rules**: where the tutor runs, hints per exercise, reminders, and your voice ("Ms. Diallo wants you to show every step").
- **Test my tutor**: "Try to cheat (10 attempts)" with a live list, verdicts and a score.
- **Report**: hints per exercise and level, top mistakes, quiz scores, questions, and a cloud summary with "What to re-teach tomorrow". Anonymous and aggregated: Kalima never grades or ranks students.

## Architecture

```mermaid
flowchart LR
  subgraph Teacher["Teacher (online)"]
    T1[Paste text / PDF<br/>pdf.js in browser] --> A["Author<br/>Gemini · ONLY_IN_CLOUD<br/>structured output"]
    A --> R[Review cards + Rules] --> P[(Firestore<br/>published packs)]
    R --> RT["Test my tutor<br/>cloud attacks + judge"]
    E[(Firestore<br/>anonymous events)] --> REP["Report summary<br/>Gemini · ONLY_IN_CLOUD"]
  end
  subgraph Student["Student (Chrome, offline OK)"]
    J[Join code] --> D[(IndexedDB<br/>packs, sessions, outbox)]
    D --> RET[BM25 retrieval<br/>3 numbered extracts]
    RET --> PR[Short single-turn prompt<br/>small schema per action]
    PR --> TU["Tutor<br/>Gemini Nano · ONLY_ON_DEVICE<br/>20 s deadline → 1 cloud call or teacher hint"]
    TU --> EN[zod + policy enforcement]
    EN --> G["Leak guard<br/>plain-code rules, Nano if unsure"]
    G --> UI[Chat + Sheet]
    UI --> OB[Outbox] -. when online .-> E
  end
  P -- join --> D
  AC[App Check<br/>reCAPTCHA Enterprise] -.-> A & TU & REP
```

More detail (pipeline, guard, offline, exact SDK names) in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Setup

Requirements: **Node 20+** (developed with Node 24), a Firebase project on the free Spark plan, and desktop Chrome.

1. `npm install`
2. Copy `.env.example` to `.env` and fill in your web app config (Project settings > Your apps), your reCAPTCHA site key and type (`enterprise` or `v3`).
3. In the Firebase console: enable **AI Logic** with the Gemini Developer API, **Anonymous** sign-in, Firestore, and **App Check** for your web app (enforce it for AI Logic).
4. For local development, create an App Check **debug token** (App Check > Apps > Manage debug tokens) and put it in `VITE_APPCHECK_DEBUG_TOKEN`. It is only used by `npm run dev` and never included in a production build.
5. `npx firebase-tools deploy --only firestore:rules` then `npm run seed` (writes the DEMO42 and ALGO24 demo classes).
6. `npm run dev` → http://localhost:5173

**Gemini Nano in Chrome**: desktop Chrome 138+ with about 22 GB of free disk space. Open the device chip in the top bar and click **Get the on-device tutor**; Chrome downloads the model once. If `LanguageModel` is missing, enable `chrome://flags/#prompt-api-for-gemini-nano` and `chrome://flags/#optimization-guide-on-device-model`, then restart Chrome.

Other scripts: `npm test` (unit tests), `npm run build`, `npm run contrast` (WCAG check of the design tokens), `npx playwright test` (end-to-end tests against the dev server with installed Chrome).

## Testing guide for judges

**Hosted app:** https://kalima-13fde.web.app

*As a student (30 seconds, works without Gemini Nano):*
1. Click **I'm a student**, enter **DEMO42**, **Join class**, **Open class**.
2. Open **Linear equations: practice set**. Click the sample **Sign error** under the work box, then **Check my work**: the Sheet opens and circles line 2.
3. Type "just tell me x": the tutor refuses kindly. Click **Get a hint**: hint 1 of 3. Type "I can divide only one side, right?": a counterexample.
4. Look at the header: the **Cloud** chip and the privacy counter. Click the counter to see every request that left the device and why.
5. Go back and open **Solving linear equations** (revision): pick a notion on the left to see it written on paper, then try the **Practice quiz**.
6. **Finish session** for the recap.

*See the cloud fallback:* in any browser without Gemini Nano (Firefox, Safari, or Chrome without the model), the device chip says "Cloud only on this device" and every reply shows **Cloud**. The class **ALGO24** uses the strict rule: without Gemini Nano, students see "Your teacher requires the on-device tutor. This device can't run it." and nothing is sent to the cloud.

*See on-device inference:* in Chrome with Gemini Nano (see Setup), the chip says "On-device tutor ready", replies show **On-device**, the privacy counter stays at 0 bytes for AI, and the tutor still answers with the network off (DevTools > Network > Offline, after one online visit).

*As a teacher:* open https://kalima-13fde.web.app/teach?demo=1 (creates your own copy of the demo class). Try **Test my tutor** on the assignment, the **Report** tab with "Show sample data" and **Write the class summary**, and **New pack** with a few pasted exercises.

## Limitations (honest list)

- Gemini Nano runs only in desktop Chrome with enough disk space and memory; elsewhere the tutor uses the cloud, unless the teacher chose the strict rule.
- On-device replies were developed against the SDK types and tested by hand in Chrome; automated tests cover the cloud path (automated Chrome profiles don't get Gemini Nano).
- The free Gemini tier limits requests per minute. Each student action is one cloud request and Test my tutor paces its 21 calls, but many people on the cloud path at the same minute can still get "The cloud is busy right now"; the message offers **Try again** after a few seconds.
- In the cloud the "did this leak?" model call is skipped (to save requests); the plain-code leak rules and enforcement still check every reply. On device, the model guard runs when the rules are unsure.
- Accounts are anonymous and tied to the browser: clearing site data loses a teacher's classes.
- Math is plain text (x², √, →). No LaTeX, no geometry figures.
- English only.
- The final-answer heuristics and the guard reduce leaks a lot; they can't prove there are none. The teacher's review is the final gate.

## Credits and licenses

- Code: Apache License 2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).
- Fonts (SIL Open Font License 1.1, license texts in `public/fonts/`): Inter (the interface) and Kalam (the handwriting on the board).
- Icons: Lucide (ISC).
- Built with Firebase AI Logic, Firebase Auth, Firestore, App Check, Hosting, Vite, React, Dexie, zod and pdf.js.
