/*
  StudentHome.tsx: the course page, /learn/:classId (design section 5, screens/course-page.png).

    banner     night card: the course tile, name, teacher, class code, "Start revising".
    left       Assignments (each opens the workspace in Assignment mode) and "Your chats in this
               course" (sessions on this computer, with an Assignment or Revision badge).
    right      "Course documents" (the teacher's packs: open one to work on it) and the teacher's
               rules in plain words (hints only, voice off, cloud allowed or not).

  When the teacher requires the on-device tutor and this computer can't run it, a clear
  banner explains it, as before. "Ready offline" stays: the packs are stored on this computer.
*/
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleCheck, Cpu, FileDown, FileQuestion, FileText, Lock, PencilLine } from 'lucide-react';
import { Button, EmptyState, TypingDots, cx } from '../../ui/components';
import { useJoinedClass } from './useJoined';
import { useDevice } from '../../ai/device';
import { useOpenDevicePanel } from '../../ui/DevicePanel';
import { PageBar, chatTitle, useLive } from '../../app/Shell';
import { courseLook } from '../../ui/courseStyle';
import { db, type JoinedClass, type SessionRecord } from '../../data/db';
import type { PackDoc } from '../../domain/schemas';
import { FEATURES } from '../../ui/features';
import { pagesOfSession, printPages } from '../print/printNotebook';
import './course.css';

