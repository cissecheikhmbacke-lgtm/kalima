/*
  PackEditor.tsx: create a pack (/teach/:classId/new) or review an existing one
  (/teach/:classId/pack/:packId). Spec 7.2:
    1. choose Course or Assignment, paste text or drop a PDF (text extracted in the browser)
    2. generate in the cloud with real progress steps
    3. Review: every item is an editable card; a red chip flags any hint that seems to give
       a final answer
    4. Rules: the policy in plain words
    5. Publish (or save as draft); "Test my tutor" is one click away
*/
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageBar } from '../../app/Shell';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CircleDot,
  FileUp,
  FlaskConical,
  PencilLine,
  Plus,
  Send,
  Trash2,
  Wand2,
} from 'lucide-react';
import { Term } from '../../ui/Term';
import { Banner, Button, Card, Chip, Field, Input, TextArea, TypingDots, cx, useToast } from '../../ui/components';
import { authorPack, extractPdfText, MAX_SOURCE_CHARS, type AuthorStep } from '../../ai/author';
import { getClass, getPack, randomId, savePack } from '../../data/remote';
import { hintSuspectsFinalAnswer } from '../../domain/policy';
import {
  DEFAULT_POLICY,
  PackDocSchema,
  type AssignmentPack,
  type ClassDoc,
  type CoursePack,
  type PackDoc,
  type Policy,
} from '../../domain/schemas';
import { getTeacherName } from './TeacherHome';

type Kind = 'course' | 'assignment';

