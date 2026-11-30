/*
  TeacherDemoStart.tsx: /demo/teacher, the landing's "I'm a teacher" and "Open the teacher
  demo". It opens the demo teacher class (a copy of the Algebra demo material owned by this
  browser's anonymous teacher, created on the first visit) straight on its dashboard: packs,
  rules and report. No class list, no code, nothing to fill in.

  It stands outside the sidebar shell so nothing flashes before the dashboard. Teacher tools
  need the internet (the class lives in Firestore): offline, it says so and links back.
*/
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Banner, TypingDots } from '../../ui/components';
import { createClass, listMyClasses } from '../../data/remote';
import { demoByCode } from '../../demo';
import { refreshTeacherClasses } from '../../app/Shell';
import { getTeacherName, setTeacherName } from './TeacherHome';

/** The id of this browser's demo teacher class, created on first use. */
export async function openTeacherDemo(): Promise<string> {
  const classes = await listMyClasses();
  const existing = classes.find((c) => c.name.endsWith('(demo)'));
  if (existing) return existing.id;
  const d = demoByCode('DEMO42')!;
  setTeacherName(getTeacherName() || 'Ms. Diallo');
  const cls = await createClass({
    name: `${d.class.name} (demo)`,
    level: d.class.level,
    teacherName: 'Ms. Diallo',
    packs: d.packs.map((p) => ({ ...p, updatedAt: Date.now() })),
  });
  refreshTeacherClasses();
  return cls.id;
}

export function TeacherDemoStart() {
  const nav = useNavigate();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    openTeacherDemo().then(
      (id) => nav(`/teach/${id}?demo=1`, { replace: true }),
      (e) =>
        setError(
          navigator.onLine ? (e as Error).message || 'Could not open the demo class. Reload the page.' : 'Teacher tools need the internet. Reconnect and try again.',
        ),
    );
  }, [nav]);
  return (
    <main className="page page--narrow demo-start">
      {error ? (
        <>
          <Banner kind="warn">{error}</Banner>
          <p className="small" style={{ marginTop: 16 }}>
            <Link to="/">Back to Kalima</Link>
          </p>
        </>
      ) : (
        <TypingDots label="Opening the demo teacher class" />
      )}
    </main>
  );
}
