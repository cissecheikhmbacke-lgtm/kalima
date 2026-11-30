/*
  TeacherHome.tsx: /teach. The teacher's classes (each with its join code in large type)
  and "New class". "Open the demo class" copies the DEMO42 material into a class owned by
  this browser's anonymous teacher, so judges can try every teacher feature.
*/
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Info, Plus, School } from 'lucide-react';
import { Banner, Button, Card, EmptyState, Field, Input, TypingDots } from '../../ui/components';
import { createClass, listMyClasses } from '../../data/remote';
import type { ClassDoc } from '../../domain/schemas';
import { demoByCode } from '../../demo';
import { useDevice } from '../../ai/device';
import { refreshTeacherClasses } from '../../app/Shell';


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

  async function openDemo() {
    setBusy(true);
    setError(null);
    try {
      const existing = classes?.find((c) => c.name.endsWith('(demo)'));
      if (existing) return nav(`/teach/${existing.id}`);
      const d = demoByCode('DEMO42')!;
      setTeacherName(getTeacherName() || 'Ms. Diallo');
      const cls = await createClass({
        name: `${d.class.name} (demo)`,
        level: d.class.level,
        teacherName: 'Ms. Diallo',
        packs: d.packs.map((p) => ({ ...p, updatedAt: Date.now() })),
      });
      refreshTeacherClasses();
      nav(`/teach/${cls.id}?demo=1`);
    } catch (e) {
      setError((e as Error).message || 'Could not create the demo class.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (params.get('demo') === '1' && classes) void openDemo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes]);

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

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <div className="eyebrow">Teacher</div>
          <h1 className="display page__title">Your classes</h1>
          <p className="page__lede">Prepare a tutor for each course and assignment. Students join with the class code.</p>
        </div>
        <div className="row">
          <Button variant="secondary" onClick={() => void openDemo()} disabled={busy || !device.online} data-testid="open-demo">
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
          action={<Button variant="secondary" onClick={() => void openDemo()} disabled={busy}>Open the demo class</Button>}
        />
      ) : (
        <div className="class-grid">
          {classes.map((c) => (
            <Link key={c.id} to={`/teach/${c.id}`} className="k-card k-card--link class-card" data-testid="teacher-class">
              <div className="class-card__code" aria-label={`Class code ${c.code}`}>{c.code}</div>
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
