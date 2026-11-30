/*
  TeacherHome.tsx: /teach. The teacher's classes (each with its join code in large type)
  and "New class". "Open the demo class" goes to /demo/teacher (TeacherDemoStart.tsx), which
  copies the Algebra demo material into a class owned by this browser's anonymous teacher,
  so judges can try every teacher feature.
*/
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Info, Plus, School } from 'lucide-react';
import { Banner, Button, Card, EmptyState, Field, Input, TypingDots } from '../../ui/components';
import { createClass, listMyClasses } from '../../data/remote';
import type { ClassDoc } from '../../domain/schemas';
import { useDevice } from '../../ai/device';
import { PageBar, refreshTeacherClasses } from '../../app/Shell';


export function getTeacherName(): string {
  try {
    return localStorage.getItem('kalima.teacherName') || '';
  } catch {
    return '';
  }
}
export function setTeacherName(n: string) {
  try {
    localStorage.setItem('kalima.teacherName', n);
  } catch {
    /* private mode */
  }
}

export function TeacherHome() {
  const [classes, setClasses] = useState<ClassDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.get('new') === '1');
  // The sidebar's "New class" lands here with ?new=1, also when this page is already open.
  useEffect(() => {
    if (params.get('new') === '1') setCreating(true);
  }, [params]);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const device = useDevice();
  const [form, setForm] = useState({ name: '', level: 'school' as ClassDoc['level'], teacher: getTeacherName() });

  useEffect(() => {
    listMyClasses()
      .then(setClasses)
      .catch((e) => {
        console.warn(e);
        setClasses([]);
        setError(navigator.onLine ? "We couldn't load your classes. Reload the page." : 'Teacher tools need the internet. Reconnect to see your classes.');
      });
  }, []);

  // "Open the demo class" and the old /teach?demo=1 links go to /demo/teacher, which opens the
  // demo class dashboard directly.
  const openDemo = () => nav('/demo/teacher');

  async function create() {
    if (!form.name.trim() || !form.teacher.trim()) return;
    setBusy(true);
    try {
      setTeacherName(form.teacher.trim());
      const cls = await createClass({ name: form.name.trim(), level: form.level, teacherName: form.teacher.trim() });
      refreshTeacherClasses();
      nav(`/teach/${cls.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (params.get('demo') === '1') return <Navigate to="/demo/teacher" replace />;

  return (
    <main className="page">
      <PageBar title="Your classes">
        <button type="button" className="icon-btn icon-btn--outlined" aria-label="New class" onClick={() => setCreating(true)} disabled={!device.online}>
          <Plus size={18} aria-hidden />
        </button>
      </PageBar>
      <div className="page__head">
        <div>
          <div className="eyebrow">Teacher</div>
          <h1 className="display page__title">Your classes</h1>
          <p className="page__lede">Prepare a tutor for each course and assignment. Students join with the class code.</p>
        </div>
        <div className="row">
          <Button variant="secondary" onClick={openDemo} disabled={busy || !device.online} data-testid="open-demo">
            Open the demo class
          </Button>
          <Button icon={Plus} onClick={() => setCreating(true)} disabled={!device.online} data-testid="new-class">
            New class
          </Button>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 20 }}>
          <Banner kind="warn">{error}</Banner>
        </div>
      )}

      {creating && (
        <Card className="new-class" data-testid="new-class-form">
          <h2 className="section-title">New class</h2>
          <div className="new-class__grid">
            <Field label="Class name" htmlFor="cn">
              <Input id="cn" placeholder="Algebra 1 · Period 3" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </Field>
            <Field label="Your name, as students see it" htmlFor="tn" help="Used in the tutor's voice: “Ms. Diallo wants you to…”">
              <Input id="tn" placeholder="Ms. Diallo" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} />
            </Field>
            <Field label="Level" htmlFor="lv">
              <select id="lv" className="k-select" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as ClassDoc['level'] })}>
                <option value="school">School</option>
                <option value="university">University</option>
              </select>
            </Field>
          </div>
          <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={() => void create()} disabled={busy || !form.name.trim() || !form.teacher.trim()} data-testid="create-class">
              Create class
            </Button>
          </div>
        </Card>
      )}

      {classes === null ? (
        <TypingDots label="Loading your classes" />
      ) : classes.length === 0 ? (
        <EmptyState
          icon={School}
          title="No class yet"
          text="Create your first class, or open the demo class to see a ready-made algebra class with packs, rules and a report."
          action={<Button variant="secondary" onClick={openDemo} disabled={busy}>Open the demo class</Button>}
        />
      ) : (
        <div className="class-grid">
          {classes.map((c) => (
            <Link key={c.id} to={`/teach/${c.id}`} className="k-card k-card--link class-card" data-testid="teacher-class">
              {/* The demo class shows no code: the demo path never asks for one. */}
              {c.name.endsWith('(demo)') ? (
                <div className="class-card__code class-card__code--demo">Demo</div>
              ) : (
                <div className="class-card__code" aria-label={`Class code ${c.code}`} translate="no">
                  {c.code}
                </div>
              )}
              <div className="grow">
                <h3 className="class-card__name">{c.name}</h3>
                <p className="small muted">{c.teacherName} · {c.level === 'university' ? 'University' : 'School'}</p>
              </div>
              <ArrowRight size={18} aria-hidden />
            </Link>
          ))}
        </div>
      )}

      <p className="small muted row" style={{ marginTop: 28 }}>
        <Info size={15} aria-hidden /> Demo accounts are anonymous and tied to this browser.
      </p>
    </main>
  );
}
