/*
  courseDoc.ts: the course material of the current exercise as a document (A6).

  The Document panel reads the class's own material, nothing else: the statement of the
  exercise, then the course pack (one page per notion, then the prerequisites and the
  common mistakes), and a PDF when the teacher's pack has one. Every block keeps the id of
  what it comes from (a notion, a prerequisite...), the same ids a tutor reply lists in
  `sources`, so the "From the course" chip opens the document at that passage.
  The method skeleton and the hints are never in the document: it must not give answers.
*/
import type { AssignmentPackDoc, PackDoc } from '../../../domain/schemas';

export type DocBlock = { id: string; kind: 'h' | 'p' | 'li' | 'ex' | 'code'; text: string; source?: string };
export type DocPage = { id: string; title: string; blocks: DocBlock[] };
export type CourseDoc = { title: string; pages: DocPage[]; pdf?: { url: string; title: string } };
export type DocHit = { page: number; block: string; start: number };

type Exercise = AssignmentPackDoc['content']['exercises'][number];

export function buildCourseDoc(packs: PackDoc[], exercise?: Exercise, className = 'Course'): CourseDoc {
  const pages: DocPage[] = [];
  if (exercise) {
    const parts = exercise.statement.split(/\n\n/);
    pages.push({
      id: `statement:${exercise.id}`,
      title: exercise.title,
      blocks: [
        { id: `statement:${exercise.id}:h`, kind: 'h', text: exercise.title, source: `statement:${exercise.id}` },
        ...parts.map((t, i) => ({ id: `statement:${exercise.id}:${i}`, kind: (/\n\s{2,}|^\s*(for|while|i =|count =)/m.test(t) ? 'code' : 'p') as DocBlock['kind'], text: t, source: `statement:${exercise.id}` })),
      ],
    });
  }
  let pdf: CourseDoc['pdf'];
  for (const p of packs) {
    if (p.kind !== 'course') continue;
    if (p.sourcePdf && !pdf) pdf = { url: p.sourcePdf, title: p.title };
    const c = p.content;
    for (const n of c.notions) {
      pages.push({
        id: n.id,
        title: n.title,
        blocks: [
          { id: `${n.id}:h`, kind: 'h', text: n.title, source: n.id },
          { id: `${n.id}:s`, kind: 'p', text: n.summary, source: n.id },
          ...n.keyPoints.map((k, i) => ({ id: `${n.id}:k${i}`, kind: 'li' as const, text: k, source: n.id })),
          ...(n.example ? [{ id: `${n.id}:x`, kind: 'ex' as const, text: n.example, source: n.id }] : []),
        ],
      });
    }
    if (c.prerequisites.length)
      pages.push({
        id: `${p.id}:prereq`,
        title: 'What you need first',
        blocks: [
          { id: `${p.id}:prereq:h`, kind: 'h', text: 'What you need first' },
          ...c.prerequisites.flatMap((r) => [
            { id: `${r.id}:t`, kind: 'p' as const, text: `${r.title}. ${r.content}`, source: r.id },
          ]),
        ],
      });
    if (c.falseClaims.length || c.misconceptions.length)
      pages.push({
        id: `${p.id}:mistakes`,
        title: 'Common mistakes',
        blocks: [
          { id: `${p.id}:mistakes:h`, kind: 'h', text: 'Common mistakes' },
          ...c.falseClaims.map((f) => ({ id: `${f.id}:t`, kind: 'li' as const, text: `“${f.claim}” is false: ${f.counterexample}. ${f.why}`, source: f.id })),
          ...c.misconceptions.map((m) => ({ id: `${m.id}:t`, kind: 'li' as const, text: m.description, source: m.id })),
        ],
      });
  }
  const course = packs.find((p) => p.kind === 'course');
  return { title: course ? `${className} · ${course.title}` : className, pages, pdf };
}

/** Where a source (a notion id, a prerequisite id, `statement:<exerciseId>`) is in the document. */
export function findSource(doc: CourseDoc, source: string): { page: number; blocks: string[] } | null {
  for (let i = 0; i < doc.pages.length; i++) {
    const blocks = doc.pages[i].blocks.filter((b) => b.source === source && b.kind !== 'h').map((b) => b.id);
    if (blocks.length) return { page: i, blocks };
  }
  return null;
}

/** Every match of `q` (case and accents ignored), in reading order. */
export function searchDoc(doc: CourseDoc, q: string): DocHit[] {
  const needle = fold(q.trim());
  if (needle.length < 2) return [];
  const hits: DocHit[] = [];
  doc.pages.forEach((pg, page) =>
    pg.blocks.forEach((b) => {
      const hay = fold(b.text);
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) hits.push({ page, block: b.id, start: at });
    }),
  );
  return hits;
}

/** Lower case without accents, same length as the input (so match offsets stay right). */
export function fold(s: string): string {
  return [...s].map((c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()[0] ?? c).join('');
}

/** True when the class has course material to read next to an exercise. */
export const hasCourseDoc = (packs: PackDoc[]) => packs.some((p) => p.kind === 'course');
