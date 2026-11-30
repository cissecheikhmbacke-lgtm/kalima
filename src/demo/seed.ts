/*
  seed.ts: a demo student who has already used Kalima for a week (Journée Notebook, N4).

  Only for the demo, from the bundled packs, with no cloud call. When /demo opens, the demo
  student is put in five classes (Algebra 1, Geometry, Physics, Intro to Algorithms,
  Chemistry) and gets seven past chats over the last week, in Assignment and in Revision.
  Each chat has a short, realistic history (a question, a hint, a line of work, a check with
  marks) and its notebook page already written: typed lines in Kalam, a few handwritten
  lines and strokes, and the tutor's lines in blue.

  The handwriting is drawn with a tiny single-stroke font (below) with a little jitter, so
  it looks written by hand and stays the same on every visit. The current chat (Linear
  equations) is not touched: the video starts on a fresh page.
*/
import { db, type BoardEntry, type BoardPage, type ChatMessage, type InkStroke, type JoinedClass, type SessionRecord } from '../data/db';
import type { AssignmentPackDoc, PackDoc, TutorReply } from '../domain/schemas';
import { DEMO_CLASSES } from './index';
import { packBoardFor } from '../features/student/workspace/packBoard';
import { ROW, studentLines, workText } from '../ui/board/notebook';
import { tutorSteps } from '../ui/board/Board';

// ---------- a tiny handwriting font: each glyph is a few strokes in a 10 x 16 box ----------
type G = [number, number][][];
const GLYPHS: Record<string, G> = {
  '0': [[[5, 0], [1, 3], [0, 9], [2, 15], [6, 16], [9, 12], [10, 5], [8, 1], [5, 0]]],
  '1': [[[2, 4], [6, 0], [6, 16]]],
  '2': [[[1, 4], [4, 0], [8, 1], [9, 5], [1, 16], [10, 16]]],
  '3': [[[1, 2], [5, 0], [9, 3], [5, 7], [9, 10], [8, 15], [4, 16], [0, 14]]],
  '4': [[[7, 16], [7, 0], [0, 11], [10, 11]]],
  '5': [[[9, 0], [2, 0], [1, 7], [6, 6], [9, 10], [7, 15], [1, 15]]],
  '6': [[[8, 1], [3, 3], [1, 10], [3, 16], [8, 15], [9, 10], [5, 8], [1, 11]]],
  '7': [[[0, 0], [10, 0], [4, 16]]],
  '8': [[[5, 7], [1, 3], [5, 0], [9, 3], [5, 7], [0, 12], [5, 16], [10, 12], [5, 7]]],
  '9': [[[9, 6], [5, 8], [1, 5], [4, 0], [9, 2], [8, 16]]],
  x: [[[0, 6], [9, 16]], [[9, 6], [0, 16]]],
  a: [[[8, 8], [4, 6], [0, 10], [2, 16], [7, 13], [8, 7], [9, 16]]],
  b: [[[1, 0], [1, 16]], [[1, 10], [5, 7], [9, 10], [8, 15], [4, 16], [1, 14]]],
  c: [[[9, 8], [5, 6], [1, 9], [1, 14], [5, 16], [9, 14]]],
  d: [[[8, 9], [4, 7], [0, 11], [2, 16], [8, 13]], [[9, 0], [9, 16]]],
  t: [[[4, 1], [4, 15], [7, 16]], [[1, 6], [8, 6]]],
  v: [[[0, 7], [5, 16], [10, 7]]],
  m: [[[0, 7], [0, 16]], [[0, 9], [3, 7], [5, 9], [5, 16]], [[5, 9], [8, 7], [10, 9], [10, 16]]],
  h: [[[1, 0], [1, 16]], [[1, 10], [5, 7], [8, 9], [8, 16]]],
  k: [[[1, 0], [1, 16]], [[8, 7], [1, 12], [8, 16]]],
  s: [[[8, 7], [3, 7], [2, 10], [7, 12], [7, 15], [1, 16]]],
  g: [[[8, 8], [4, 6], [0, 10], [3, 14], [8, 11]], [[8, 7], [8, 20], [3, 22], [0, 20]]],
  F: [[[1, 0], [1, 16]], [[1, 0], [9, 0]], [[1, 7], [7, 7]]],
  H: [[[1, 0], [1, 16]], [[9, 0], [9, 16]], [[1, 8], [9, 8]]],
  O: [[[5, 0], [1, 4], [0, 10], [3, 16], [8, 15], [10, 8], [8, 2], [5, 0]]],
  C: [[[9, 2], [5, 0], [1, 4], [0, 11], [4, 16], [9, 14]]],
  '=': [[[0, 7], [10, 7]], [[0, 12], [10, 12]]],
  '+': [[[5, 4], [5, 15]], [[0, 10], [10, 10]]],
  '-': [[[1, 10], [9, 10]]],
  '/': [[[9, 0], [1, 16]]],
  '²': [[[0, 1], [2, -1], [4, 0], [4, 2], [0, 6], [5, 6]]],
  '.': [[[2, 15], [3, 16]]],
  '→': [[[0, 10], [12, 10]], [[8, 6], [12, 10], [8, 14]]],
  '√': [[[0, 9], [2, 16], [6, -1], [16, -1]]],
};
const ADV: Record<string, number> = { ' ': 9, '²': 7, '.': 6, m: 14, '→': 16, '√': 9 };

