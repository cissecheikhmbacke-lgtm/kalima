/*
  privacy.ts: the privacy counter (spec 4.6). It counts what a student session really
  sent off the device: prompts of cloud AI calls and the JSON of Firestore writes.
  Pure functions only, so it is easy to unit-test.
*/

export type OutgoingItem = {
  ts: number;
  type: 'ai_cloud' | 'event' | 'question' | 'quiz_result';
  bytes: number;
  reason: string;
};

const encoder = new TextEncoder();

/** Bytes of a string encoded as UTF-8 (what actually goes over the wire). */
export function utf8Bytes(s: string): number {
  return encoder.encode(s).length;
}

/** Bytes of a JSON payload as Firestore would receive it. */
export function jsonBytes(v: unknown): number {
  return utf8Bytes(JSON.stringify(v));
}

export function totalBytes(items: OutgoingItem[]): number {
  return items.reduce((sum, i) => sum + i.bytes, 0);
}

export function aiBytes(items: OutgoingItem[]): number {
  return items.filter((i) => i.type === 'ai_cloud').reduce((s, i) => s + i.bytes, 0);
}

/** "0 bytes", "812 bytes", "3.4 KB": short and honest. */
export function formatBytes(n: number): string {
  if (n < 1000) return `${n} byte${n === 1 ? '' : 's'}`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)} KB`;
  return `${(n / 1_000_000).toFixed(1)} MB`;
}
