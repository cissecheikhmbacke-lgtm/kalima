/*
  db.ts: the local database (IndexedDB through Dexie).

  Why a local database: a student joins once while online, then everything the tutor
  needs (the packs) lives on the device. Sessions are saved locally too, and anything that
  must reach the teacher (anonymous events, questions, quiz results) waits in an "outbox"
  until the network is back.
*/
import Dexie, { type Table } from 'dexie';
import type { ClassDoc, PackDoc, TutorReply } from '../domain/schemas';
import type { HintProgress } from '../domain/effortGate';
import type { OutgoingItem } from '../domain/privacy';

export type JoinedClass = {
  id: string; // classId
  cls: ClassDoc;
  packs: PackDoc[];
  joinedAt: number;
  /** Where the packs came from: Firestore, or the demo bundle when Firestore was unreachable. */
  source: 'firestore' | 'demo';
};

export type ChatMessage = {
  id: string;
  role: 'student' | 'tutor';
  ts: number;
  text: string;
  /** What the student asked for: a free question, a hint, a check of their work, a sheet. */
  action?: 'ask' | 'hint' | 'check' | 'paper';
  exerciseId?: string;
  reply?: TutorReply;
  /** fallback = the teacher's own hint; pack = a worked board written by the teacher in the pack. */
  source?: 'on_device' | 'in_cloud' | 'fallback' | 'pack';
  /** Why the reply came from `source` when it is unexpected, e.g. "Device model too slow, used the cloud". */
  sourceReason?: string;
  /** A line shown above the reply, e.g. the strict-mode timeout notice. */
  notice?: string;
  ms?: number;
  offerSendToTeacher?: boolean;
  sentToTeacher?: boolean;
  /** Student lines the reply refers to (for step feedback on the sheet). */
  workSnapshot?: string;
  guardBlocked?: boolean;
  /** The notebook page the tutor wrote on (its board lines live there). */
  pageId?: string;
  /** Asked from the sheet with the lasso (A7): shown as a small "Asked on the board" item. */
  onBoard?: boolean;
  /** On an error reply: the request to send again from the "Try again" button. */
  retry?: { action: 'ask' | 'hint' | 'check' | 'paper'; text: string; waitMs: number };
};

export type SessionRecord = {
  id: string; // random, also used as the anonymous `session` id in events
  classId: string;
  packId: string;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
  currentExerciseId?: string;
  work: Record<string, string>; // exerciseId → the text of the student's board lines
  progress: Record<string, HintProgress>; // exerciseId → hint progress
  messages: ChatMessage[];
  outgoing: OutgoingItem[];
  solvedAlone?: string[];
  /** The student's lines on the board, per exercise ('course' in revision). `work` keeps their text. */
  board?: Record<string, BoardEntry[]>;
  /** How many steps of each tutor board are shown (line by line), per message id. */
  revealed?: Record<string, number>;
  /** The notebook: one page (tab) per exercise by default, plus pages the student adds. */
  pages?: BoardPage[];
  /** The order of the notebook tabs once the student added or moved one (page ids). */
  pageOrder?: string[];
};

/** A handwritten line on the board: the student's strokes, cropped to 1-4 rows. */
export type InkLine = { paths: string[]; vb: string; rows: number; w: number; typed?: string };
/** One student line on the board: typed text, or handwriting (with its transcription once known). */
export type BoardEntry = { id: string; text?: string; ink?: InkLine; ts?: number };

/** Ink colours are names, drawn with theme tokens, so a page reads well in light and dark. */
export type InkColor = 'ink' | 'blue' | 'red' | 'yellow' | 'green' | 'sky';
/** One stroke of the student's free ink, in page pixels (y = 0 is the top of the paper). */
export type InkStroke = { id: string; pts: [number, number][]; color: InkColor; width: number; tool: 'pen' | 'highlighter'; ts: number };
/**
 * Kalima's reply written on the sheet next to what the student circled (A7): 1 to 3 lines
 * in blue handwriting on the rules from `row`, at `x`, with a bracket to the circled `box`.
 */
export type SheetNote = {
  id: string;
  msgId: string;
  x: number;
  row: number;
  side: 'under' | 'beside';
  lines: string[];
  box: { top: number; bottom: number; left: number; right: number };
  ts: number;
};

/**
 * One page of the notebook. `exerciseId` ties it to an exercise (the tutor writes there);
 * `typed` keeps the text of each handwritten band once read (band id -> text).
 */
export type BoardPage = {
  id: string;
  name: string;
  exerciseId?: string;
  paper?: 'lined' | 'grid' | 'plain';
  entries: BoardEntry[];
  strokes: InkStroke[];
  typed?: Record<string, string>;
  /** Kalima's replies written next to a circled part of the page (A7). */
  notes?: SheetNote[];
  createdAt?: number;
  /** A page the student added ("page"), or the rough "draft" page. Exercise pages have none. */
  kind?: 'page' | 'draft';
};

export type OutboxItem = {
  id?: number;
  classId: string;
  collection: 'events' | 'questions' | 'quizResults';
  payload: Record<string, unknown>;
  createdAt: number;
  attempts: number;
};

/** Small key/value facts about this device's data, e.g. which demo seed version it has. */
export type MetaRow = { key: string; value: number | string };

class KalimaDB extends Dexie {
  classes!: Table<JoinedClass, string>;
  meta!: Table<MetaRow, string>;
  sessions!: Table<SessionRecord, string>;
  outbox!: Table<OutboxItem, number>;
  constructor() {
    super('kalima');
    this.version(1).stores({
      classes: 'id, joinedAt',
      sessions: 'id, classId, packId, updatedAt',
      outbox: '++id, classId, createdAt',
    });
    // v2 (Après-midi A1): a meta table, so the demo seed knows which version this device has.
    this.version(2).stores({ meta: 'key' });
  }
}

export const db = new KalimaDB();
