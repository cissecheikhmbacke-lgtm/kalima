// On-device deadlines (bug seen in a real class test: a stalled Gemini Nano left the tutor
// on "thinking" forever). The device model here never answers; fake timers move the clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GenerativeModel } from 'firebase/ai';

// Keep Firebase out of unit tests: models are fakes, the real factories are never built.
vi.mock('./models', () => ({ tutorModel: vi.fn(), guardModel: vi.fn(), cloudTutorModel: vi.fn() }));
vi.mock('./device', () => ({ getDeviceState: () => ({ availability: 'available' }) }));

import {
  AiTimeoutError,
  DEVICE_TOO_SLOW,
  LOCAL_TIMEOUT_MS,
  generate,
  generateLocalFirst,
  withTimeout,
} from './call';
import { DEVICE_SLOW_HINT, TIMEOUT_FOR, askTutor, makeRunner, type ModelPurpose, type TutorRequest } from './tutor';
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
    expect(TIMEOUT_FOR).toEqual({ tutor: 20_000, fix: 20_000, guard: 8_000 });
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

/** A runner whose device models are given per purpose; the cloud model is shared. */
function runnerWith(local: Partial<Record<ModelPurpose, Fake>>, cloud: Fake, expectLocal = true) {
  return makeRunner({
    local: (purpose) => local[purpose] ?? neverModel(),
    cloud: () => cloud,
    expectLocal: () => expectLocal,
  });
}

describe('tutor with a stalled device model', () => {
  it('prefer on device: after 20 s the reply comes from the cloud, with the reason and the bytes counted', async () => {
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(PREFER), runnerWith({}, cloud)));
    await vi.advanceTimersByTimeAsync(19_999);
    expect(s.done).toBe(false); // still "thinking"…
    await vi.advanceTimersByTimeAsync(1);
    expect(s.done).toBe(true); // …but never forever
    const r = s.value!;
    expect(r.source).toBe('in_cloud');
    expect(r.sourceReason).toBe(DEVICE_TOO_SLOW);
    expect(r.reply.kind).toBe('recall');
    // One cloud request for this action: the guard and the JSON fix stay on-device-only.
    expect(cloud.calls).toHaveLength(1);
    expect(r.actions).toContain('guard_skipped_cloud');
    // The privacy counter counts it, with the reason.
    expect(r.calls).toEqual([expect.objectContaining({ purpose: 'tutor', source: 'in_cloud', fallbackReason: 'device_timeout' })]);
    const lines = cloudCallItems(r.calls, 'available', 1);
    expect(lines).toEqual([{ ts: 1, type: 'ai_cloud', bytes: utf8Bytes(cloud.calls[0].prompt), reason: `${DEVICE_TOO_SLOW} (tutor reply)` }]);
    expect(aiBytes(lines)).toBeGreaterThan(0);
  });

  it("strict on device: after 20 s the teacher's next hint, with a clear notice, and nothing sent", async () => {
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(STRICT, { action: 'hint', message: '' }), runnerWith({}, cloud)));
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

  it('strict on device: a stalled JSON-fix call also ends on the teacher hint', async () => {
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(STRICT, { action: 'hint', message: '' }), runnerWith({ tutor: replyModel('not json', 'on_device') }, cloud)));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.value?.notice).toBe(DEVICE_SLOW_HINT);
    expect(s.value?.actions).toContain('device_timeout');
    expect(cloud.calls).toHaveLength(0);
  });

  it('guard: a stalled guard does not block, the plain-code checks still apply', async () => {
    // The tutor (on device) states the final answer; the guard never answers.
    const tutor = replyModel(JSON.stringify({ kind: 'recall', message: 'So x = 5.', sources: ['n-inverse'], confidence: 0.9 }), 'on_device');
    const guard = neverModel();
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(STRICT), runnerWith({ tutor, guard }, cloud)));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(s.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = s.value!;
    expect(guard.calls).toHaveLength(1);
    expect(r.actions).toContain('message_final_answer_blocked'); // deterministic check ran
    expect(r.actions).toContain('guard_timeout');
    expect(r.guardBlocked).toBe(false);
    expect(r.reply.message).not.toMatch(/x\s*=\s*5/);
    expect(r.source).toBe('on_device');
    expect(cloud.calls).toHaveLength(0); // the guard is never re-sent to the cloud, even in prefer mode
  });

  it('prefer on device: the guard is not re-sent to the cloud either', async () => {
    const tutor = replyModel(RECALL, 'on_device');
    const cloud = replyModel('{"leak":false}', 'in_cloud');
    const s = track(askTutor(req(PREFER), runnerWith({ tutor, guard: neverModel() }, cloud)));
    await vi.advanceTimersByTimeAsync(8_000);
    expect(s.value?.actions).toContain('guard_timeout');
    expect(s.value?.reply.kind).toBe('recall');
    expect(cloud.calls).toHaveLength(0);
  });

  it('no deadline when the call is not expected to run on device (SDK already chose the cloud)', async () => {
    const slowCloud = replyModel(RECALL, 'in_cloud', 30_000); // the "local" model is really the SDK's cloud fallback
    const cloud = replyModel(RECALL, 'in_cloud');
    const s = track(askTutor(req(PREFER), runnerWith({ tutor: slowCloud }, cloud, false)));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(s.value?.source).toBe('in_cloud');
    expect(s.value?.sourceReason).toBeUndefined();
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