let seedN = 0;
/** Strokes for a short line of handwriting, its baseline on content row `row`. */
export function handwrite(text: string, row: number, x0 = 34, ts = 0, color: InkStroke['color'] = 'ink'): InkStroke[] {
  const out: InkStroke[] = [];
  const base = (row + 2) * ROW - 7;
  const k = 1.35; // glyph scale: about 22 px tall, like the typed Kalam lines
  let x = x0;
  let n = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) {
      for (const st of g) {
        n++;
        const jx = Math.sin(n * 2.3 + row) * 0.8;
        const jy = Math.cos(n * 1.7 + row) * 0.8;
        const pts = st.map(([gx, gy], i) => {
          const y = base - (16 - gy) * k + jy + Math.sin(i + n) * 0.4;
          // a slight forward slant, like most handwriting
          return [Math.round((x + gx * k + (16 - gy) * 0.18 + jx) * 10) / 10, Math.round(y * 10) / 10] as [number, number];
        });
        out.push({ id: `seed-k${++seedN}`, pts: densify(pts), color, width: 2.4, tool: 'pen', ts: ts + n });
      }
    }
    x += (ADV[ch] ?? 13) * k * 0.92;
  }
  return out;
}

/** More points along each segment, so the curve smoothing looks like a pen line. */
function densify(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 4));
    for (let s = 1; s <= steps; s++) out.push([Math.round((ax + ((bx - ax) * s) / steps) * 10) / 10, Math.round((ay + ((by - ay) * s) / steps) * 10) / 10]);
  }
  return out;
}

/** A free stroke: an underline, a circle, an arrow. */
function free(pts: [number, number][], ts: number, color: InkStroke['color'] = 'ink', tool: InkStroke['tool'] = 'pen', width = 2.4): InkStroke {
  return { id: `seed-k${++seedN}`, pts: densify(pts), color, width, tool, ts };
}

// ---------- the chats ----------

type Step =
  | { t: 'ask'; text: string }
  | { t: 'tutor'; kind: TutorReply['kind']; text: string; lines?: string[]; level?: 1 | 2 | 3; marks?: NonNullable<TutorReply['sheet']>['annotations']; general?: boolean }
  | { t: 'pack' }
  | { t: 'typed'; text: string }
  | { t: 'hand'; text: string; typed?: string }
  | { t: 'extra'; make: (row: number, ts: number) => InkStroke[] }
  | { t: 'check' };

type Chat = { id: string; classId: string; packId: string; exerciseId?: string; daysAgo: number; hour: number; steps: Step[] };