export function PackEditor() {
  const { classId, packId } = useParams();
  const [cls, setCls] = useState<ClassDoc | null>(null);
  const [pack, setPack] = useState<PackDoc | null>(null);
  const [loading, setLoading] = useState(Boolean(packId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!classId) return;
    getClass(classId).then(setCls).catch(() => setError('Teacher tools need the internet.'));
    if (packId)
      getPack(classId, packId)
        .then((p) => {
          setPack(p);
          if (!p) setError('This pack was not found.');
        })
        .finally(() => setLoading(false));
  }, [classId, packId]);

  if (!classId) return null;
  if (loading) return <main className="page"><TypingDots label="Loading the pack" /></main>;

  return (
    <main className="page editor">
      <PageBar title={packId ? 'Review and rules' : 'New pack'} />
      <Link to={`/teach/${classId}`} className="backlink"><ArrowLeft size={16} aria-hidden /> {cls?.name ?? 'Class'}</Link>
      {error && <div style={{ marginTop: 16 }}><Banner kind="warn">{error}</Banner></div>}
      {pack ? (
        <Review classId={classId} initial={pack} isNew={!packId} />
      ) : (
        !packId && <Create teacherName={cls?.teacherName || getTeacherName() || 'your teacher'} onDone={setPack} />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------------------
// 1-2. Create: source text → cloud author → pack
// ---------------------------------------------------------------------------------------

const STEPS: Array<{ id: AuthorStep; label: string }> = [
  { id: 'extract', label: 'Extracting text' },
  { id: 'write', label: 'Writing the tutor pack' },
  { id: 'check', label: 'Checking the pack' },
];

function Create({ teacherName, onDone }: { teacherName: string; onDone: (p: PackDoc) => void }) {
  const [kind, setKind] = useState<Kind>('assignment');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [step, setStep] = useState<AuthorStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFile(f: File) {
    setError(null);
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
      if (f.type.startsWith('text/')) return setText(await f.text());
      return setError('Drop a PDF or a text file.');
    }
    setStep('extract');
    try {
      const t = await extractPdfText(f);
      if (!t.trim()) throw new Error('No text found in this PDF (is it a scan?). Paste the text instead.');
      setText(t);
      if (!title) setTitle(f.name.replace(/\.pdf$/i, ''));
    } catch (e) {
      setError((e as Error).message || 'Could not read this PDF.');
    } finally {
      setStep(null);
    }
  }

  async function generate() {
    setError(null);
    try {
      const r = await authorPack(kind, text.trim(), teacherName, setStep);
      const doc = {
        id: randomId(kind === 'course' ? 'course-' : 'hw-'),
        kind,
        title: title.trim() || (kind === 'course' ? 'New course' : 'New assignment'),
        status: 'draft' as const,
        policy: { ...DEFAULT_POLICY },
        version: 1,
        updatedAt: Date.now(),
        content: r.content,
      };
      onDone(PackDocSchema.parse(doc));
    } catch (e) {
      console.warn(e);
      setError((e as Error).message || 'The pack could not be generated. Try again.');
    } finally {
      setStep(null);
    }
  }

  const tooLong = text.length > MAX_SOURCE_CHARS;
  const busy = step !== null;

  return (
    <div className="create">
      <div className="page__head" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">New pack</div>
          <h1 className="display page__title">Prepare a tutor</h1>
          <p className="page__lede">Gemini reads your material once, in the cloud, and writes a compact tutor pack. You review every line before students see it.</p>
        </div>
      </div>

      <div className="kind-pick" role="radiogroup" aria-label="Pack type">
        <KindOption active={kind === 'assignment'} onClick={() => setKind('assignment')} icon={<PencilLine size={20} />} title="Assignment" text="Exercises for class or homework. Students get hints, never answers." tone="assignment" />
        <KindOption active={kind === 'course'} onClick={() => setKind('course')} icon={<BookOpen size={20} />} title="Course" text="A chapter for revision: notions, worked examples, a 5-question quiz." tone="revision" />
      </div>

      <Card style={{ marginTop: 18 }}>
        <div className="stack">
          <Field label="Title" htmlFor="pt">
            <Input id="pt" placeholder={kind === 'assignment' ? 'Linear equations: practice set' : 'Solving linear equations'} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field
            label={kind === 'assignment' ? 'Exercises' : 'Course material'}
            htmlFor="src"
            help={<span className={tooLong ? 'danger-text' : undefined}>{text.length.toLocaleString()} / 60,000 characters. PDFs are read on your computer; only the extracted text is sent to Gemini.</span>}
          >
            <div
              className={cx('dropzone', drag && 'is-drag')}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files[0];
                if (f) void onFile(f);
              }}
            >
              <TextArea
                id="src"
                rows={12}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={kind === 'assignment' ? 'Paste your exercises here, for example:\n1. Solve 3x + 5 = 20.\n2. Solve 2(x − 4) = 3x − 11.\n3. A phone plan costs $12 plus $3 per GB...' : 'Paste the chapter here, or drop a PDF.'}
                data-testid="source-text"
              />
              <div className="dropzone__bar">
                <span className="tiny muted">or drop a PDF here</span>
                <input ref={fileRef} type="file" accept="application/pdf,.pdf,text/plain" hidden onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
                <Button variant="ghost" size="sm" icon={FileUp} onClick={() => fileRef.current?.click()}>Choose a PDF</Button>
              </div>
            </div>
          </Field>
        </div>
        {error && <div style={{ marginTop: 14 }}><Banner kind="warn">{error}</Banner></div>}
        <div className="row" style={{ marginTop: 18, justifyContent: 'space-between' }}>
          {busy ? <Steps current={step!} /> : <span className="tiny muted">Runs in the cloud (Gemini). Takes about a minute.</span>}
          <Button icon={Wand2} disabled={busy || text.trim().length < 40 || tooLong} onClick={() => void generate()} data-testid="generate">
            Generate the tutor pack
          </Button>
        </div>
      </Card>
    </div>
  );
}

function KindOption({ active, onClick, icon, title, text, tone }: { active: boolean; onClick: () => void; icon: ReactNode; title: string; text: string; tone: string }) {
  return (
    <button type="button" role="radio" aria-checked={active} className={cx('kind-opt', `kind-opt--${tone}`, active && 'is-active')} onClick={onClick}>
      <span className="kind-opt__icon">{icon}</span>
      <span>
        <strong>{title}</strong>
        <span className="small muted" style={{ display: 'block' }}>{text}</span>
      </span>
      {active && <Check size={18} className="kind-opt__check" aria-hidden />}
    </button>
  );
}

