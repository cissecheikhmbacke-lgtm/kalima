/*
  call.ts: a thin wrapper around model.generateContent that returns what the app needs
  to be honest with users: the text, WHERE the inference really ran, how long it took
  and how many bytes left the device.

  Why we read `inferenceSource` instead of guessing: in PREFER_ON_DEVICE mode the SDK
  silently falls back to the cloud when Gemini Nano isn't ready. Only the SDK knows
  which path it took, and it tells us on `result.response.inferenceSource`.
*/
import type { GenerativeModel } from 'firebase/ai';
import { utf8Bytes } from '../domain/privacy';

export type InferenceWhere = 'on_device' | 'in_cloud';

export type CallResult = {
  text: string;
  source: InferenceWhere;
  ms: number;
  /** UTF-8 bytes of the prompt that left the device (0 when it ran on device). */
  bytesSent: number;
  /** Set when the call was meant to run on device but was re-sent to the cloud. */
  fallbackReason?: DeviceFailure;
};

/**
 * Deadlines for one on-device call. Gemini Nano can stall (busy GPU, a model still loading,
 * a hung session), and without a deadline the student stares at "thinking" forever.
 */
export const LOCAL_TIMEOUT_MS = { tutor: 20_000, guard: 8_000, recap: 15_000 } as const;

/** Why an on-device tutor call was replaced. */
export type DeviceFailure = 'device_timeout' | 'device_invalid' | 'device_error';

/** Shown on the Cloud chip and in the privacy counter after a device timeout. */
export const DEVICE_TOO_SLOW = 'Device model too slow, used the cloud';
export const DEVICE_UNREADABLE = 'Device reply unreadable, used the cloud';
export const DEVICE_FAILED = 'Device model failed, used the cloud';

/** The chip / privacy-counter text for a cloud reply that replaced a device call. */
export function deviceFailureReason(f?: DeviceFailure): string | undefined {
  return f === 'device_timeout' ? DEVICE_TOO_SLOW : f === 'device_invalid' ? DEVICE_UNREADABLE : f === 'device_error' ? DEVICE_FAILED : undefined;
}

export class AiCallError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** An on-device call that did not answer before its deadline. */
export class AiTimeoutError extends AiCallError {
  constructor(public readonly timeoutMs: number) {
    super('The on-device tutor is taking too long.', 'device-timeout');
  }
}

/**
 * Runs `work` with a deadline. The signal is aborted when the deadline passes, and the
 * promise rejects with AiTimeoutError at that moment, whatever `work` does with the signal.
 * That matters: the Firebase SDK forwards the signal to the cloud fetch only, not to
 * Chrome's session.prompt(), so an on-device call can only be abandoned, not cancelled.
 */
export function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new AiTimeoutError(ms);
      ctrl.abort(err);
      reject(err);
    }, ms);
  });
  return Promise.race([work(ctrl.signal), deadline]).finally(() => clearTimeout(timer));
}

/** Turns SDK errors into short, human messages (spec 7.4: no raw stack traces). */
export function humanizeAiError(e: unknown): AiCallError {
  if (e instanceof AiCallError) return e;
  const err = e as { code?: string; message?: string };
  const msg = err?.message ?? String(e);
  const code = err?.code ?? 'unknown';
  if (/only_on_device|ONLY_ON_DEVICE|LanguageModel API not available|API_NOT_ENABLED/i.test(msg + code))
    return new AiCallError('The on-device tutor is not available on this device.', 'device-unavailable', e);
  if (/app.?check|attestation|403/i.test(msg))
    return new AiCallError('The cloud refused this request (App Check). Reload the page and try again.', 'app-check', e);
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    return new AiCallError("You're offline and this needs the cloud. Try again when you're back online.", 'offline', e);
  if (/quota|429|exhausted|rate.?limit/i.test(msg))
    return new AiCallError('The cloud is busy right now (many students are asking at once). Try again in a few seconds.', 'quota', e);
  if (/404|not found|is not supported/i.test(msg))
    return new AiCallError('The cloud model is not available right now.', 'model-not-found', e);
  if (/fetch|network/i.test(msg)) return new AiCallError('The connection to the cloud failed. Try again in a moment.', 'network', e);
  return new AiCallError('Something went wrong while asking the AI. Try again.', code, e);
}

/**
 * One single-turn call. We never use startChat: on-device inference only supports
 * single-turn generation, so every call carries its own full prompt.
 */
export async function generate(
  model: GenerativeModel,
  prompt: string,
  opts: { timeoutMs?: number } = {},
): Promise<CallResult> {
  const t0 = performance.now();
  try {
    const call = (signal?: AbortSignal) => model.generateContent(prompt, signal ? { signal } : undefined);
    const result = opts.timeoutMs ? await withTimeout(call, opts.timeoutMs) : await call();
    const source = (result.response.inferenceSource ?? 'in_cloud') as InferenceWhere;
    return {
      text: result.response.text(),
      source,
      ms: Math.round(performance.now() - t0),
      bytesSent: source === 'in_cloud' ? utf8Bytes(prompt) : 0,
    };
  } catch (e) {
    console.warn("[kalima] AI call failed", e);
    throw humanizeAiError(e);
  }
}

export type LocalFirstOptions = {
  /** Deadline for the local call; undefined = no deadline (the call is not expected to run locally). */
  timeoutMs?: number;
  /** Teacher rule "strict on device": nothing may go to the cloud, so a timeout is thrown. */
  strict: boolean;
  /** false for calls that must never be re-sent to the cloud (the leak guard). */
  retryInCloud?: boolean;
};

/**
 * One on-device-first call with a deadline. On timeout:
 *   - "prefer on device": the same prompt is sent again with an ONLY_IN_CLOUD model, and the
 *     result says why (fallbackReason) so the chip and the privacy counter can tell the student;
 *   - "strict on device" (or retryInCloud: false): AiTimeoutError, and the caller falls back.
 */
export async function generateLocalFirst(
  local: GenerativeModel,
  cloud: () => GenerativeModel,
  prompt: string,
  opts: LocalFirstOptions,
): Promise<CallResult> {
  try {
    return await generate(local, prompt, { timeoutMs: opts.timeoutMs });
  } catch (e) {
    if (!(e instanceof AiTimeoutError) || opts.strict || opts.retryInCloud === false) throw e;
    console.warn(`[kalima] device model did not answer in ${e.timeoutMs} ms, retrying in the cloud`);
    const r = await generate(cloud(), prompt);
    return { ...r, fallbackReason: 'device_timeout' };
  }
}

/** Removes ```json fences some models add around JSON, then parses. */
export function parseJsonLoose(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('Not JSON');
  }
}
