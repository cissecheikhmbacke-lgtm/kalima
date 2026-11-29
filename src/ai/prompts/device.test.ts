// The on-device prompt and schemas: extract numbers instead of ids, a small schema per
// action, and a prompt that stays under ~1,200 tokens.
import { describe, expect, it } from 'vitest';
import { composeDevicePrompt, deviceSchema, DeviceReplySchema, MAX_DEVICE_PROMPT_CHARS, NEXT_MOVE_RULE, toTutorReply } from './device';
import { demoByCode } from '../../demo';
import { collectItems, retrieve, type PackItem } from '../../domain/retrieval';
import type { AssignmentPack, CoursePack } from '../../domain/schemas';

const demo = demoByCode('DEMO42')!;
const course = demo.packs.find((p) => p.kind === 'course')!.content as CoursePack;
const assignment = demo.packs.find((p) => p.kind === 'assignment')!.content as AssignmentPack;
const ex1 = assignment.exercises[0];
const pool = collectItems({ courses: [course], assignment, exercise: ex1, unlockedHintLevel: 3 });
const items: PackItem[] = retrieve(`how do I start ${ex1.statement}`, pool, 3);

const parse = (o: unknown) => DeviceReplySchema.parse(o);

describe('sourceIndex → pack id (2a)', () => {
  it('a valid index becomes the id of that extract', () => {
    const r = toTutorReply(parse({ kind: 'recall', message: 'Remember…', sourceIndex: 2, confidence: 0.9 }), items);
    expect(r.sources).toEqual([items[1].id]);
  });

  it('a missing, zero, out-of-range or non-integer index falls back to the FIRST extract (not out_of_scope)', () => {
    for (const sourceIndex of [undefined, 0, 9, -1, 1.5]) {
      const r = toTutorReply(parse({ kind: 'question', message: 'Which operation?', sourceIndex, confidence: 0.9 }), items);
      expect(r.kind).toBe('question');
      expect(r.sources).toEqual([items[0].id]);
    }
  });

  it('out_of_scope only when the model chose it', () => {
    const r = toTutorReply(parse({ kind: 'out_of_scope', message: 'Not in the course.', sourceIndex: 1, confidence: 0.5 }), items);
    expect(r.kind).toBe('out_of_scope');
    expect(r.sources).toEqual([]);
  });

  it('check: annotations become the sheet on the student lines; a cited known mistake becomes misconceptionId', () => {
    const mistake = pool.find((i) => i.kind === 'exerciseMisconception')!;
    const r = toTutorReply(
      parse({
        kind: 'step_feedback',
        message: 'Look at line 2.',
        sourceIndex: 1,
        confidence: 0.8,
        annotations: [{ studentLine: 2, mark: 'circle', note: 'a note that is a bit too long for the sheet margin, really far too long' }],
        missingStepAfterLine: 1,
      }),
      [mistake],
    );
    expect(r.sheet?.annotations?.[0]).toMatchObject({ studentLine: 2, mark: 'circle' });
    expect(r.sheet!.annotations![0].note!.length).toBeLessThanOrEqual(80); // clipped, not rejected
    expect(r.misconceptionId).toBe(mistake.id);
    expect(r.missingStepAfterLine).toBe(1);
  });
});

describe('one small schema per action (2b)', () => {
  const keys = (s: Record<string, unknown>) => Object.keys((s as { properties: object }).properties).sort();
  it('ask and hint: kind, message, sourceIndex, confidence', () => {
    expect(keys(deviceSchema('assignment', 'ask'))).toEqual(['confidence', 'kind', 'message', 'sourceIndex']);
    expect(keys(deviceSchema('assignment', 'hint'))).toEqual(['confidence', 'kind', 'message', 'sourceIndex']);
  });
  it('check: + annotations and missingStepAfterLine; paper: + sheet', () => {
    expect(keys(deviceSchema('assignment', 'check'))).toEqual(['annotations', 'confidence', 'kind', 'message', 'missingStepAfterLine', 'sourceIndex']);
    expect(keys(deviceSchema('revision', 'paper'))).toEqual(['confidence', 'kind', 'message', 'sheet', 'sourceIndex']);
  });
  it('no "sources" (ids) anywhere on device', () => {
    for (const a of ['ask', 'hint', 'check', 'paper'] as const) expect(JSON.stringify(deviceSchema('assignment', a))).not.toContain('"sources"');
  });
});

describe('device prompt (2c)', () => {
  const longHistory = Array.from({ length: 10 }, (_, i) => ({ role: (i % 2 ? 'tutor' : 'student') as 'tutor' | 'student', text: `message ${i} `.repeat(40) }));
  const longWork = Array.from({ length: 30 }, (_, i) => `${i}x + ${i} = ${i * 3}`).join('\n');
  const prompt = (action: 'ask' | 'hint' | 'check' | 'paper', over = {}) =>
    composeDevicePrompt({
      mode: 'assignment',
      action,
      teacherName: 'Ms. Diallo',
      voiceRules: ['Show every step on its own line'],
      exercise: ex1,
      items,
      history: longHistory,
      message: 'How do I start? '.repeat(40),
      work: longWork,
      hintLevel: 1,
      hintText: ex1.hints[0].text,
      ...over,
    });

  it('stays under ~1,200 tokens even with long work, history and message', () => {
    for (const a of ['ask', 'hint', 'check', 'paper'] as const) expect(prompt(a).length).toBeLessThanOrEqual(MAX_DEVICE_PROMPT_CHARS);
  });
  it('numbers the extracts, keeps the last 2 exchanges only, and has the next-move rule', () => {
    const p = prompt('ask', { history: longHistory.map((h) => ({ ...h, text: h.text.slice(0, 20) })), work: '3x + 5 = 20' });
    expect(p).toContain('[1] ');
    expect(p).toContain(`[${items.length}] `);
    expect(p).not.toMatch(/\[[a-z]+-/); // no ids like [n-inverse]
    expect(p).toContain(NEXT_MOVE_RULE);
    expect(p.match(/^(Student|Tutor): /gm)).toHaveLength(4);
    const rules = p.split('RULES:\n')[1].split('\n\n')[0].split('\n');
    expect(rules.length).toBeLessThanOrEqual(6);
  });
});