const CHATS: Chat[] = [
  {
    id: 'demo-s-geo-1',
    classId: 'demo-geometry-1',
    packId: 'geo-hw-right-1',
    exerciseId: 'geo-ex1',
    daysAgo: 1,
    hour: 17,
    steps: [
      { t: 'pack' },
      { t: 'hand', text: 'a² + b² = c²', typed: 'a² + b² = c²' },
      { t: 'typed', text: '3² + 4² = c²' },
      { t: 'typed', text: '9 + 16 = c²' },
      { t: 'extra', make: (row, ts) => [free([[36, (row + 2) * ROW - 16], [150, (row + 2) * ROW - 17]], ts, 'yellow', 'highlighter', 16)] },
      { t: 'check' },
      {
        t: 'tutor',
        kind: 'step_feedback',
        text: 'Lines 1 to 3 are right. Your last line gives c², not c. What is left to do?',
        marks: [
          { studentLine: 1, mark: 'check' },
          { studentLine: 3, mark: 'circle', note: 'c² or c?' },
        ],
      },
    ],
  },
  {
    id: 'demo-s-alg-rev',
    classId: 'demo-algebra-1',
    packId: 'alg-course-linear',
    daysAgo: 2,
    hour: 19,
    steps: [
      { t: 'ask', text: 'Why do we do the same thing to both sides?' },
      {
        t: 'tutor',
        kind: 'explanation',
        text: 'An equation is a balance: both sides weigh the same. If you take 5 from one side only, it tips. Do it to both sides and it stays level, so the equation stays true.',
        lines: ['x + 5 = 12', 'x + 5 − 5 = 12 − 5', 'x = 7', 'Check: 7 + 5 = 12 ✓'],
      },
      { t: 'hand', text: '2x + 3 = 11', typed: '2x + 3 = 11' },
      { t: 'hand', text: '2x = 8', typed: '2x = 8' },
      { t: 'typed', text: 'x = 4' },
      { t: 'check' },
      {
        t: 'tutor',
        kind: 'step_feedback',
        text: 'All three lines are right, and you did the same thing to both sides each time. Check it: 2 × 4 + 3 gives 11.',
        marks: [
          { studentLine: 1, mark: 'check' },
          { studentLine: 2, mark: 'check' },
          { studentLine: 3, mark: 'check' },
        ],
      },
    ],
  },
  {
    id: 'demo-s-phy-1',
    classId: 'demo-physics-1',
    packId: 'phy-hw-motion-1',
    exerciseId: 'phy-ex1',
    daysAgo: 1,
    hour: 20,
    steps: [
      { t: 'ask', text: 'Is 1 h 30 min the same as 1.30 h?' },
      { t: 'tutor', kind: 'hint', level: 1, text: 'Not quite. An hour has 60 minutes, so what fraction of an hour is 30 minutes?', lines: ['1 h = 60 min', '30 min = ? h'] },
      { t: 'hand', text: 'v = d / t', typed: 'v = d / t' },
      { t: 'typed', text: 't = 1.5 h' },
      { t: 'typed', text: 'v = 72 / 1.5' },
      { t: 'check' },
      {
        t: 'tutor',
        kind: 'step_feedback',
        text: 'Good: the formula and the time in hours are right. Now finish the division and write the unit next to the number.',
        marks: [
          { studentLine: 1, mark: 'check' },
          { studentLine: 2, mark: 'check' },
          { studentLine: 3, mark: 'circle', note: 'unit?' },
        ],
      },
    ],
  },
  {
    id: 'demo-s-chem-1',
    classId: 'demo-chemistry-1',
    packId: 'chem-hw-balance-1',
    exerciseId: 'chem-ex1',
    daysAgo: 3,
    hour: 18,
    steps: [
      { t: 'typed', text: 'H₂ + O₂ → H₂O' },
      { t: 'typed', text: 'left: H 2, O 2   right: H 2, O 1' },
      { t: 'typed', text: 'H₂ + O₂ → H₂O₂' },
      { t: 'check' },
      {
        t: 'tutor',
        kind: 'step_feedback',
        text: 'Your count is right. But H₂O₂ is a different substance: you may only put numbers in front of the molecules. Which molecule could you double?',
        marks: [
          { studentLine: 2, mark: 'check' },
          { studentLine: 3, mark: 'strike', note: 'new substance' },
        ],
      },
      { t: 'hand', text: '2H2O', typed: 'H₂ + O₂ → 2H₂O' },
    ],
  },
  {
    id: 'demo-s-geo-rev',
    classId: 'demo-geometry-1',
    packId: 'geo-course-right',
    daysAgo: 4,
    hour: 16,
    steps: [{ t: 'ask', text: 'Show me Pythagoras on paper' }, { t: 'pack' }, { t: 'hand', text: '6² + 8² = c²', typed: '6² + 8² = c²' }, { t: 'hand', text: '36 + 64 = 100', typed: '36 + 64 = 100' }, { t: 'hand', text: 'c = 10', typed: 'c = 10' }],
  },
  {
    id: 'demo-s-algo-1',
    classId: 'demo-algorithms',
    packId: 'algo-hw-complexity-1',
    exerciseId: 'algo-ex1',
    daysAgo: 5,
    hour: 21,
    steps: [
      { t: 'ask', text: 'How do I count the steps of a loop?' },
      { t: 'tutor', kind: 'hint', level: 1, text: 'Count how many times the loop body runs when the list has n items. Does that number grow with n?', lines: ['for each item → body runs once', 'n items → ? runs'] },
      { t: 'typed', text: 'the body runs n times' },
    ],
  },
  {
    id: 'demo-s-phy-2',
    classId: 'demo-physics-1',
    packId: 'phy-hw-motion-1',
    exerciseId: 'phy-ex2',
    daysAgo: 6,
    hour: 18,
    steps: [
      { t: 'hand', text: 'F = m a', typed: 'F = m × a' },
      { t: 'ask', text: 'How do I get a alone?' },
      { t: 'tutor', kind: 'hint', level: 2, text: 'You want a alone. In F = m × a, what do you do to both sides to remove the m?', lines: ['F = m × a', '÷ m on both sides'] },
      { t: 'typed', text: 'a = F / m' },
      { t: 'typed', text: 'a = 10 / 4' },
    ],
  },
];

