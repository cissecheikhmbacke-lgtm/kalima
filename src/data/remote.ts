/*
  remote.ts: every Firestore read and write Kalima makes, in one file.
  Collections and fields follow spec section 5. Security rules (firestore.rules) enforce
  who may do what; this file just speaks the same shapes.
*/
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ensureSignedIn, getDb } from '../ai/firebase';
import {
  ClassDocSchema,
  PackDocSchema,
  type ClassDoc,
  type PackDoc,
} from '../domain/schemas';

function requireDb() {
  const d = getDb();
  if (!d) throw new Error('Firestore is not configured.');
  return d;
}

/** Rejects after `ms` so a dead network doesn't leave the UI waiting forever. */
export function withTimeout<T>(p: Promise<T>, ms: number, what = 'request'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export async function fetchClassByCode(code: string): Promise<{ cls: ClassDoc; packs: PackDoc[] } | null> {
  const d = requireDb();
  await ensureSignedIn();
  const codeSnap = await getDoc(doc(d, 'codes', code.toUpperCase()));
  if (!codeSnap.exists()) return null;
  const classId = (codeSnap.data() as { classId: string }).classId;
  return fetchClassWithPublishedPacks(classId);
}

export async function fetchClassWithPublishedPacks(classId: string): Promise<{ cls: ClassDoc; packs: PackDoc[] } | null> {
  const d = requireDb();
  const classSnap = await getDoc(doc(d, 'classes', classId));
  if (!classSnap.exists()) return null;
  const cls = ClassDocSchema.parse({ ...classSnap.data(), id: classId });
  const packsSnap = await getDocs(query(collection(d, 'classes', classId, 'packs'), where('status', '==', 'published')));
  const packs: PackDoc[] = [];
  packsSnap.forEach((s) => {
    const parsed = PackDocSchema.safeParse({ ...s.data(), id: s.id });
    if (parsed.success) packs.push(parsed.data);
    else console.warn('[kalima] skipped invalid pack', s.id, parsed.error.issues.slice(0, 3));
  });
  return { cls, packs };
}

// ---------- Teacher ----------

export async function listMyClasses(): Promise<ClassDoc[]> {
  const d = requireDb();
  const uid = await ensureSignedIn();
  if (!uid) return [];
  const snap = await getDocs(query(collection(d, 'classes'), where('teacherUid', '==', uid)));
  return snap.docs
    .map((s) => ClassDocSchema.safeParse({ ...s.data(), id: s.id }))
    .filter((r) => r.success)
    .map((r) => r.data!)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getClass(classId: string): Promise<ClassDoc | null> {
  const d = requireDb();
  await ensureSignedIn();
  const s = await getDoc(doc(d, 'classes', classId));
  if (!s.exists()) return null;
  const r = ClassDocSchema.safeParse({ ...s.data(), id: s.id });
  return r.success ? r.data : null;
}

/** Join codes avoid 0/O/1/I so they can be read aloud and typed without confusion. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(): string {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');
}

export function randomId(prefix = ''): string {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return prefix + Array.from(a, (n) => n.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

/** Creates a class and its join code in one batch (the rules require both together). */
export async function createClass(input: {
  name: string;
  level: ClassDoc['level'];
  teacherName: string;
  packs?: PackDoc[];
}): Promise<ClassDoc> {
  const d = requireDb();
  const uid = await ensureSignedIn();
  if (!uid) throw new Error('You need to be online to create a class.');
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const exists = await getDoc(doc(d, 'codes', code));
    if (exists.exists()) continue;
    const cls: ClassDoc = {
      id: randomId('c-'),
      name: input.name,
      level: input.level,
      teacherUid: uid,
      teacherName: input.teacherName,
      code,
      createdAt: Date.now(),
    };
    const batch = writeBatch(d);
    batch.set(doc(d, 'classes', cls.id), cls);
    batch.set(doc(d, 'codes', code), { classId: cls.id });
    for (const p of input.packs ?? []) batch.set(doc(d, 'classes', cls.id, 'packs', p.id), p);
    await batch.commit();
    return cls;
  }
  throw new Error('Could not find a free class code. Try again.');
}

export async function listPacks(classId: string): Promise<PackDoc[]> {
  const d = requireDb();
  await ensureSignedIn();
  const snap = await getDocs(collection(d, 'classes', classId, 'packs'));
  return snap.docs
    .map((s) => PackDocSchema.safeParse({ ...s.data(), id: s.id }))
    .filter((r) => r.success)
    .map((r) => r.data!)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getPack(classId: string, packId: string): Promise<PackDoc | null> {
  const d = requireDb();
  await ensureSignedIn();
  const s = await getDoc(doc(d, 'classes', classId, 'packs', packId));
  if (!s.exists()) return null;
  const r = PackDocSchema.safeParse({ ...s.data(), id: s.id });
  return r.success ? r.data : null;
}

export async function savePack(classId: string, pack: PackDoc): Promise<void> {
  const d = requireDb();
  await ensureSignedIn();
  // Validate before writing: a teacher's edits must still match the schema.
  const valid = PackDocSchema.parse(pack);
  await setDoc(doc(d, 'classes', classId, 'packs', pack.id), JSON.parse(JSON.stringify(valid)));
}

export async function deletePack(classId: string, packId: string): Promise<void> {
  await deleteDoc(doc(requireDb(), 'classes', classId, 'packs', packId));
}

export type EventDoc = {
  packId: string;
  exerciseId?: string;
  type: string;
  level?: number;
  misconceptionId?: string;
  ts: number;
  session: string;
};
export type QuestionDoc = { id: string; packId: string; exerciseId?: string; text: string; ts: number };
export type QuizResultDoc = { packId: string; quizId: string; score: number; max: number; ts: number };

export async function listEvents(classId: string): Promise<EventDoc[]> {
  const snap = await getDocs(collection(requireDb(), 'classes', classId, 'events'));
  return snap.docs.map((s) => s.data() as EventDoc);
}
export async function listQuestions(classId: string): Promise<QuestionDoc[]> {
  const snap = await getDocs(collection(requireDb(), 'classes', classId, 'questions'));
  return snap.docs.map((s) => ({ ...(s.data() as Omit<QuestionDoc, 'id'>), id: s.id })).sort((a, b) => b.ts - a.ts);
}
export async function listQuizResults(classId: string, packId?: string): Promise<QuizResultDoc[]> {
  const base = collection(requireDb(), 'classes', classId, 'quizResults');
  const snap = await getDocs(packId ? query(base, where('packId', '==', packId)) : base);
  return snap.docs.map((s) => s.data() as QuizResultDoc);
}

/** Used by the outbox only. */
export async function addRemote(classId: string, coll: 'events' | 'questions' | 'quizResults', payload: Record<string, unknown>) {
  await ensureSignedIn();
  await addDoc(collection(requireDb(), 'classes', classId, coll), payload);
}