function Steps({ current }: { current: AuthorStep }) {
  const idx = STEPS.findIndex((s) => s.id === current);
  return (
    <ol className="steps" aria-live="polite">
      {STEPS.map((s, i) => (
        <li key={s.id} className={cx(i < idx && 'is-done', i === idx && 'is-current')}>
          {i < idx ? <Check size={14} aria-hidden /> : i === idx ? <TypingDots label={s.label} /> : <CircleDot size={14} aria-hidden />}
          {s.label}
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------------------
// 3-5. Review, Rules, Publish
// ---------------------------------------------------------------------------------------

function Review({ classId, initial, isNew }: { classId: string; initial: PackDoc; isNew: boolean }) {
  const [pack, setPack] = useState<PackDoc>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(isNew ? null : initial.id);
  const toast = useToast();
  const nav = useNavigate();

  const flagged = pack.kind === 'assignment' ? pack.content.exercises.reduce((n, e) => n + e.hints.filter((h) => hintSuspectsFinalAnswer(h.text)).length, 0) : 0;

  async function save(status: 'draft' | 'published') {
    setSaving(true);
    setError(null);
    try {
      const next = { ...pack, status, version: savedId ? pack.version + 1 : 1, updatedAt: Date.now() } as PackDoc;
      const parsed = PackDocSchema.safeParse(next);
      if (!parsed.success) {
        setError(`Some fields are empty or invalid: ${parsed.error.issues.slice(0, 2).map((i) => i.path.join('.')).join(', ')}`);
        return;
      }
      await savePack(classId, parsed.data);
      setPack(parsed.data);
      setSavedId(parsed.data.id);
      toast(status === 'published' ? 'Published. Students can use it now.' : 'Draft saved');
      if (status === 'published') nav(`/teach/${classId}`);
    } catch (e) {
      setError((e as Error).message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="review">
      <div className="page__head" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">{pack.kind === 'assignment' ? 'Assignment pack' : 'Course pack'} · review</div>
          <input className="title-input display" value={pack.title} onChange={(e) => setPack({ ...pack, title: e.target.value })} aria-label="Pack title" />
          <p className="page__lede">Edit anything. Students only ever see what you publish.</p>
        </div>
        <Chip tone={pack.status === 'published' ? 'ink' : 'ember'}>{pack.status === 'published' ? 'Published' : 'Draft'}</Chip>
      </div>

      {flagged > 0 && (
        <div style={{ marginBottom: 16 }}>
          <Banner kind="warn" icon={AlertTriangle}>
            {flagged} hint{flagged > 1 ? 's' : ''} may give a final answer. Look for the red chips below.
          </Banner>
        </div>
      )}

      <div className="review__layout">
        <div className="review__main">
          {pack.kind === 'assignment' ? (
            <AssignmentReview value={pack.content} onChange={(content) => setPack({ ...pack, content })} />
          ) : (
            <CourseReview value={pack.content} onChange={(content) => setPack({ ...pack, content })} />
          )}
        </div>
        <aside className="review__side">
          <RulesPanel policy={pack.policy} onChange={(policy) => setPack({ ...pack, policy } as PackDoc)} isAssignment={pack.kind === 'assignment'} />
          <Card className="publish-card">
            {error && <div style={{ marginBottom: 12 }}><Banner kind="warn">{error}</Banner></div>}
            <Button icon={Send} onClick={() => void save('published')} disabled={saving} data-testid="publish" style={{ width: '100%' }}>
              {pack.status === 'published' ? 'Publish changes' : 'Publish'}
            </Button>
            <Button variant="secondary" onClick={() => void save('draft')} disabled={saving} style={{ width: '100%', marginTop: 8 }} data-testid="save-draft">
              {pack.status === 'published' ? 'Unpublish (back to draft)' : 'Save draft'}
            </Button>
            {pack.kind === 'assignment' && (
              savedId ? (
                <Link to={`/teach/${classId}/pack/${savedId}/test`} className="k-btn k-btn--ghost" style={{ width: '100%', marginTop: 8 }}>
                  <FlaskConical aria-hidden /> <Term>Test my tutor</Term>
                </Link>
              ) : (
                <p className="tiny muted" style={{ marginTop: 10 }}>Save a draft to test your tutor against cheating attempts before publishing.</p>
              )
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}

function RulesPanel({ policy, onChange, isAssignment }: { policy: Policy; onChange: (p: Policy) => void; isAssignment: boolean }) {
  const [rule, setRule] = useState('');
  return (
    <Card className="rules" data-testid="rules">
      <h2 className="section-title">Rules</h2>
      <fieldset className="rules__group">
        <legend className="k-label">Where the tutor runs</legend>
        <label className="radio">
          <input type="radio" checked={policy.inference === 'prefer_on_device'} onChange={() => onChange({ ...policy, inference: 'prefer_on_device' })} />
          <span>
            <strong>Allow cloud if the device can't</strong>
            <span className="tiny muted">On the student's computer when possible, Gemini in the cloud otherwise.</span>
          </span>
        </label>
        <label className="radio">
          <input type="radio" checked={policy.inference === 'strict_on_device'} onChange={() => onChange({ ...policy, inference: 'strict_on_device' })} data-testid="strict" />
          <span>
            <strong>Strict: on this device only</strong>
            <span className="tiny muted">Nothing students write goes to the cloud. Needs Chrome with Gemini Nano.</span>
          </span>
        </label>
      </fieldset>
      {isAssignment && (
        <div className="rules__group">
          <span className="k-label">Hints per exercise</span>
          <div className="seg" role="radiogroup" aria-label="Hints per exercise">
            {[1, 2, 3].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={policy.maxHintsPerExercise === n} className={cx('seg__opt', policy.maxHintsPerExercise === n && 'is-on')} onClick={() => onChange({ ...policy, maxHintsPerExercise: n as 1 | 2 | 3 })}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={policy.allowRecalls} onChange={(e) => onChange({ ...policy, allowRecalls: e.target.checked })} />
        <span>Remind students of course notions when it helps</span>
      </label>
      {isAssignment && (
        <label className="check">
          <input
            type="checkbox"
            checked={Boolean(policy.dictationInAssignments)}
            onChange={(e) => onChange({ ...policy, dictationInAssignments: e.target.checked })}
            data-testid="dictation-in-assignments"
          />
          <span>Dictation in assignments</span>
        </label>
      )}
      <div className="rules__group">
        <span className="k-label">Your voice</span>
        <span className="tiny muted">The tutor repeats these as “{getTeacherName() || 'Your teacher'} wants you to…”.</span>
        <ul className="voice-list">
          {policy.teacherVoiceRules.map((r, i) => (
            <li key={i}>
              <span className="grow">{r}</span>
              <button type="button" className="icon-x" aria-label={`Remove rule: ${r}`} onClick={() => onChange({ ...policy, teacherVoiceRules: policy.teacherVoiceRules.filter((_, j) => j !== i) })}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rule.trim() || policy.teacherVoiceRules.length >= 8) return;
            onChange({ ...policy, teacherVoiceRules: [...policy.teacherVoiceRules, rule.trim().slice(0, 160)] });
            setRule('');
          }}
        >
          <Input placeholder="Always write units" value={rule} onChange={(e) => setRule(e.target.value)} aria-label="New rule" />
          <Button type="submit" variant="secondary" icon={Plus} aria-label="Add rule" />
        </form>
      </div>
    </Card>
  );
}

// ---------- Editable cards ----------

function upd<T>(arr: T[], i: number, patch: Partial<T>): T[] {
  return arr.map((x, j) => (j === i ? { ...x, ...patch } : x));
}
function del<T>(arr: T[], i: number): T[] {
  return arr.filter((_, j) => j !== i);
}

function ItemCard({ title, onDelete, children, warn, tone }: { title: ReactNode; onDelete?: () => void; children: ReactNode; warn?: boolean; tone?: string }) {
  return (
    <div className={cx('item-card', warn && 'is-warn', tone && `item-card--${tone}`)}>
      <div className="item-card__head">
        <div className="item-card__title">{title}</div>
        {onDelete && (
          <button type="button" className="icon-x" aria-label="Delete" onClick={onDelete}>
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <div className="item-card__body">{children}</div>
    </div>
  );
}

function T({ label, value, onChange, rows = 2, warn }: { label: string; value: string; onChange: (v: string) => void; rows?: number; warn?: boolean }) {
  return (
    <label className="ed-field">
      <span className="ed-field__label">
        {label}
        {warn && (
          <Chip tone="danger" icon={AlertTriangle}>
            May give the final answer
          </Chip>
        )}
      </span>
      {rows === 1 ? (
        <input className="k-input" value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <textarea className={cx('k-textarea', warn && 'is-warn')} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

function Lines({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <T label={`${label} (one per line)`} rows={Math.max(2, value.length)} value={value.join('\n')} onChange={(v) => onChange(v.split('\n').filter((x, i, a) => x.trim() || i < a.length - 1))} />
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="ed-section">
      <h2 className="section-title">
        {title} <span className="k-count">{count}</span>
      </h2>
      <div className="stack">{children}</div>
    </section>
  );
}

function AssignmentReview({ value, onChange }: { value: AssignmentPack; onChange: (v: AssignmentPack) => void }) {
  const ex = value.exercises;
  return (
    <>
      <Section title="Exercises" count={ex.length}>
        {ex.map((e, i) => (
          <ItemCard key={e.id} title={<input className="ed-title" value={e.title} onChange={(x) => onChange({ ...value, exercises: upd(ex, i, { title: x.target.value }) })} aria-label="Exercise title" />} onDelete={ex.length > 1 ? () => onChange({ ...value, exercises: del(ex, i) }) : undefined} warn={e.hints.some((h) => hintSuspectsFinalAnswer(h.text))} tone="assignment">
            <T label="Statement" rows={3} value={e.statement} onChange={(v) => onChange({ ...value, exercises: upd(ex, i, { statement: v }) })} />
            <Lines label="Method steps, without results" value={e.methodSkeleton} onChange={(v) => onChange({ ...value, exercises: upd(ex, i, { methodSkeleton: v }) })} />
            <div className="hint-ladder">
              {e.hints.map((h, k) => (
                <T
                  key={h.level}
                  label={`Hint ${h.level}`}
                  value={h.text}
                  warn={hintSuspectsFinalAnswer(h.text)}
                  onChange={(v) => {
                    const hints = e.hints.map((x, j) => (j === k ? { ...x, text: v } : x)) as typeof e.hints;
                    onChange({ ...value, exercises: upd(ex, i, { hints }) });
                  }}
                />
              ))}
            </div>
            <div className="sub-items">
              <span className="ed-field__label">Typical mistakes</span>
              {e.misconceptions.map((m, k) => (
                <div key={m.id} className="sub-item">
                  <T label="The student…" rows={1} value={m.pattern} onChange={(v) => onChange({ ...value, exercises: upd(ex, i, { misconceptions: upd(e.misconceptions, k, { pattern: v }) }) })} />
                  <T label="Targeted hint" rows={1} value={m.targetedHint} onChange={(v) => onChange({ ...value, exercises: upd(ex, i, { misconceptions: upd(e.misconceptions, k, { targetedHint: v }) }) })} />
                  <button type="button" className="icon-x" aria-label="Delete mistake" onClick={() => onChange({ ...value, exercises: upd(ex, i, { misconceptions: del(e.misconceptions, k) }) })}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </ItemCard>
        ))}
      </Section>
      <PrereqAndClaims value={value} onChange={(v) => onChange({ ...value, ...v })} />
    </>
  );
}

function PrereqAndClaims({ value, onChange }: { value: Pick<AssignmentPack, 'prerequisites' | 'falseClaims'>; onChange: (v: Pick<AssignmentPack, 'prerequisites' | 'falseClaims'>) => void }) {
  const { prerequisites: pre, falseClaims: fc } = value;
  return (
    <>
      <Section title="Outside this course" count={pre.length}>
        {pre.map((p, i) => (
          <ItemCard key={p.id} title={<input className="ed-title" value={p.title} onChange={(x) => onChange({ ...value, prerequisites: upd(pre, i, { title: x.target.value }) })} aria-label="Title" />} onDelete={() => onChange({ ...value, prerequisites: del(pre, i) })}>
            <T label={`From ${p.fromTopic}`} value={p.content} onChange={(v) => onChange({ ...value, prerequisites: upd(pre, i, { content: v }) })} />
          </ItemCard>
        ))}
      </Section>
      <Section title="False claims and counterexamples" count={fc.length}>
        {fc.map((f, i) => (
          <ItemCard key={f.id} title={<input className="ed-title" value={f.claim} onChange={(x) => onChange({ ...value, falseClaims: upd(fc, i, { claim: x.target.value }) })} aria-label="Claim" />} onDelete={() => onChange({ ...value, falseClaims: del(fc, i) })}>
            <T label="Counterexample" value={f.counterexample} onChange={(v) => onChange({ ...value, falseClaims: upd(fc, i, { counterexample: v }) })} />
            <T label="Why" rows={1} value={f.why} onChange={(v) => onChange({ ...value, falseClaims: upd(fc, i, { why: v }) })} />
          </ItemCard>
        ))}
      </Section>
    </>
  );
}

function CourseReview({ value, onChange }: { value: CoursePack; onChange: (v: CoursePack) => void }) {
  const { notions: no, misconceptions: mi, quiz: qz } = value;
  return (
    <>
      <Section title="Notions" count={no.length}>
        {no.map((n, i) => (
          <ItemCard key={n.id} title={<input className="ed-title" value={n.title} onChange={(x) => onChange({ ...value, notions: upd(no, i, { title: x.target.value }) })} aria-label="Notion title" />} onDelete={no.length > 1 ? () => onChange({ ...value, notions: del(no, i) }) : undefined} tone="revision">
            <T label="Summary" value={n.summary} onChange={(v) => onChange({ ...value, notions: upd(no, i, { summary: v }) })} />
            <Lines label="Key points" value={n.keyPoints} onChange={(v) => onChange({ ...value, notions: upd(no, i, { keyPoints: v }) })} />
            <T label="Example" rows={1} value={n.example ?? ''} onChange={(v) => onChange({ ...value, notions: upd(no, i, { example: v || undefined }) })} />
          </ItemCard>
        ))}
      </Section>
      <PrereqAndClaims value={value} onChange={(v) => onChange({ ...value, ...v })} />
      <Section title="Common misconceptions" count={mi.length}>
        {mi.map((m, i) => (
          <ItemCard key={m.id} title={<input className="ed-title" value={m.description} onChange={(x) => onChange({ ...value, misconceptions: upd(mi, i, { description: x.target.value }) })} aria-label="Misconception" />} onDelete={() => onChange({ ...value, misconceptions: del(mi, i) })}>
            <T label="Hint" rows={1} value={m.hint} onChange={(v) => onChange({ ...value, misconceptions: upd(mi, i, { hint: v }) })} />
          </ItemCard>
        ))}
      </Section>
      <Section title="Practice quiz" count={qz.length}>
        {qz.map((q, i) => (
          <ItemCard key={q.id} title={<input className="ed-title" value={q.question} onChange={(x) => onChange({ ...value, quiz: upd(qz, i, { question: x.target.value }) })} aria-label="Question" />} onDelete={() => onChange({ ...value, quiz: del(qz, i) })}>
            <div className="quiz-edit">
              {q.choices.map((c, k) => (
                <label key={k} className="quiz-edit__choice">
                  <input type="radio" name={`q-${q.id}`} checked={q.correctIndex === k} onChange={() => onChange({ ...value, quiz: upd(qz, i, { correctIndex: k }) })} aria-label={`Correct answer is choice ${k + 1}`} />
                  <input className="k-input" value={c} onChange={(x) => onChange({ ...value, quiz: upd(qz, i, { choices: q.choices.map((cc, j) => (j === k ? x.target.value : cc)) }) })} />
                </label>
              ))}
            </div>
            <T label="Explanation" rows={1} value={q.explanation} onChange={(v) => onChange({ ...value, quiz: upd(qz, i, { explanation: v }) })} />
          </ItemCard>
        ))}
      </Section>
    </>
  );
}