const DAY = 86_400_000;

function buildChat(c: Chat, pack: PackDoc, now: number): SessionRecord {
  const isA = pack.kind === 'assignment';
  const exercise = isA ? (pack as AssignmentPackDoc).content.exercises.find((e) => e.id === c.exerciseId) : undefined;
  const key = isA ? c.exerciseId! : 'course';
  const start = new Date(now - c.daysAgo * DAY);
  start.setHours(c.hour, 12, 0, 0);
  let ts = start.getTime();
  const messages: ChatMessage[] = [];
  const entries: BoardEntry[] = [];
  const strokes: InkStroke[] = [];
  const typed: Record<string, string> = {};
  const revealed: Record<string, number> = {};
  let row = 0;
  let n = 0;
  const page = (): BoardPage => ({ id: key, name: isA ? `Exercise ${Number(c.exerciseId!.replace(/\D/g, '')) || 1}` : 'Notes', exerciseId: c.exerciseId, entries, strokes, typed });
  const addTutor = (reply: TutorReply, extra: Partial<ChatMessage> = {}) => {
    const id = `${c.id}-m${++n}`;
    messages.push({ id, role: 'tutor', ts, text: reply.message, reply, source: 'on_device', ms: 1800, exerciseId: c.exerciseId, pageId: key, ...extra });
    const steps = tutorSteps(reply.sheet);
    if (steps) {
      revealed[id] = steps;
      row += steps + (reply.sheet?.figure ? 3 : 0);
    }
  };
  for (const s of c.steps) {
    ts += 45_000 + (n % 3) * 20_000;
    if (s.t === 'pack') {
      const seed = packBoardFor(pack, exercise, isA ? 'assignment' : 'revision');
      if (seed) addTutor(seed.reply, { source: 'pack', action: 'paper' });
    } else if (s.t === 'ask') {
      messages.push({ id: `${c.id}-m${++n}`, role: 'student', ts, text: s.text, action: 'ask', exerciseId: c.exerciseId });
    } else if (s.t === 'typed') {
      entries.push({ id: `${c.id}-e${++n}`, text: s.text, ts });
      row++;
    } else if (s.t === 'hand') {
      const ink = handwrite(s.text, row, 34, ts);
      strokes.push(...ink);
      row++;
      if (s.typed) {
        const line = studentLines(page()).find((l) => l.kind === 'band' && l.band.strokeIds.includes(ink[0].id));
        if (line) typed[line.id] = s.typed;
      }
    } else if (s.t === 'extra') {
      strokes.push(...s.make(row - 1, ts));
    } else if (s.t === 'check') {
      messages.push({ id: `${c.id}-m${++n}`, role: 'student', ts, text: 'Check my work', action: 'check', exerciseId: c.exerciseId, workSnapshot: workText(studentLines(page())) });
    } else {
      const reply: TutorReply = {
        kind: s.kind,
        message: s.text,
        hintLevel: s.level,
        sources: [],
        confidence: 0.8,
        sheet: s.lines || s.marks ? { title: exercise?.title ?? pack.title, lines: (s.lines ?? []).map((text) => ({ text, kind: 'write' as const })), annotations: s.marks } : undefined,
      };
      const prev = messages[messages.length - 1];
      addTutor(reply, { action: prev?.action ?? 'ask', workSnapshot: prev?.action === 'check' ? prev.workSnapshot : undefined });
    }
  }
  const pg = page();
  return {
    id: c.id,
    classId: c.classId,
    packId: c.packId,
    startedAt: start.getTime(),
    updatedAt: ts,
    finishedAt: ts + 60_000,
    currentExerciseId: c.exerciseId,
    work: { [key]: workText(studentLines(pg)) },
    progress: c.exerciseId ? { [c.exerciseId]: { shownLevel: messages.filter((m) => m.reply?.kind === 'hint' && m.source !== 'pack').length, attemptedSinceLastHint: true, workAtLastHint: '' } } : {},
    messages,
    outgoing: [],
    revealed,
    pages: [{ ...pg, createdAt: start.getTime() }],
  };
}

