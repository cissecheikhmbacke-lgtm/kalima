/*
  TeacherClass.tsx: /teach/:classId with three tabs: Packs, Report, Questions (spec 7.2).
  The class code is shown in large type so it can be read aloud or projected.
*/
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageBar } from '../../app/Shell';
import { ArrowLeft, BarChart3, BookOpen, Copy, FlaskConical, Inbox, Layers, PencilLine, Plus } from 'lucide-react';
import { Term } from '../../ui/Term';
import { Banner, Button, Chip, EmptyState, Tabs, TypingDots, useToast } from '../../ui/components';
import { getClass, listPacks, listQuestions, type QuestionDoc } from '../../data/remote';
import type { ClassDoc, PackDoc } from '../../domain/schemas';
import { Report } from './Report';
import { Questions } from './Questions';

type Tab = 'packs' | 'report' | 'questions';

export function TeacherClass() {
  const { classId } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'packs';
  const [cls, setCls] = useState<ClassDoc | null | undefined>(undefined);
  const [packs, setPacks] = useState<PackDoc[] | null>(null);
  const [questions, setQuestions] = useState<QuestionDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const nav = useNavigate();

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      const [c, p] = await Promise.all([getClass(classId), listPacks(classId)]);
      setCls(c);
      setPacks(p);
      listQuestions(classId).then(setQuestions).catch(() => setQuestions([]));
    } catch (e) {
      console.warn(e);
      setCls(null);
      setError(navigator.onLine ? "You don't have access to this class, or it doesn't exist." : 'Teacher tools need the internet.');
    }
  }, [classId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (cls === undefined) return <main className="page"><TypingDots label="Loading the class" /></main>;
  if (!cls)
    return (
      <main className="page page--narrow">
        <EmptyState icon={Layers} title="Class not found" text={error ?? 'Open it from your classes.'} action={<Link to="/teach" className="k-btn k-btn--primary">Your classes</Link>} />
      </main>
    );

  return (
    <main className="page">
      <PageBar title={cls.name} />
      <Link to="/teach" className="backlink"><ArrowLeft size={16} aria-hidden /> Your classes</Link>
      <div className="page__head" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">{cls.teacherName} · {cls.level === 'university' ? 'University' : 'School'}</div>
          <h1 className="display page__title">{cls.name}</h1>
        </div>
        {/* The demo class keeps no code on screen: the demo path never asks for one. */}
        {!cls.name.endsWith('(demo)') && (
          <button
            type="button"
            className="code-display"
            onClick={() => {
              void navigator.clipboard?.writeText(cls.code);
              toast('Class code copied');
            }}
            title="Copy the class code"
            data-testid="class-code"
          >
            <span className="code-display__label">Class code</span>
            <span className="code-display__code" translate="no">
              {cls.code}
            </span>
            <Copy size={15} aria-hidden />
          </button>
        )}
      </div>

      {params.get('demo') === '1' && (
        <div style={{ marginBottom: 20 }}>
          <Banner kind="info">
            This is your copy of the demo class, with Ms. Diallo&apos;s packs already published. Try “<Term>Test my tutor</Term>” on the assignment, then
            open the Report tab.
          </Banner>
        </div>
      )}

      <Tabs<Tab>
        label="Class sections"
        value={tab}
        onChange={(t) => setParams(t === 'packs' ? {} : { tab: t })}
        tabs={[
          { id: 'packs', label: 'Packs', count: packs?.length, icon: Layers },
          { id: 'report', label: 'Report', icon: BarChart3 },
          { id: 'questions', label: 'Questions', count: questions?.length, icon: Inbox },
        ]}
      />

      <div style={{ marginTop: 24 }}>
        {tab === 'packs' && (
          <PacksTab classId={cls.id} packs={packs} onNew={() => nav(`/teach/${cls.id}/new`)} />
        )}
        {tab === 'report' && <Report cls={cls} packs={packs ?? []} />}
        {tab === 'questions' && <Questions questions={questions} packs={packs ?? []} />}
      </div>
    </main>
  );
}

function PacksTab({ classId, packs, onNew }: { classId: string; packs: PackDoc[] | null; onNew: () => void }) {
  if (!packs) return <TypingDots label="Loading packs" />;
  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <p className="muted small">Course packs feed revision mode. Assignment packs give hints only.</p>
        <Button icon={Plus} onClick={onNew} data-testid="new-pack">New pack</Button>
      </div>
      {packs.length === 0 ? (
        <EmptyState icon={BookOpen} title="No pack yet" text="Paste a chapter or a set of exercises: Gemini prepares the tutor pack, you review it." action={<Button onClick={onNew}>Create a pack</Button>} />
      ) : (
        <div className="pack-rows">
          {packs.map((p) => (
            <div key={p.id} className="pack-row k-card" data-testid="pack-row">
              <div className={`pack-row__icon pack-row__icon--${p.kind}`} aria-hidden>
                {p.kind === 'assignment' ? <PencilLine size={18} /> : <BookOpen size={18} />}
              </div>
              <div className="grow">
                <div className="row">
                  <strong>{p.title}</strong>
                  <Chip tone={p.status === 'published' ? 'ink' : 'ember'}>{p.status === 'published' ? 'Published' : 'Draft'}</Chip>
                </div>
                <div className="tiny muted" style={{ marginTop: 2 }}>
                  {p.kind === 'assignment' ? `Assignment · ${p.content.exercises.length} exercises` : `Course · ${p.content.notions.length} notions`} ·{' '}
                  {p.policy.inference === 'strict_on_device' ? 'Strict: on this device only' : 'Cloud allowed if the device can’t'} · updated{' '}
                  {new Date(p.updatedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
                </div>
              </div>
              {p.kind === 'assignment' && (
                <Link to={`/teach/${classId}/pack/${p.id}/test`} className="k-btn k-btn--secondary k-btn--sm" data-testid="test-tutor-link">
                  <FlaskConical aria-hidden /> <Term>Test my tutor</Term>
                </Link>
              )}
              <Link to={`/teach/${classId}/pack/${p.id}`} className="k-btn k-btn--ghost k-btn--sm">
                Review and rules
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
