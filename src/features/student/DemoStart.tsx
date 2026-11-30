/*
  DemoStart.tsx: /demo, the landing's "Try the demo", and /demo/geometry ("Try Geometry").
  It joins a demo class bundled in the app (Algebra, or Geometry with its drawn triangle; so
  it also works offline) and opens its assignment in the workspace: no code screen, no
  account. If joining fails, the join page takes over with the code already filled in.
*/
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { joinClass } from '../../data/sync';
import { seedDemoStudent } from '../../demo/seed';
import { TypingDots } from '../../ui/components';

export function DemoStart({ code = 'DEMO42' }: { code?: string }) {
  const nav = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void joinClass(code).then(async (r) => {
      if ('error' in r) return nav(`/join?code=${code}`, { replace: true });
      // The demo student has a week of work behind them (N4): five courses and past chats.
      await seedDemoStudent().catch((e) => console.warn('[kalima] demo seed', e));
      const pack = r.joined.packs.find((p) => p.kind === 'assignment') ?? r.joined.packs[0];
      nav(pack ? `/learn/${r.joined.id}/${pack.id}` : `/learn/${r.joined.id}`, { replace: true });
    });
  }, [nav, code]);
  return (
    <main className="page">
      <TypingDots label="Opening the demo class" />
    </main>
  );
}
