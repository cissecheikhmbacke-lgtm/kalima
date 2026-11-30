/*
  schemas.ts: the shapes of everything Kalima stores or receives from a model, as zod
  schemas (spec sections 4.4 and 6). zod validates at runtime: a model can return
  anything, so nothing it says is trusted until it passes these checks.
  TypeScript types are inferred from the schemas, so there is one source of truth.
*/
import { z } from 'zod';
import { FIGURE_JSON_SCHEMA, FigureSchema } from './figure';

const id = z.string().min(1).max(80);

/**
 * A worked board the teacher wrote in the pack: a drawing and a few lines, shown line by
 * line when the student opens the exercise (or the notion in revision). The demo uses it so
 * the board draws the figure even when no model is available.
 */
export const PackBoardSchema = z.object({
  title: z.string().min(1).max(80),
  message: z.string().min(1).max(400),
  figure: FigureSchema.optional(),
  lines: z.array(z.string().min(1).max(120)).max(8),
});
const keywords = z.array(z.string().min(1).max(40)).max(20);

// ---------- Course pack ----------
export const NotionSchema = z.object({
  id,
  title: z.string().min(1),
  summary: z.string().min(1),
  keyPoints: z.array(z.string()).max(8),
  example: z.string().optional(),
  keywords,
  board: PackBoardSchema.optional(),
});
export const PrerequisiteSchema = z.object({
  id,
  title: z.string().min(1),
  content: z.string().min(1),
  fromTopic: z.string().min(1),
  keywords,
});
export const FalseClaimSchema = z.object({
  id,
  claim: z.string().min(1),
  counterexample: z.string().min(1),
  why: z.string().min(1),
  keywords,
});
export const CourseMisconceptionSchema = z.object({
  id,
  description: z.string().min(1),
  hint: z.string().min(1),
  keywords,
});
export const QuizQuestionSchema = z
  .object({
    id,
    question: z.string().min(1),
    choices: z.array(z.string().min(1)).min(2).max(6),
    correctIndex: z.number().int().min(0),
    explanation: z.string().min(1),
  })
  .refine((q) => q.correctIndex < q.choices.length, { message: 'correctIndex out of range' });

export const CoursePackSchema = z.object({
  notions: z.array(NotionSchema).min(1).max(12),
  prerequisites: z.array(PrerequisiteSchema).max(10),
  falseClaims: z.array(FalseClaimSchema).max(10),
  misconceptions: z.array(CourseMisconceptionSchema).max(12),
  quiz: z.array(QuizQuestionSchema).max(10),
});

// ---------- Assignment pack ----------
const HintSchema = <L extends 1 | 2 | 3>(level: L) =>
  z.object({ level: z.literal(level), text: z.string().min(1) });

export const ExerciseMisconceptionSchema = z.object({
  id,
  pattern: z.string().min(1),
  targetedHint: z.string().min(1),
  keywords,
});
export const ExerciseSchema = z.object({
  id,
  title: z.string().min(1),
  statement: z.string().min(1),
  methodSkeleton: z.array(z.string().min(1)).min(1).max(10),
  hints: z.tuple([HintSchema(1), HintSchema(2), HintSchema(3)]),
  misconceptions: z.array(ExerciseMisconceptionSchema).max(6),
  keywords,
  board: PackBoardSchema.optional(),
});
export const AssignmentPackSchema = z.object({
  exercises: z.array(ExerciseSchema).min(1).max(12),
  prerequisites: z.array(PrerequisiteSchema).max(10),
  falseClaims: z.array(FalseClaimSchema).max(10),
});

// ---------- Policy ----------
export const PolicySchema = z.object({
  inference: z.enum(['strict_on_device', 'prefer_on_device']),
  maxHintsPerExercise: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  allowRecalls: z.boolean(),
  teacherVoiceRules: z.array(z.string().min(1).max(160)).max(8),
  /** A8: dictation into the board during assignments. Off unless the teacher turns it on. */
  dictationInAssignments: z.boolean().optional(),
});

// ---------- Stored pack documents ----------
const PackBase = {
  id,
  title: z.string().min(1).max(120),
  status: z.enum(['draft', 'published']),
  policy: PolicySchema,
  version: z.number().int().min(1),
  updatedAt: z.number(),
};
export const CoursePackDocSchema = z.object({
  ...PackBase,
  kind: z.literal('course'),
  content: CoursePackSchema,
  /** The teacher's course document as a PDF (a URL), shown in the Document panel (A6). */
  sourcePdf: z.string().max(500).optional(),
});
export const AssignmentPackDocSchema = z.object({
  ...PackBase,
  kind: z.literal('assignment'),
  content: AssignmentPackSchema,
});
export const PackDocSchema = z.discriminatedUnion('kind', [CoursePackDocSchema, AssignmentPackDocSchema]);

