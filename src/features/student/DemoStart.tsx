/*
  DemoStart.tsx: /demo, the landing's "Try the demo". It joins the Algebra demo class
  (DEMO42, bundled in the app, so it also works offline) and opens its assignment in the
  workspace, so a visitor never sees the code screen. If joining fails, the join page
  takes over with the code already filled in.
*/
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { joinClass } from '../../data/sync';
import { TypingDots } from '../../ui/components';

const CODE = 'DEMO42';

export function DemoStart() {
  const nav = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void joinClass(CODE).then((r) => {
      if ('error' in r) return nav(`/join?code=${CODE}`, { replace: true });
      const pack = r.joined.packs.find((p) => p.kind === 'assignment') ?? r.joined.packs[0];
      nav(pack ? `/learn/${r.joined.id}/${pack.id}` : `/learn/${r.joined.id}`, { replace: true });
    });
  }, [nav]);
  return (
    <main className="page">
      <TypingDots label="Opening the demo class" />
    </main>
  );
}
