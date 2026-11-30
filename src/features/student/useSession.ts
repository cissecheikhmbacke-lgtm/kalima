/*
  useSession.ts: the state of one student session, saved in IndexedDB as it changes.

  It also owns the two things that leave the device, so they are counted in one place:
    - anonymous events (hint used, mistake spotted...) queued in the outbox, and
    - cloud AI calls (only when inference really ran in the cloud).
  Both are added to `outgoing`, which feeds the privacy counter (spec 4.6).
*/
import { useCallback, useEffect, useRef, useState } from 'react';
import { db, type ChatMessage, type SessionRecord } from '../../data/db';
import { enqueue } from '../../data/sync';
import { randomId } from '../../data/remote';
import { jsonBytes, type OutgoingItem } from '../../domain/privacy';
import type { CallLog } from '../../ai/tutor';
import { cloudCallItems, eventItem } from './ledger';

export type EventType =
  | 'session_start'
  | 'session_finish'
  | 'hint_used'
  | 'check_work'
  | 'misconception'
  | 'counterexample'
  | 'refusal'
  | 'out_of_scope'
  | 'guard_blocked'
  | 'question_sent'
  | 'paper_shown';

/**
 * @param sessionId open this saved chat (from Recents) instead of the latest unfinished one
 * @param fresh     a token from "New chat": when set, a new empty chat is started
 */
export function useSession(classId: string | undefined, packId: string | undefined, sessionId?: string | null, fresh?: string | null) {
  const [rec, setRec] = useState<SessionRecord | null>(null);
  const recRef = useRef<SessionRecord | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!classId || !packId) return;
    let alive = true;
    void (async () => {
      const picked = sessionId ? await db.sessions.get(sessionId) : undefined;
      const existing =
        picked && picked.classId === classId && picked.packId === packId
          ? picked
          : fresh
            ? undefined
            : await db.sessions
                .where('packId')
                .equals(packId)
                .filter((s) => !s.finishedAt && s.classId === classId)
                .sortBy('updatedAt')
                .then((list) => list[list.length - 1]); // the chat the student used last
      const r: SessionRecord =
        existing ??
        ({
          id: randomId('s-'),
          classId,
          packId,
          startedAt: Date.now(),
          updatedAt: Date.now(),
          work: {},
          progress: {},
          messages: [],
          outgoing: [],
        } satisfies SessionRecord);
      if (!existing) await db.sessions.put(r);
      if (!alive) return;
      recRef.current = r;
      setRec(r);
      if (!existing) logEventFor(r, 'session_start', {});
    })();
    return () => {
      alive = false;
    };
  }, [classId, packId, sessionId, fresh]);

  /** Updates the session and saves it (debounced) to IndexedDB. */
  const update = useCallback((fn: (r: SessionRecord) => SessionRecord) => {
    const cur = recRef.current;
    if (!cur) return;
    const next = { ...fn(cur), updatedAt: Date.now() };
    recRef.current = next;
    setRec(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      void db.sessions.put(next);
    }, 300);
  }, []);

  // A save still waiting when the page is closed, reloaded or left is written at once, so the
  // last stroke or tab change is never lost.
  useEffect(() => {
    const flush = () => {
      if (saveTimer.current === undefined || !recRef.current) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      void db.sessions.put(recRef.current);
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, []);

  function pushOutgoing(item: OutgoingItem) {
    update((r) => ({ ...r, outgoing: [...r.outgoing, item] }));
  }

  function logEventFor(
    r: SessionRecord,
    type: EventType,
    extra: { exerciseId?: string; level?: number; misconceptionId?: string },
  ) {
    const payload = { packId: r.packId, ...extra, type, ts: Date.now(), session: r.id };
    void enqueue(r.classId, 'events', payload);
    const item = eventItem(payload);
    const cur = recRef.current;
    if (cur) {
      const next = { ...cur, outgoing: [...cur.outgoing, item] };
      recRef.current = next;
      setRec(next);
      void db.sessions.put(next);
    }
  }

  const logEvent = useCallback(
    (type: EventType, extra: { exerciseId?: string; level?: number; misconceptionId?: string } = {}) => {
      if (recRef.current) logEventFor(recRef.current, type, extra);
    },
     
    [],
  );

  /** Adds cloud AI calls to the privacy ledger. On-device calls send nothing. */
  const recordCalls = useCallback(
    (calls: CallLog[], deviceState: string) => {
      for (const item of cloudCallItems(calls, deviceState)) pushOutgoing(item);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Queues a question the student chose to send to the teacher. */
  const sendQuestion = useCallback(
    (text: string, exerciseId?: string) => {
      const r = recRef.current;
      if (!r) return;
      const payload = { packId: r.packId, exerciseId, text: text.slice(0, 500), ts: Date.now() };
      void enqueue(r.classId, 'questions', payload);
      pushOutgoing({ ts: payload.ts, type: 'question', bytes: jsonBytes(payload), reason: 'Question you sent to your teacher' });
      logEventFor(r, 'question_sent', { exerciseId });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const recordQuizResult = useCallback(
    (quizId: string, score: number, max: number) => {
      const r = recRef.current;
      if (!r) return;
      const payload = { packId: r.packId, quizId, score, max, ts: Date.now() };
      void enqueue(r.classId, 'quizResults', payload);
      pushOutgoing({ ts: payload.ts, type: 'quiz_result', bytes: jsonBytes(payload), reason: 'Anonymous quiz score' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const addMessage = useCallback(
    (m: Omit<ChatMessage, 'id' | 'ts'>) => {
      const msg: ChatMessage = { ...m, id: randomId('m-'), ts: Date.now() };
      update((r) => ({ ...r, messages: [...r.messages, msg] }));
      return msg;
    },
    [update],
  );

  const patchMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) => {
      update((r) => ({ ...r, messages: r.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
    },
    [update],
  );

  /** Starts a fresh session (after finishing). */
  const restart = useCallback(async () => {
    const cur = recRef.current;
    if (!cur) return;
    const r: SessionRecord = {
      id: randomId('s-'),
      classId: cur.classId,
      packId: cur.packId,
      startedAt: Date.now(),
      updatedAt: Date.now(),
      work: {},
      progress: {},
      messages: [],
      outgoing: [],
    };
    await db.sessions.put(r);
    recRef.current = r;
    setRec(r);
    logEventFor(r, 'session_start', {});
  }, []);

  return { rec, update, logEvent, recordCalls, sendQuestion, recordQuizResult, addMessage, patchMessage, restart };
}