export const ClassDocSchema = z.object({
  id,
  name: z.string().min(1).max(80),
  level: z.enum(['school', 'university']),
  teacherUid: z.string(),
  teacherName: z.string().min(1).max(60),
  code: z.string().length(6),
  createdAt: z.number(),
});

// ---------- Tutor reply (spec 4.4) ----------
export const TUTOR_KINDS = [
  'hint',
  'recall',
  'question',
  'counterexample',
  'step_feedback',
  'explanation',
  'refusal',
  'out_of_scope',
] as const;

export const SheetSchema = z.object({
  title: z.string().max(80),
  lines: z
    .array(z.object({ text: z.string().max(120), kind: z.enum(['write', 'note']) }))
    .max(12),
  annotations: z
    .array(
      z.object({
        studentLine: z.number().int().min(1),
        mark: z.enum(['circle', 'strike', 'check', 'gap']),
        note: z.string().max(80).optional(),
      }),
    )
    .max(8)
    .optional(),
  /** A small drawing made before the lines (domain/figure.ts), e.g. the triangle of an exercise. */
  figure: FigureSchema.optional(),
});

export const TutorReplySchema = z.object({
  kind: z.enum(TUTOR_KINDS),
  message: z.string().min(1).max(1200),
  hintLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  sources: z.array(z.string()).max(8).default([]),
  misconceptionId: z.string().optional(),
  missingStepAfterLine: z.number().int().min(1).optional(),
  sheet: SheetSchema.optional(),
  confidence: z.number().min(0).max(1).default(0.7),
  /** A short general study answer, not from the course (N8): set by the app, never by the model. */
  general: z.boolean().optional(),
});

export type Notion = z.infer<typeof NotionSchema>;
export type PackBoard = z.infer<typeof PackBoardSchema>;
export type Prerequisite = z.infer<typeof PrerequisiteSchema>;
export type FalseClaim = z.infer<typeof FalseClaimSchema>;
export type CourseMisconception = z.infer<typeof CourseMisconceptionSchema>;
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;
export type CoursePack = z.infer<typeof CoursePackSchema>;
export type Exercise = z.infer<typeof ExerciseSchema>;
export type AssignmentPack = z.infer<typeof AssignmentPackSchema>;
export type Policy = z.infer<typeof PolicySchema>;
export type CoursePackDoc = z.infer<typeof CoursePackDocSchema>;
export type AssignmentPackDoc = z.infer<typeof AssignmentPackDocSchema>;
export type PackDoc = z.infer<typeof PackDocSchema>;
export type ClassDoc = z.infer<typeof ClassDocSchema>;
export type TutorKind = (typeof TUTOR_KINDS)[number];
export type Sheet = z.infer<typeof SheetSchema>;
export type TutorReply = z.infer<typeof TutorReplySchema>;

export const DEFAULT_POLICY: Policy = {
  inference: 'prefer_on_device',
  maxHintsPerExercise: 3,
  allowRecalls: true,
  teacherVoiceRules: [],
};

/**
 * JSON Schema of TutorReply, sent to the model as the response constraint.
 * The same object is used for the cloud (`responseJsonSchema`) and for Gemini Nano
 * (`promptOptions.responseConstraint`), so both paths produce the same shape. It is
 * deliberately simple (no $ref, no oneOf) because on-device constrained decoding
 * supports a smaller subset of JSON Schema.
 */
export const TUTOR_REPLY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: [...TUTOR_KINDS] },
    message: { type: 'string' },
    hintLevel: { type: 'integer', enum: [1, 2, 3] },
    sources: { type: 'array', items: { type: 'string' } },
    misconceptionId: { type: 'string' },
    missingStepAfterLine: { type: 'integer' },
    sheet: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              kind: { type: 'string', enum: ['write', 'note'] },
            },
            required: ['text', 'kind'],
          },
        },
        annotations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              studentLine: { type: 'integer' },
              mark: { type: 'string', enum: ['circle', 'strike', 'check', 'gap'] },
              note: { type: 'string' },
            },
            required: ['studentLine', 'mark'],
          },
        },
        figure: FIGURE_JSON_SCHEMA,
      },
      required: ['title', 'lines'],
    },
    confidence: { type: 'number' },
  },
  required: ['kind', 'message', 'sources', 'confidence'],
} as const;

export const GUARD_JSON_SCHEMA = {
  type: 'object',
  properties: { leak: { type: 'boolean' } },
  required: ['leak'],
} as const;
export const GuardSchema = z.object({ leak: z.boolean() });
