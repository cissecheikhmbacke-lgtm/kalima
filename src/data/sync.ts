/*
  sync.ts: joining a class (packs → IndexedDB) and the outbox that sends anonymous
  events, questions and quiz results when the network allows.

  The outbox is the reason students can work offline without losing anything their
  teacher should see: every write goes to IndexedDB first, then `flushOutbox()` sends it
  when `navigator.onLine` becomes true and on app start.
*/
import { db, type JoinedClass, type OutboxItem } from './db';
import { addRemote, fetchClassByCode, fetchClassWithPublishedPacks, withTimeout } from './remote';
import { demoByCode, demoById } from '../demo';
import { firebaseStatus } from '../ai/firebase';

export type JoinResult = { joined: JoinedClass } | { error: string };

/**
 * Joins with a 6-character code. Tries Firestore first; DEMO42, ALGO24 and GEO305 fall back to the
 * bundled demo packs if Firestore is unreachable, so the demo works offline too.
 */
export async function joinClass(rawCode: string): Promise<JoinResult> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return { error: 'A class code has 6 letters or digits.' };
  const demo = demoByCode(code);
  let remote: Awaited<ReturnType<typeof fetchClassByCode>> | undefined;
  let remoteError: unknown;
  if (firebaseStatus.configured && navigator.onLine) {
    try {
      remote = await withTimeout(fetchClassByCode(code), demo ? 6000 : 15000, 'Join');
    } catch (e) {
      remoteError = e;
    }
  }
  let joined: JoinedClass;
  if (remote && remote.packs.length) {
    joined = { id: remote.cls.id, cls: remote.cls, packs: remote.packs, joinedAt: Date.now(), source: 'firestore' };
  } else if (demo) {
    joined = { id: demo.class.id, cls: demo.class, packs: demo.packs, joinedAt: Date.now(), source: 'demo' };
  } else if (remote === null) {
    return { error: "No class uses this code. Check it with your teacher." };
  } else if (remote && !remote.packs.length) {
    return { error: "This class has no published material yet. Ask your teacher to publish it." };
  } else {
    console.warn('[kalima] join failed', remoteError);
    return {
      error: navigator.onLine
        ? "We couldn't reach your class. Check the code and try again."
        : "You're offline. Join once while online, then the class works offline.",
    };
  }
  await db.classes.put(joined);
  return { joined };
}

/** Re-downloads packs of a joined class when online (teacher may have published more). */
export async function refreshJoinedClass(classId: string): Promise<JoinedClass | null> {
  const local = await db.classes.get(classId);
  if (!navigator.onLine || !firebaseStatus.configured) return local ?? null;
  try {
    const remote = await withTimeout(fetchClassWithPublishedPacks(classId), 8000, 'Refresh');
    if (remote && remote.packs.length) {
      const joined: JoinedClass = {
        id: classId,
        cls: remote.cls,
        packs: remote.packs,
        joinedAt: local?.joinedAt ?? Date.now(),
        source: 'firestore',
      };
      await db.classes.put(joined);
      return joined;
    }
  } catch {
    /* keep local copy */
  }
  if (!local) {
    const demo = demoById(classId);
    if (demo) return { id: classId, cls: demo.class, packs: demo.packs, joinedAt: Date.now(), source: 'demo' };
  }
  return local ?? null;
}

export async function listJoined(): Promise<JoinedClass[]> {
  return db.classes.orderBy('joinedAt').reverse().toArray();
}

// ---------- Outbox ----------

const listeners = new Set<() => void>();
export function onOutboxChange(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const notify = () => listeners.forEach((l) => l());

export async function enqueue(
  classId: string,
  coll: OutboxItem['collection'],
  payload: Record<string, unknown>,
): Promise<void> {
  // Drop undefined fields: Firestore rejects them and the rules check exact keys.
  const clean = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
  await db.outbox.add({ classId, collection: coll, payload: clean, createdAt: Date.now(), attempts: 0 });
  notify();
  void flushOutbox();
}

export async function pendingCount(): Promise<number> {
  return db.outbox.count();
}

let flushing: Promise<number> | null = null;

/** Sends everything waiting in the outbox. Returns how many items were sent. */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    if (!navigator.onLine || !firebaseStatus.configured) return 0;
    const items = await db.outbox.orderBy('createdAt').toArray();
    for (const item of items) {
      // Demo classes that were never seeded can't receive writes: keep them local.
      try {
        await withTimeout(addRemote(item.classId, item.collection, item.payload), 10000, 'Send');
        await db.outbox.delete(item.id!);
        sent++;
      } catch (e) {
        const msg = (e as Error).message ?? '';
        if (/permission|invalid|not-found/i.test(msg) || item.attempts >= 5) {
          // A write the rules refuse will never succeed: drop it instead of retrying forever.
          console.warn('[kalima] dropped outbox item', item, msg);
          await db.outbox.delete(item.id!);
        } else {
          await db.outbox.update(item.id!, { attempts: item.attempts + 1 });
          break; // network trouble: try again later
        }
      }
    }
    if (sent) notify();
    return sent;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

let started = false;
export function startSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('online', () => void flushOutbox());
  void flushOutbox();
}
