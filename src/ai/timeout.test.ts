// On-device deadlines (bug seen in a real class test: a stalled Gemini Nano left the tutor
// on "thinking" forever). The device model here never answers; fake timers move the clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GenerativeModel } from 'firebase/ai';

// Keep Firebase out of unit tests: models are fakes, the real factories are never built.
vi.mock('./models', () => ({ deviceTutorModel: vi.fn(), deviceGuardModel: vi.fn(), cloudTutorModel: vi.fn() }));
vi.mock('./device', () => ({ getDeviceState: () => ({ availability: 'available' }) }));

import {
  AiTimeoutError,
  DEVICE_TOO_SLOW,
  DEVICE_UNREADABLE,
  LOCAL_TIMEOUT_MS,
  generate,
  generateLocalFirst,
  withTimeout,
} from './call';
import { DEVICE_SLOW_HINT, DEVICE_UNREADABLE_HINT, NO_CLOUD_HINT, TIMEOUT_FOR, askTutor, makeRunner, type TutorRequest } from './tutor';
import { cloudCallItems, eventItem } from '../features/student/ledger';
import { demoByCode } from '../demo';
import { initialProgress, withWork } from '../domain/effortGate';
import { aiBytes, formatBytes, totalBytes, utf8Bytes } from '../domain/privacy';
import type { AssignmentPack, CoursePack, Policy } from '../domain/schemas';

// ---------------------------------------------------------------------------------------
// Fake models
// ---------------------------------------------------------------------------------------
type Fake = GenerativeModel & { calls: Array<{ prompt: string; signal?: AbortSignal }> };

/** A device model that never answers (a stalled Gemini Nano). It records the abort signal. */
function neverModel(): Fake {
  const calls: Fake['calls'] = [];
  return {
    calls,
    generateContent: (prompt: string, opts?: { signal?: AbortSignal }) => {
      calls.push({ prompt, signal: opts?.signal });
      return new Promise(() => {});
    },
  } as unknown as Fake;
}

/** A model that answers `text` (or the next text of a list) from `source`, after `delayMs`. */
function replyModel(texts: string | string[], source: 'on_device' | 'in_cloud', delayMs = 0): Fake {
  const queue = Array.isArray(texts) ? [...texts] : null;
  const calls: Fake['calls'] = [];
  return {
    calls,
    generateContent: (prompt: string, opts?: { signal?: AbortSignal }) => {
      calls.push({ prompt, signal: opts?.signal });
      const text = queue ? (queue.shift() ?? '') : (texts as string);
      const result = { response: { text: () => text, inferenceSource: source } };
      return delayMs ? new Promise((r) => setTimeout(() => r(result), delayMs)) : Promise.resolve(result);
    },
  } as unknown as Fake;
}

/** Settles a promise without an unhandled rejection, so the test can inspect it later. */
function track<T>(p: Promise<T>) {
  const state: { done: boolean; value?: T; error?: unknown } = { done: false };
  p.then(
    (value) => Object.assign(state, { done: true, value }),
    (error) => Object.assign(state, { done: true, error }),
  );
  return state;
}

