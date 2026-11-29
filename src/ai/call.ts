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
};

export class AiCallError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** Turns SDK errors into short, human messages (spec 7.4: no raw stack traces). */
export function humanizeAiError(e: unknown): AiCallError {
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
export async function generate(model: GenerativeModel, prompt: string): Promise<CallResult> {
  const t0 = performance.now();
  try {
    const result = await model.generateContent(prompt);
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