export function StudentHome() {
  const { classId } = useParams();
  const { loading, joined } = useJoinedClass(classId);
  const device = useDevice();
  const openPanel = useOpenDevicePanel();
  const sessions = useLive(() => db.sessions.where('classId').equals(classId ?? '').toArray(), [classId], [] as SessionRecord[]);

  if (loading)
    return (
      <main className="page">
        <TypingDots label="Loading your class" />
      </main>
    );
  if (!joined)
    return (
      <main className="page page--narrow">
        <EmptyState
          icon={FileQuestion}
          title="This class isn't on this computer yet"
          text="Join it with the code your teacher gave you."
          action={
            <Link to="/join" className="k-btn k-btn--primary">
              Join a class
            </Link>
          }
        />
      </main>
    );

  const assignments = joined.packs.filter((p) => p.kind === 'assignment');
  const courses = joined.packs.filter((p) => p.kind === 'course');
  const strict = joined.packs.some((p) => p.policy.inference === 'strict_on_device');
  const blocked = strict && device.availability !== 'available' && device.availability !== 'checking';
  const look = courseLook(joined.cls.name);
  const chats = sessions
    .filter((s) => s.messages.some((m) => m.role === 'student') || Object.values(s.board ?? {}).some((b) => b.length) || (s.pages ?? []).some((pg) => pg.entries.length || pg.strokes.length))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8);

  return (
    <main className="course">
      <PageBar title={joined.cls.name} />
      <div className="course__inner">
        <section className="course-banner" aria-label={joined.cls.name}>
          <span className="course-banner__tile" style={{ background: look.hex }} aria-hidden>
            {look.glyph}
          </span>
          <div className="course-banner__text">
            <h1 className="course-banner__title">{joined.cls.name}</h1>
            <p className="course-banner__meta">
              {joined.cls.teacherName} · {joined.packs.length} document{joined.packs.length === 1 ? '' : 's'}
            </p>
          </div>
          <span className="course-banner__status" data-testid="ready-offline">
            <CircleCheck size={14} aria-hidden /> Ready offline
          </span>
          {courses[0] && (
            <Link to={`/learn/${joined.id}/${courses[0].id}`} className="course-banner__cta">
              Start revising
            </Link>
          )}
          <svg className="course-banner__squiggle" viewBox="0 0 220 80" aria-hidden>
            <path d="M4 66 C 30 10, 52 10, 64 52 S 100 92, 118 40 S 160 -6, 178 44 S 206 70, 218 52" />
          </svg>
        </section>

        {blocked && (
          <div className="strict-block">
            <div className="strict-block__icon" aria-hidden>
              <Lock size={20} />
            </div>
            <div className="grow">
              <strong>Your teacher requires the on-device tutor. This device can&apos;t run it yet.</strong>
              <p className="small muted" style={{ marginTop: 4 }}>
                {joined.cls.teacherName} chose to keep all tutoring on students&apos; computers: nothing you write is sent to the cloud.{' '}
                {device.availability === 'downloadable' || device.availability === 'downloading'
                  ? 'You can install the on-device tutor from the device panel.'
                  : 'This browser can not run the on-device tutor. You can still read the course and take the quiz, or use Chrome on a computer.'}
              </p>
            </div>
            <Button variant="secondary" icon={Cpu} onClick={openPanel}>
              Device panel
            </Button>
          </div>
        )}

        <div className="course__cols">
          <div className="course__col">
            <h2 className="course__h2">Assignments</h2>
            {assignments.length ? (
              <div className="c-card">
                {assignments.map((p) => (
                  <AssignmentRow key={p.id} classId={joined.id} pack={p} locked={blocked && p.policy.inference === 'strict_on_device'} sessions={sessions} />
                ))}
              </div>
            ) : (
              <p className="c-empty">No assignment yet. When your teacher publishes one, it shows up here.</p>
            )}

            <div className="course__h2row">
              <h2 className="course__h2">Your chats in this course</h2>
              {FEATURES.print && chats.some((s) => (s.pages ?? []).some((pg) => pg.entries.length || pg.strokes.length)) && (
                <button type="button" className="btn-sm btn-sm--outlined course__dl" onClick={() => downloadNotebook(joined, sessions)} data-testid="download-notebook">
                  <FileDown size={15} aria-hidden /> Download notebook
                </button>
              )}
            </div>
            {chats.length ? (
              <div className="c-card c-card--list">
                {chats.map((s) => {
                  const pack = joined.packs.find((p) => p.id === s.packId);
                  return (
                    <Link key={s.id} to={`/learn/${joined.id}/${s.packId}?s=${s.id}`} className="c-chat">
                      <span className="c-chat__text">
                        <span className="c-chat__title">{chatTitle(s, [joined])}</span>
                        <span className="c-chat__meta">{chatMeta(s, pack)}</span>
                      </span>
                      <span className={cx('badge', pack?.kind === 'assignment' ? 'badge--night' : 'badge--blue')}>{pack?.kind === 'assignment' ? 'Assignment' : 'Revision'}</span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="c-empty">Your chats show up here. They stay on this computer.</p>
            )}
          </div>

          <aside className="course__col course__col--side">
            <h2 className="course__h2">Course documents</h2>
            <div className="c-card c-card--docs">
              {joined.packs.map((p) => (
                <DocRow key={p.id} classId={joined.id} pack={p} teacher={joined.cls.teacherName} />
              ))}
            </div>
            <Rules joined={joined} />
          </aside>
        </div>
      </div>
    </main>
  );
}

/** Every page of every chat of this course, oldest first, after a cover (N7). */
function downloadNotebook(joined: JoinedClass, sessions: SessionRecord[]) {
  const pages = [...sessions].sort((a, b) => a.startedAt - b.startedAt).flatMap((s) => pagesOfSession(s, joined));
  if (!pages.length) return;
  const dates = pages.map((p) => p.date);
  void printPages(pages, { course: joined.cls.name, teacher: joined.cls.teacherName, from: Math.min(...dates), to: Math.max(...dates), pages: pages.length });
}

function when(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function chatMeta(s: SessionRecord, pack: PackDoc | undefined): string {
  const parts = [when(s.updatedAt)];
  if (pack?.kind === 'assignment') {
    const used = Object.values(s.progress).reduce((n, p) => n + (p.shownLevel ?? 0), 0);
    const max = pack.policy.maxHintsPerExercise * pack.content.exercises.length;
    parts.push(`${used} hint${used === 1 ? '' : 's'} of ${max} used`);
  } else {
    const asked = s.messages.filter((m) => m.role === 'student').length;
    if (asked) parts.push(`${asked} question${asked === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}

function AssignmentRow({ classId, pack, locked, sessions }: { classId: string; pack: PackDoc; locked: boolean; sessions: SessionRecord[] }) {
  if (pack.kind !== 'assignment') return null;
  const started = sessions.some((s) => s.packId === pack.id && s.messages.some((m) => m.role === 'student'));
  return (
    <Link to={`/learn/${classId}/${pack.id}`} className="c-assign" data-testid={`pack-${pack.id}`}>
      <span className="c-assign__icon" aria-hidden>
        <PencilLine size={17} />
      </span>
      <span className="c-assign__text">
        <span className="c-assign__title">{pack.title.replace(/\s*:\s*/, ' · ')}</span>
        <span className="c-assign__meta">
          {pack.content.exercises.length} exercises · up to {pack.policy.maxHintsPerExercise} hints each
        </span>
      </span>
      {locked && <Lock size={15} className="c-assign__lock" aria-label="Needs the on-device tutor" />}
      <span className="badge badge--night">Assignment</span>
      <span className="c-open">{started ? 'Continue' : 'Open'}</span>
    </Link>
  );
}

/** A course document: the teacher's pack, shown as a file tile. Opening it starts working on it. */
function DocRow({ classId, pack, teacher }: { classId: string; pack: PackDoc; teacher: string }) {
  const isA = pack.kind === 'assignment';
  const meta = isA ? `Assignment sheet · ${pack.content.exercises.length} exercises` : `Course notes · ${pack.content.notions.length} notions · from ${teacher}`;
  return (
    <Link to={`/learn/${classId}/${pack.id}`} className="c-doc" data-testid={isA ? undefined : `pack-${pack.id}`} title={isA ? 'Open in Assignment mode' : 'Open in Revision mode'}>
      <span className={cx('c-doc__tile', isA ? 'c-doc__tile--sheet' : 'c-doc__tile--notes')} aria-hidden>
        {isA ? <FileText size={15} /> : <BookOpen size={15} />}
        <span>{isA ? 'SHEET' : 'NOTES'}</span>
      </span>
      <span className="c-doc__text">
        <span className="c-doc__title">{pack.title.replace(/\s*:\s*/, ' · ')}</span>
        <span className="c-doc__meta">{meta}</span>
      </span>
      <ArrowRight size={15} className="c-doc__go" aria-hidden />
    </Link>
  );
}

/** The teacher's policy in plain words. */
function Rules({ joined }: { joined: JoinedClass }) {
  const policies = joined.packs.map((p) => p.policy);
  const strict = policies.some((p) => p.inference === 'strict_on_device');
  const maxHints = Math.max(0, ...joined.packs.filter((p) => p.kind === 'assignment').map((p) => p.policy.maxHintsPerExercise));
  const voice = [...new Set(policies.flatMap((p) => p.teacherVoiceRules))];
  const owner = /s$/i.test(joined.cls.teacherName) ? `${joined.cls.teacherName}'` : `${joined.cls.teacherName}'s`;
  return (
    <div className="c-card c-rules">
      <h3 className="c-rules__title">{owner} rules</h3>
      <ul>
        {voice.map((r) => (
          <li key={r}>{/[.!?]$/.test(r) ? r : `${r}.`}</li>
        ))}
        {maxHints > 0 && <li>Hints only in assignments, up to {maxHints} per exercise.</li>}
        <li>Voice is off during assignments.</li>
        <li>{strict ? 'Everything stays on this computer: no cloud.' : 'The tutor runs on this computer when it can, and in the cloud otherwise.'}</li>
      </ul>
    </div>
  );
}