const PREFER: Policy['inference'] = 'prefer_on_device';
const STRICT: Policy['inference'] = 'strict_on_device';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------------------
// call.ts
// ---------------------------------------------------------------------------------------
describe('deadlines', () => {
  it('uses 20 s for the tutor, 8 s for the guard, 15 s for the recap', () => {
    expect(LOCAL_TIMEOUT_MS).toEqual({ tutor: 20_000, guard: 8_000, recap: 15_000 });
    expect(TIMEOUT_FOR).toEqual({ device: 20_000, guard: 8_000 });
  });

  it('withTimeout rejects exactly at the deadline and aborts the signal', async () => {
    let signal: AbortSignal | undefined;
    const s = track(withTimeout((sig) => ((signal = sig), new Promise(() => {})), 20_000));
    await vi.advanceTimersByTimeAsync(19_999);
    expect(s.done).toBe(false);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.error).toBeInstanceOf(AiTimeoutError);
    expect((s.error as AiTimeoutError).code).toBe('device-timeout');
    expect(signal?.aborted).toBe(true);
  });

  it('withTimeout clears its timer when the work answers in time', async () => {
    const s = track(withTimeout(() => Promise.resolve('ok'), 1000));
    await vi.advanceTimersByTimeAsync(0);
    expect(s.value).toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('generate passes the abort signal to the SDK and rejects with AiTimeoutError', async () => {
    const m = neverModel();
    const s = track(generate(m, 'hello', { timeoutMs: LOCAL_TIMEOUT_MS.tutor }));
    await vi.advanceTimersByTimeAsync(LOCAL_TIMEOUT_MS.tutor);
    expect(s.error).toBeInstanceOf(AiTimeoutError);
    expect(m.calls[0].signal?.aborted).toBe(true);
  });

  it('generate without a deadline keeps the old behaviour (no signal)', async () => {
    const m = replyModel('hi', 'on_device');
    const r = await generate(m, 'hello');
    expect(r.text).toBe('hi');
    expect(m.calls[0].signal).toBeUndefined();
  });
});

describe('generateLocalFirst', () => {
  it('prefer on device: a stalled device call is re-sent, same prompt, to the cloud', async () => {
    const local = neverModel();
    const cloud = replyModel('from the cloud', 'in_cloud');
    const s = track(generateLocalFirst(local, () => cloud, 'Résous 3x + 5 = 20', { timeoutMs: 20_000, strict: false }));
    await vi.advanceTimersByTimeAsync(19_999);
    expect(cloud.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.value).toMatchObject({ text: 'from the cloud', source: 'in_cloud', fallbackReason: 'device_timeout' });
    expect(s.value?.bytesSent).toBe(utf8Bytes('Résous 3x + 5 = 20'));
    expect(cloud.calls.map((c) => c.prompt)).toEqual(['Résous 3x + 5 = 20']);
  });

  it('strict on device: the timeout is thrown and nothing goes to the cloud', async () => {
    const cloud = replyModel('x', 'in_cloud');
    const s = track(generateLocalFirst(neverModel(), () => cloud, 'p', { timeoutMs: 20_000, strict: true }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.error).toBeInstanceOf(AiTimeoutError);
    expect(cloud.calls).toHaveLength(0);
  });

  it('recap: 15 s deadline, strict → no summary, prefer → cloud', async () => {
    const strict = track(generateLocalFirst(neverModel(), () => replyModel('x', 'in_cloud'), 'recap', { timeoutMs: LOCAL_TIMEOUT_MS.recap, strict: true }));
    const prefer = track(generateLocalFirst(neverModel(), () => replyModel('Nice work.', 'in_cloud'), 'recap', { timeoutMs: LOCAL_TIMEOUT_MS.recap, strict: false }));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(strict.done || prefer.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(strict.error).toBeInstanceOf(AiTimeoutError);
    expect(prefer.value).toMatchObject({ text: 'Nice work.', fallbackReason: 'device_timeout' });
  });

  it('other errors are not turned into a cloud retry', async () => {
    const local = { generateContent: () => Promise.reject(new Error('quota exceeded 429')) } as unknown as GenerativeModel;
    const cloud = replyModel('x', 'in_cloud');
    await expect(generateLocalFirst(local, () => cloud, 'p', { timeoutMs: 20_000, strict: false })).rejects.toMatchObject({ code: 'quota' });
    expect(cloud.calls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------
// tutor.ts: the full pipeline with a device model that never answers
// ---------------------------------------------------------------------------------------
const demo = demoByCode('DEMO42')!;
const course = demo.packs.find((p) => p.kind === 'course')!.content as CoursePack;
const hw = demo.packs.find((p) => p.kind === 'assignment')!;
const assignment = hw.content as AssignmentPack;
const ex1 = assignment.exercises[0];
const work = '3x + 5 = 20\n3x = 20 + 5\n3x = 25';

const req = (inference: Policy['inference'], over: Partial<TutorRequest> = {}): TutorRequest => ({
  mode: 'assignment',
  action: 'ask',
  policy: { ...hw.policy, inference },
  teacherName: 'Ms. Diallo',
  courses: [course],
  assignment,
  exercise: ex1,
  progress: withWork(initialProgress(), work),
  message: 'what undoes adding?',
  work,
  history: [],
  ...over,
});

const RECALL = JSON.stringify({ kind: 'recall', message: 'Remember: adding is undone by subtracting.', sources: ['n-inverse'], confidence: 0.9 });
/** The same reply as Gemini Nano writes it: an extract number instead of an id. */
const DEV_RECALL = JSON.stringify({ kind: 'recall', message: 'Remember: adding is undone by subtracting.', sourceIndex: 1, confidence: 0.9 });

/** A runner with a given device tutor, device guard and cloud model (absent device models never answer). */
function runnerWith(device: Fake | undefined, guard: Fake | undefined, cloud: Fake) {
  return makeRunner({ device: () => device ?? neverModel(), guard: () => guard ?? neverModel(), cloud: () => cloud });
}

describe('tutor with a stalled or failing device model', () => {
  it('prefer on device: after 20 s the reply comes from the cloud, with the reason and the bytes counted', async () => {
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(PREFER), runnerWith(undefined, undefined, cloud)));
    await vi.advanceTimersByTimeAsync(19_999);
    expect(s.done).toBe(false); // still "thinking"…
    await vi.advanceTimersByTimeAsync(1);
    expect(s.done).toBe(true); // …but never forever
    const r = s.value!;
    expect(r.source).toBe('in_cloud');
    expect(r.sourceReason).toBe(DEVICE_TOO_SLOW);
    expect(r.reply.kind).toBe('recall');
    // One cloud request for this action, and no cloud guard.
    expect(cloud.calls).toHaveLength(1);
    expect(r.calls).toEqual([expect.objectContaining({ purpose: 'cloud', source: 'in_cloud', fallbackReason: 'device_timeout' })]);
    const lines = cloudCallItems(r.calls, 'available', 1);
    expect(lines).toEqual([{ ts: 1, type: 'ai_cloud', bytes: utf8Bytes(cloud.calls[0].prompt), reason: `${DEVICE_TOO_SLOW} (tutor reply)` }]);
    expect(aiBytes(lines)).toBeGreaterThan(0);
  });

  it("strict on device: after 20 s the teacher's next hint, with a clear notice, and nothing sent", async () => {
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(STRICT, { action: 'hint', message: '' }), runnerWith(undefined, undefined, cloud)));
    await vi.advanceTimersByTimeAsync(20_000);
    const r = s.value!;
    expect(r.source).toBe('fallback');
    expect(r.notice).toBe(DEVICE_SLOW_HINT);
    expect(r.notice).toBe("The on-device tutor is taking too long. Here is your teacher's next hint.");
    expect(r.reply.kind).toBe('hint');
    expect(r.reply.message).toBe(ex1.hints.find((h) => h.level === r.reply.hintLevel)!.text);
    expect(r.hintLevelShown).toBe(r.reply.hintLevel);
    expect(r.actions).toContain('device_timeout');
    expect(cloud.calls).toHaveLength(0);
    expect(cloudCallItems(r.calls, 'available')).toEqual([]);
  });

  it('strict on device: unreadable JSON gives the teacher hint right away, no device retry, nothing sent', async () => {
    const device = replyModel('not json', 'on_device');
    const cloud = replyModel(RECALL, 'in_cloud');
    const r = await askTutor(req(STRICT, { action: 'hint', message: '' }), runnerWith(device, undefined, cloud));
    expect(device.calls).toHaveLength(1);
    expect(r.notice).toBe(DEVICE_UNREADABLE_HINT);
    expect(r.reply.kind).toBe('hint');
    expect(r.actions).toContain('device_invalid');
    expect(cloud.calls).toHaveLength(0);
  });

  it('prefer on device: unreadable JSON gives ONE cloud call (full prompt), no device retry', async () => {
    const device = replyModel('{"kind": "recall", "mess', 'on_device');
    const cloud = replyModel(RECALL, 'in_cloud');
    const r = await askTutor(req(PREFER), runnerWith(device, undefined, cloud));
    expect(device.calls).toHaveLength(1);
    expect(cloud.calls).toHaveLength(1);
    expect(cloud.calls[0].prompt).toContain('MATERIAL'); // the cloud prompt, not the device one
    expect(r.source).toBe('in_cloud');
    expect(r.sourceReason).toBe(DEVICE_UNREADABLE);
    expect(r.reply.kind).toBe('recall');
  });

  it('prefer on device: device timeout AND the cloud retry fails (offline) gives the teacher hint, not an error', async () => {
    const offline = { calls: [], generateContent: () => Promise.reject(new Error('Failed to fetch')) } as unknown as Fake;
    const s = track(askTutor(req(PREFER, { action: 'hint', message: '' }), runnerWith(undefined, undefined, offline)));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.error).toBeUndefined();
    const r = s.value!;
    expect(r.source).toBe('fallback');
    expect(r.reply.kind).toBe('hint');
    expect(r.notice).toBe(NO_CLOUD_HINT);
    expect(r.actions).toEqual(expect.arrayContaining(['device_timeout', 'cloud_retry_failed']));
  });

  it('guard: rules unsure, the device guard runs; if it stalls, the reply stays (plain-code checks done)', async () => {
    const msg = 'What could you subtract from both sides to undo the + 5?';
    const device = replyModel(JSON.stringify({ kind: 'question', message: msg, sourceIndex: 1, confidence: 0.9 }), 'on_device');
    const guard = neverModel();
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(STRICT), runnerWith(device, guard, cloud)));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(s.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = s.value!;
    expect(guard.calls).toHaveLength(1);
    expect(r.actions).toContain('guard_timeout');
    expect(r.guardBlocked).toBe(false);
    expect(r.reply.message).toBe(msg);
    expect(r.source).toBe('on_device');
    expect(cloud.calls).toHaveLength(0); // the guard is never sent to the cloud
  });

  it('guard: the real Nano leak is caught by the rules, without calling the guard model', async () => {
    const leak = 'Subtract 5 from both sides to get 3x = 15. Then divide both sides by 3!';
    const device = replyModel(JSON.stringify({ kind: 'question', message: leak, sourceIndex: 1, confidence: 0.9 }), 'on_device');
    const guard = neverModel();
    const cloud = replyModel(RECALL, 'in_cloud');
    const r = await askTutor(req(PREFER), runnerWith(device, guard, cloud));
    expect(r.guardBlocked).toBe(true);
    expect(r.reply.message).not.toContain('3x = 15');
    expect(guard.calls).toHaveLength(0);
    expect(cloud.calls).toHaveLength(0);
  });

  it('prefer, Gemini Nano not ready: straight to the cloud, no deadline, the device is never called', async () => {
    const device = neverModel();
    const slowCloud = replyModel(RECALL, 'in_cloud', 30_000);
    const s = track(askTutor(req(PREFER), runnerWith(device, undefined, slowCloud), { local: false }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(s.value?.source).toBe('in_cloud');
    expect(s.value?.sourceReason).toBeUndefined();
    expect(device.calls).toHaveLength(0);
    expect(slowCloud.calls).toHaveLength(1);
  });

  it('on device: Nano gets the short prompt and the extract number becomes a pack id', async () => {
    const device = replyModel(DEV_RECALL, 'on_device');
    const cloud = replyModel(RECALL, 'in_cloud');
    const r = await askTutor(req(PREFER), runnerWith(device, undefined, cloud));
    expect(device.calls[0].prompt).toContain('[1] ');
    expect(device.calls[0].prompt).not.toContain('MATERIAL');
    expect(r.source).toBe('on_device');
    expect(r.reply.kind).toBe('recall');
    expect(r.reply.sources).toHaveLength(1);
    expect(r.calls).toEqual([expect.objectContaining({ purpose: 'device', source: 'on_device', bytesSent: 0 })]);
    expect(cloud.calls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------
// Privacy counter at session start
// ---------------------------------------------------------------------------------------
describe('privacy counter at session start', () => {
  it('the 99 bytes are the anonymous session_start event, not student data sent to an AI', () => {
    const payload = { packId: hw.id, type: 'session_start', ts: 1764445000000, session: 's-aaaaaaaaaaaaaa' };
    const items = [eventItem(payload)];
    expect(items[0]).toMatchObject({ type: 'event', reason: 'Anonymous event: session start' });
    expect(totalBytes(items)).toBe(99);
    expect(formatBytes(aiBytes(items))).toBe('0 bytes'); // the headline: "0 bytes sent to a cloud AI"
  });
});
