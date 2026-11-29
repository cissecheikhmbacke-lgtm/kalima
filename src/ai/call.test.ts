// Error messages shown to users must match the real cause (seen in tests: a 429 was shown as "offline").
import { describe, expect, it } from 'vitest';
import { humanizeAiError, parseJsonLoose } from './call';

describe('humanizeAiError', () => {
  it('maps quota errors (429) to "busy", not to "model not available"', () => {
    const e = humanizeAiError(new Error('AI: Error fetching from https://x/models/gemini-3.5-flash-lite:generateContent: [429 ] You exceeded your current quota'));
    expect(e.code).toBe('quota');
  });
  it('maps device errors', () => {
    expect(humanizeAiError(new Error('Inference mode is ONLY_ON_DEVICE, but an on-device model is not available.')).code).toBe('device-unavailable');
  });
  it('maps 404 to model-not-found', () => {
    expect(humanizeAiError(new Error('[404 ] models/foo is not found')).code).toBe('model-not-found');
  });
});

describe('parseJsonLoose', () => {
  it('strips code fences and surrounding text', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Here: {"a":2} done')).toEqual({ a: 2 });
  });
});
