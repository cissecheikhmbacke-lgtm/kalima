/*
  ledger.ts: turns what a session sends into privacy-counter lines (spec 4.6). Pure
  functions, so the wording and the byte counts are unit-tested without IndexedDB.
*/
import { DEVICE_TOO_SLOW } from '../../ai/call';
import type { CallLog } from '../../ai/tutor';
import { jsonBytes, type OutgoingItem } from '../../domain/privacy';

/** One line per cloud AI call. On-device calls send nothing and get no line. */
export function cloudCallItems(calls: CallLog[], deviceState: string, ts = Date.now()): OutgoingItem[] {
  const items: OutgoingItem[] = [];
  for (const c of calls) {
    if (c.source !== 'in_cloud' || !c.bytesSent) continue;
    const why =
      c.fallbackReason === 'device_timeout'
        ? DEVICE_TOO_SLOW
        : deviceState === 'available'
          ? 'Cloud: the device model could not take this request'
          : `Cloud fallback: device model ${deviceState === 'no-api' ? 'not in this browser' : deviceState === 'downloading' ? 'still downloading' : 'not available'}`;
    const what =
      c.purpose === 'guard' ? 'answer guard' : c.purpose === 'fix' ? 'JSON repair' : c.purpose === 'recap' ? 'session recap' : 'tutor reply';
    items.push({ ts, type: 'ai_cloud', bytes: c.bytesSent, reason: `${why} (${what})` });
  }
  return items;
}

/** The counter line of an anonymous event, sized from the exact payload queued for Firestore. */
export function eventItem(payload: { type: string; ts: number }): OutgoingItem {
  return {
    ts: payload.ts,
    type: 'event',
    bytes: jsonBytes(payload),
    reason: `Anonymous event: ${payload.type.replace(/_/g, ' ')}`,
  };
}
