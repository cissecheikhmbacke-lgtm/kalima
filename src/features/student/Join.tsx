/*
  Join.tsx: the student enters a 6-character class code (spec 7.3). On success the packs
  are downloaded to this device and the page shows "Ready offline" with the pack list.
*/
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageBar } from '../../app/Shell';
import { ArrowRight, BookOpen, CircleCheck, PencilLine } from 'lucide-react';
import { Banner, Button, Card, Chip, TypingDots } from '../../ui/components';
import { joinClass, listJoined } from '../../data/sync';
import type { JoinedClass } from '../../data/db';

const LEN = 6;

export function Join() {
  const [params] = useSearchParams();
  const initial = (params.get('code') ?? '').toUpperCase().slice(0, LEN);
  const [chars, setChars] = useState<string[]>(() => Array.from({ length: LEN }, (_, i) => initial[i] ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<JoinedClass | null>(null);
  const [mine, setMine] = useState<JoinedClass[]>([]);
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const nav = useNavigate();
  const code = chars.join('');

  useEffect(() => {
    void listJoined().then(setMine);
    if (initial.length < LEN) refs.current[initial.length]?.focus();
  }, [initial.length]);

  async function submit(c = code) {
    if (c.length !== LEN || busy) return;
    setBusy(true);
    setError(null);
    const r = await joinClass(c);
    setBusy(false);
    if ('error' in r) setError(r.error);
    else {
      setJoined(r.joined);
      void listJoined().then(setMine);
    }
  }

  function setAt(i: number, v: string) {
    const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) {
      setChars((c) => c.map((x, j) => (j === i ? '' : x)));
      return;
    }
    const next = [...chars];
    for (let k = 0; k < clean.length && i + k < LEN; k++) next[i + k] = clean[k];
    setChars(next);
    const pos = Math.min(LEN - 1, i + clean.length);
    refs.current[pos]?.focus();
    if (next.join('').length === LEN) void submit(next.join(''));
  }

  function onKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !chars[i] && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < LEN - 1) refs.current[i + 1]?.focus();
    if (e.key === 'Enter') void submit();
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    setAt(0, e.clipboardData.getData('text'));
  }

  if (joined) return <Joined joined={joined} onOpen={() => nav(`/learn/${joined.id}`)} />;

  return (
    <main className="page page--narrow join">
      <PageBar title="Join a class" />
      <div className="join__card">
        <div className="eyebrow">Student</div>
        <h1 className="display page__title">Join your class</h1>
        <p className="page__lede">Type the 6-character code your teacher gave you. The class material downloads to this computer, so you can keep working offline.</p>
        <form
          className="code-boxes"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {chars.map((c, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="code-box"
              value={c}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              aria-label={`Code character ${i + 1}`}
              maxLength={LEN}
              onChange={(e) => setAt(i, e.target.value)}
              onKeyDown={(e) => onKey(i, e)}
              onPaste={onPaste}
              onFocus={(e) => e.target.select()}
              data-testid={`code-${i}`}
            />
          ))}
        </form>
        <div className="join__actions">
          <Button size="lg" iconRight={ArrowRight} disabled={code.length !== LEN || busy} onClick={() => void submit()} data-testid="join-submit">
            {busy ? 'Joining' : 'Join class'}
          </Button>
          {busy && <TypingDots label="Joining" />}
        </div>
        {error && (
          <div style={{ marginTop: 16 }}>
            <Banner kind="warn">{error}</Banner>
          </div>
        )}
        <p className="small muted" style={{ marginTop: 20 }}>
          No code? Try the demo class <button className="linklike" translate="no" onClick={() => void submit('DEMO42')}>DEMO42</button> (algebra),{' '}
          <button className="linklike" translate="no" onClick={() => void submit('GEO305')}>GEO305</button> (geometry, with drawings) or{' '}
          <button className="linklike" translate="no" onClick={() => void submit('ALGO24')}>ALGO24</button> (algorithms, strict on-device rule).
        </p>
      </div>

      {mine.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <h2 className="section-title">Your classes on this computer</h2>
          <div className="stack" style={{ marginTop: 12 }}>
            {mine.map((j) => (
              <Link key={j.id} to={`/learn/${j.id}`} className="k-card k-card--link class-row">
                <div className="grow">
                  <strong>{j.cls.name}</strong>
                  <div className="small muted">{j.cls.teacherName} · {j.packs.length} packs</div>
                </div>
                <Chip tone="ok" icon={CircleCheck}>Ready offline</Chip>
                <ArrowRight size={18} aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function Joined({ joined, onOpen }: { joined: JoinedClass; onOpen: () => void }) {
  return (
    <main className="page page--narrow join">
      <PageBar title="Joined" />
      <Card className="joined" data-testid="joined">
        <div className="joined__check" aria-hidden>
          <CircleCheck size={28} strokeWidth={1.75} />
        </div>
        <div className="eyebrow">Ready offline</div>
        <h1 className="display page__title">{joined.cls.name}</h1>
        <p className="muted">
          {joined.cls.teacherName} · everything below is saved on this computer.
        </p>
        <ul className="joined__packs">
          {joined.packs.map((p) => (
            <li key={p.id}>
              {p.kind === 'assignment' ? (
                <PencilLine size={17} color="var(--ember-text)" aria-hidden />
              ) : (
                <BookOpen size={17} color="var(--sage-text)" aria-hidden />
              )}
              <span className="grow">{p.title}</span>
              <span className="tiny muted">{p.kind === 'assignment' ? 'Assignment' : 'Course'}</span>
              <CircleCheck size={16} color="var(--ok)" aria-label="Saved" />
            </li>
          ))}
        </ul>
        <Button size="lg" iconRight={ArrowRight} onClick={onOpen} data-testid="open-class">
          Open class
        </Button>
      </Card>
    </main>
  );
}