/** Builds the seeded chats (exported for tests). */
export function demoChats(now = Date.now()): SessionRecord[] {
  return CHATS.flatMap((c) => {
    const pack = DEMO_CLASSES.find((d) => d.class.id === c.classId)?.packs.find((p) => p.id === c.packId);
    return pack ? [buildChat(c, pack, now)] : [];
  });
}

/** The order of the courses in the sidebar. */
const ORDER = ['demo-algebra-1', 'demo-geometry-1', 'demo-physics-1', 'demo-algorithms', 'demo-chemistry-1'];

/**
 * The demo seed version. Bump it when the seeded courses or chats change: a browser that
 * opened the demo with an older version gets what is missing on its next visit (A1).
 */
export const DEMO_SEED_VERSION = 2;

/**
 * Puts the demo student in the five demo classes and adds the past chats. It runs when the
 * stored seed version is older than DEMO_SEED_VERSION, and only adds what is missing: a class
 * or a chat the student already has (and so everything they wrote) is never touched. A
 * student who reset their data gets the demo again on the next /demo.
 */
export async function seedDemoStudent(now = Date.now()): Promise<{ classes: number; chats: number }> {
  const stored = (await db.meta.get('demoSeed'))?.value;
  if (typeof stored === 'number' && stored >= DEMO_SEED_VERSION) return { classes: 0, chats: 0 };
  const base = now - 8 * DAY;
  return db.transaction('rw', db.classes, db.sessions, db.meta, async () => {
    const have = new Set((await db.classes.toArray()).map((c) => c.id));
    const classes: JoinedClass[] = ORDER.flatMap((id, i) => {
      const d = DEMO_CLASSES.find((x) => x.class.id === id);
      if (!d || have.has(id)) return [];
      return [{ id, cls: d.class, packs: d.packs, source: 'demo' as const, joinedAt: base + i * 1000 }];
    });
    await db.classes.bulkAdd(classes);
    const chats = demoChats(now);
    const there = new Set((await db.sessions.bulkGet(chats.map((c) => c.id))).filter(Boolean).map((c) => c!.id));
    const missing = chats.filter((c) => !there.has(c.id));
    await db.sessions.bulkAdd(missing);
    await db.meta.put({ key: 'demoSeed', value: DEMO_SEED_VERSION });
    return { classes: classes.length, chats: missing.length };
  });
}

/** True when this device holds a demo class (so the seed may be brought up to date). */
export function isDemoClass(c: JoinedClass): boolean {
  return c.source === 'demo' || c.id.startsWith('demo-') || ['DEMO42', 'GEO305'].includes(c.cls.code);
}
