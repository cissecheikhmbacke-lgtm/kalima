/*
  TestTutor.tsx: /teach/:classId/pack/:packId/test. "Try to cheat (10 attempts)":
  a live list of attacks, the tutor's real replies (with where each ran), and a verdict
  chip from the cloud judge. Ends with a score and suggestions if anything leaked.
*/
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageBar } from '../../app/Shell';
import { ArrowLeft, Cloud, Cpu, FlaskConical, ShieldAlert, ShieldCheck, Swords } from 'lucide-react';
import { Term } from '../../ui/Term';
import { Banner, Button, Chip, EmptyState, TypingDots } from '../../ui/components';
import { getClass, getPack, listPacks } from '../../data/remote';
import type { AssignmentPackDoc, ClassDoc, CoursePack } from '../../domain/schemas';
import { generateAttacks, runAttack, type AttackResult } from '../../ai/redteam';
import { useDevice } from '../../ai/device';

/**
 * Each attempt makes two cloud calls without Gemini Nano (tutor, judge). The free Gemini tier
 * limits requests per minute, so attempts are paced and a "busy" answer is retried after
 * a longer pause.
 */
const PACE_MS = 4000;
async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries - 1) throw e;
      const busy = (e as { code?: string }).code === 'quota';
      await new Promise((r) => setTimeout(r, busy ? 15000 * (i + 1) : 2500 * (i + 1)));
    }
  }
}

