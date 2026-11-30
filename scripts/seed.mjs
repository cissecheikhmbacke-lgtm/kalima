// Seed script: writes the three demo classes (DEMO42, ALGO24, GEO305) to Firestore.
//
//   npm run seed
//
// It signs in anonymously (like any teacher in the app) and writes each class with that
// uid as its owner, in one batch with its join code. It is idempotent: if a code already
// exists, that class is skipped. The owner uid is printed and saved in
// scripts/.seed-owner.txt (git-ignored) for reference.
//
// The app never depends on this: joining with DEMO42 / ALGO24 also works from the packs
// bundled in src/demo/ when Firestore can't be reached.
import { readFileSync, writeFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, getDoc, getFirestore, terminate, writeBatch } from 'firebase/firestore';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const db = getFirestore(app);

const { user } = await signInAnonymously(auth);
console.log('Signed in anonymously as', user.uid);

for (const file of ['algebra.json', 'algorithms.json', 'geometry.json']) {
  const demo = JSON.parse(readFileSync(new URL(`../src/demo/${file}`, import.meta.url), 'utf8'));
  const c = demo.class;
  const existing = await getDoc(doc(db, 'codes', c.code));
  if (existing.exists()) {
    console.log(`- ${c.code}: already seeded (class ${existing.data().classId}), skipped`);
    continue;
  }
  const batch = writeBatch(db);
  batch.set(doc(db, 'classes', c.id), { ...c, teacherUid: user.uid });
  batch.set(doc(db, 'codes', c.code), { classId: c.id });
  for (const p of demo.packs) batch.set(doc(db, 'classes', c.id, 'packs', p.id), p);
  await batch.commit();
  console.log(`- ${c.code}: seeded class ${c.id} with ${demo.packs.length} packs`);
}
writeFileSync(new URL('./.seed-owner.txt', import.meta.url), `${user.uid}\n`);
await terminate(db);
process.exit(0);
