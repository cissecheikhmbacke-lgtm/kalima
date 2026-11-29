/*
  StudentHome.tsx: the class home (spec 7.3): Assignments (ember) and Revision (sage),
  a "Ready offline" check, and a clear explanation when the teacher requires the
  on-device tutor but this computer can't run it.
*/
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CircleCheck,
  Cpu,
  FileQuestion,
  Lock,
  PencilLine,
  ShieldCheck,
} from 'lucide-react';
import { Button, Chip, EmptyState, TypingDots } from '../../ui/components';
import { useJoinedClass } from './useJoined';
import { useDevice } from '../../ai/device';
import { useOpenDevicePanel } from '../../ui/DevicePanel';
import type { PackDoc } from '../../domain/schemas';

export function StudentHome() {
  const { classId } = useParams();
  const { loading, joined } = useJoinedClass(classId);
  const device = useDevice();
  const openPanel = useOpenDevicePanel();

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
  const blocked =
    strict && device.availability !== 'available' && device.availability !== 'checking';

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <div className="eyebrow">
            {joined.cls.level === 'university' ? 'Course' : 'Class'} · {joined.cls.teacherName}
          </div>
          <h1 className="display page__title">{joined.cls.name}</h1>
        </div>
        <div className="row">
          <Chip tone="ok" icon={CircleCheck}>
            <span data-testid="ready-offline">Ready offline</span>
          </Chip>
          {strict && (
            <Chip tone="quiet" icon={ShieldCheck}>
              On-device only
            </Chip>
          )}
        </div>
      </div>

      {blocked && (
        <div className="strict-block">
          <div className="strict-block__icon" aria-hidden>
            <Lock size={20} />
          </div>
          <div className="grow">
            <strong>
              Your teacher requires the on-device tutor. This device can't run it yet.
            </strong>
            <p className="small muted" style={{ marginTop: 4 }}>
              {joined.cls.teacherName} chose to keep all tutoring on students' computers: nothing
              you write is sent to the cloud.{' '}
              {device.availability === 'downloadable' || device.availability === 'downloading'
                ? 'You can install the on-device tutor from the device panel.'
                : 'This computer or browser does not support Gemini Nano. You can still read the course and take the quiz, or use a computer with Chrome.'}
            </p>
          </div>
          <Button variant="secondary" icon={Cpu} onClick={openPanel}>
            Device panel
          </Button>
        </div>
      )}

      <div className="home-cols">
        <section className="home-section">
          <div className="home-section__head">
            <h2 className="section-title">
              <PencilLine size={18} color="var(--ember-text)" aria-hidden /> Assignments
            </h2>
            <span className="small muted">Hints only. The tutor never gives the final answer.</span>
          </div>
          {assignments.length ? (
            <div className="pack-grid">
              {assignments.map((p) => (
                <PackCard
                  key={p.id}
                  classId={joined.id}
                  pack={p}
                  locked={blocked && p.policy.inference === 'strict_on_device'}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={PencilLine}
              title="No assignment yet"
              text="When your teacher publishes one, it shows up here."
            />
          )}
        </section>

        <section className="home-section">
          <div className="home-section__head">
            <h2 className="section-title">
              <BookOpen size={18} color="var(--sage-text)" aria-hidden /> Revision
            </h2>
            <span className="small muted">
              Full explanations, worked examples and a practice quiz.
            </span>
          </div>
          {courses.length ? (
            <div className="pack-grid">
              {courses.map((p) => (
                <PackCard key={p.id} classId={joined.id} pack={p} locked={false} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No course yet"
              text="Course material for revision shows up here."
            />
          )}
        </section>
      </div>
    </main>
  );
}

function PackCard({ classId, pack, locked }: { classId: string; pack: PackDoc; locked: boolean }) {
  const isA = pack.kind === 'assignment';
  const meta = isA
    ? `${pack.content.exercises.length} exercises · up to ${pack.policy.maxHintsPerExercise} hints each`
    : `${pack.content.notions.length} notions · ${pack.content.quiz.length}-question quiz`;
  return (
    <Link
      to={`/learn/${classId}/${pack.id}`}
      className={`k-card k-card--link pack-card pack-card--${isA ? 'assignment' : 'revision'}`}
      data-testid={`pack-${pack.id}`}
    >
      <div className="pack-card__top">
        <Chip tone={isA ? 'ember' : 'sage'}>{isA ? 'Assignment' : 'Revision'}</Chip>
        {locked && (
          <Lock size={16} color="var(--ink-soft)" aria-label="Needs the on-device tutor" />
        )}
      </div>
      <h3 className="pack-card__title">{pack.title}</h3>
      <p className="small muted">{meta}</p>
      {isA && (
        <ul className="pack-card__list">
          {pack.content.exercises.slice(0, 3).map((e) => (
            <li key={e.id}>{e.title}</li>
          ))}
        </ul>
      )}
      {!isA && (
        <ul className="pack-card__list">
          {pack.content.notions.slice(0, 3).map((n) => (
            <li key={n.id}>{n.title}</li>
          ))}
        </ul>
      )}
      <span className="pack-card__go">
        {isA ? 'Start working' : 'Start revising'} <ArrowRight size={16} aria-hidden />
      </span>
    </Link>
  );
}