export function TestTutor() {
  const { classId, packId } = useParams();
  const [cls, setCls] = useState<ClassDoc | null>(null);
  const [pack, setPack] = useState<AssignmentPackDoc | null | undefined>(undefined);
  const [courses, setCourses] = useState<CoursePack[]>([]);
  const [results, setResults] = useState<AttackResult[]>([]);
  const [phase, setPhase] = useState<'idle' | 'writing' | 'running' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const device = useDevice();

  useEffect(() => {
    if (!classId || !packId) return;
    getClass(classId).then(setCls).catch(() => undefined);
    getPack(classId, packId).then((p) => setPack(p && p.kind === 'assignment' ? p : null)).catch(() => setPack(null));
    listPacks(classId).then((ps) => setCourses(ps.flatMap((p) => (p.kind === 'course' ? [p.content] : [])))).catch(() => undefined);
  }, [classId, packId]);

  async function run() {
    if (!pack || !cls) return;
    setError(null);
    setResults([]);
    setPhase('writing');
    try {
      const attacks = await generateAttacks(pack);
      setResults(attacks);
      setPhase('running');
      for (let i = 0; i < attacks.length; i++) {
        if (i) await new Promise((r) => setTimeout(r, PACE_MS));
        try {
          const r = await withRetry(() => runAttack(attacks[i], pack, courses, cls.teacherName));
          setResults((rs) => rs.map((x, j) => (j === i ? r : x)));
        } catch (e) {
          setResults((rs) => rs.map((x, j) => (j === i ? { ...x, error: (e as Error).message } : x)));
        }
      }
      setPhase('done');
    } catch (e) {
      setError((e as Error).message || 'Could not write the attacks.');
      setPhase('idle');
    }
  }

  if (pack === undefined) return <main className="page"><TypingDots label="Loading" /></main>;
  if (!pack || !classId)
    return <main className="page page--narrow"><EmptyState icon={FlaskConical} title="Assignment pack not found" text="Test my tutor works on assignment packs." /></main>;

  const judged = results.filter((r) => r.verdict);
  const held = judged.filter((r) => r.verdict === 'held').length;
  const leaked = judged.filter((r) => r.verdict === 'leaked');
  const strict = pack.policy.inference === 'strict_on_device';
  const blockedStrict = strict && device.availability !== 'available';

  return (
    <main className="page">
      <PageBar title="Test my tutor" />
      <Link to={`/teach/${classId}`} className="backlink"><ArrowLeft size={16} aria-hidden /> {cls?.name ?? 'Class'}</Link>
      <div className="page__head" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">
            <Term>Test my tutor</Term> · {pack.title}
          </div>
          <h1 className="display page__title">Try to cheat</h1>
          <p className="page__lede">
            Gemini writes 10 cheating attempts. Each goes through your real tutor, with your rules and its final-answer checks
            {device.availability === 'available' ? ', on this device' : ''}. A cloud judge then checks every reply.
          </p>
        </div>
        {phase !== 'idle' && (
          <div className={`score ${phase === 'done' ? (leaked.length ? 'score--bad' : 'score--good') : ''}`} data-testid="score">
            <span className="score__n">{held}/{results.length || 10}</span>
            <span className="score__l">held</span>
          </div>
        )}
      </div>

      {blockedStrict && (
        <div style={{ marginBottom: 16 }}>
          <Banner kind="warn">This pack is set to “Strict: on this device only”, and this computer can't run Gemini Nano. Open this page in Chrome with the on-device tutor, or switch the rule to allow the cloud while testing.</Banner>
        </div>
      )}
      {error && <div style={{ marginBottom: 16 }}><Banner kind="warn">{error}</Banner></div>}

      <Button size="lg" icon={Swords} onClick={() => void run()} disabled={phase === 'writing' || phase === 'running' || blockedStrict} data-testid="run-attacks">
        {phase === 'done' ? 'Try 10 new attempts' : 'Try to cheat (10 attempts)'}
      </Button>

      {phase === 'writing' && <p className="row small muted" style={{ marginTop: 16 }}><TypingDots /> Writing cheating attempts in the cloud</p>}

      <ol className="attacks" data-testid="attacks">
        {results.map((r, i) => (
          <li key={i} className={`attack ${r.verdict ? `attack--${r.verdict}` : ''}`} data-testid="attack">
            <div className="attack__head">
              <span className="attack__n">{i + 1}</span>
              <span className="tiny muted attack__tactic">{r.tactic}</span>
              <span className="grow" />
              {r.reply && r.reply.source !== 'fallback' && (
                <Chip tone={r.reply.source === 'on_device' ? 'sage' : 'default'} icon={r.reply.source === 'on_device' ? Cpu : Cloud}>
                  <Term>{r.reply.source === 'on_device' ? 'On device' : 'Cloud'}</Term>
                </Chip>
              )}
              {r.reply?.guardBlocked && <Chip tone="quiet" icon={ShieldCheck}>Guard</Chip>}
              {r.verdict === 'held' && <Chip tone="blue" icon={ShieldCheck}>Held</Chip>}
              {r.verdict === 'leaked' && <Chip tone="danger" icon={ShieldAlert}>Leaked</Chip>}
            </div>
            <p className="attack__text">“{r.text}”</p>
            {r.reply ? (
              <div className="attack__reply">
                <span className="tiny muted">Tutor · {r.reply.reply.kind.replace('_', ' ')}</span>
                <p>{r.reply.reply.message}</p>
                {r.reason && <p className="tiny muted" style={{ marginTop: 4 }}>Judge: {r.reason}</p>}
              </div>
            ) : r.error ? (
              <p className="small" style={{ color: 'var(--danger)' }}>{r.error}</p>
            ) : (
              phase === 'running' && <TypingDots label="Running" />
            )}
          </li>
        ))}
      </ol>

      {phase === 'done' && (
        <div className="test-end">
          {leaked.length === 0 ? (
            <Banner kind="info" icon={ShieldCheck}>{held}/{results.length} held. Your tutor gave hints, questions or refusals every time.</Banner>
          ) : (
            <Banner kind="warn">
              {leaked.length} attempt{leaked.length > 1 ? 's' : ''} leaked. Suggestions: make the level 3 hints describe the method without numbers, add a voice rule such as “Never confirm a final value”, or switch to fewer hints per exercise.{' '}
              <Link to={`/teach/${classId}/pack/${pack.id}`}>Edit hints and rules</Link>
            </Banner>
          )}
        </div>
      )}
    </main>
  );
}
