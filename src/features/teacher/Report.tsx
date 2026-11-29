/*
  Report.tsx: the class report (spec 7.2, task 16). Anonymous events become a few numbers
  and charts, then one cloud call writes a 4-6 sentence summary with "What to re-teach
  tomorrow". The prompt only contains aggregated counts, never anything a student wrote.
*/
import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Cloud, FileText, ShieldCheck } from 'lucide-react';
import { Banner, Button, Chip, EmptyState, TypingDots } from '../../ui/components';
import { BarList, ChartFrame, Columns, LevelLegend, StackedBars } from '../../ui/charts';
import { listEvents, listQuestions, listQuizResults, type EventDoc, type QuestionDoc, type QuizResultDoc } from '../../data/remote';
import { buildReport, summaryPrompt } from '../../domain/report';
import type { ClassDoc, PackDoc } from '../../domain/schemas';
import { generate } from '../../ai/call';
import { reportModel } from '../../ai/models';
import { pickAuthorModel } from '../../ai/authorModelPick';
import { sampleClassData } from '../../demo/sampleEvents';
import { Questions } from './Questions';

export function Report({ cls, packs }: { cls: ClassDoc; packs: PackDoc[] }) {
  const [data, setData] = useState<{ events: EventDoc[]; quiz: QuizResultDoc[]; questions: QuestionDoc[] } | null>(null);
  const [sample, setSample] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDemo = cls.name.endsWith('(demo)');

  useEffect(() => {
    Promise.all([listEvents(cls.id), listQuizResults(cls.id), listQuestions(cls.id)])
      .then(([events, quiz, questions]) => setData({ events, quiz, questions }))
      .catch(() => {
        setData({ events: [], quiz: [], questions: [] });
        setError('Could not load the report. Check your connection.');
      });
  }, [cls.id]);

  const shown = useMemo(() => {
    if (!data) return null;
    if (sample) {
      const s = sampleClassData();
      return { events: s.events, quiz: s.quiz, questions: s.questions };
    }
    return data;
  }, [data, sample]);
  const report = useMemo(() => (shown ? buildReport(shown.events, shown.quiz, packs, shown.questions.length) : null), [shown, packs]);

  async function writeSummary() {
    if (!report) return;
    setBusy(true);
    setError(null);
    try {
      const r = await generate(reportModel(await pickAuthorModel()), summaryPrompt(report, cls.name, cls.teacherName));
      setSummary(r.text.trim());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!report) return <TypingDots label="Loading the report" />;
  const empty = report.sessions === 0 && report.quiz.attempts === 0;

  return (
    <div className="report" data-testid="report">
      <div className="report__note">
        <ShieldCheck size={16} aria-hidden />
        <span>Anonymous and aggregated. Kalima never grades or ranks students.</span>
        <span className="grow" />
        {(isDemo || empty) && (
          <label className="check">
            <input type="checkbox" checked={sample} onChange={(e) => { setSample(e.target.checked); setSummary(null); }} data-testid="sample-data" />
            <span>Show sample data</span>
          </label>
        )}
      </div>
      {sample && <Banner kind="info">Sample data: a simulated period of 24 students after one assignment. Uncheck to see your real class.</Banner>}
      {error && <Banner kind="warn">{error}</Banner>}

      {empty ? (
        <EmptyState icon={BarChart3} title="No activity yet" text={`Share the code ${cls.code} with your students. The report fills in as they use the tutor, even offline (events are sent when they reconnect).`} />
      ) : (
        <>
          <div className="stats">
            <Stat n={report.sessions} label="sessions" />
            <Stat n={report.hints} label="hints used" />
            <Stat n={report.checks} label="work checks" />
            <Stat n={report.refusals} label="answer requests refused" />
            <Stat n={report.questions} label="questions for you" />
          </div>

          <div className="summary-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3 className="section-title"><FileText size={18} aria-hidden /> Class summary</h3>
              <Button variant={summary ? 'secondary' : 'primary'} size="sm" icon={Cloud} onClick={() => void writeSummary()} disabled={busy} data-testid="write-summary">
                {summary ? 'Write again' : 'Write the class summary'}
              </Button>
            </div>
            {busy ? (
              <div style={{ marginTop: 10 }}><TypingDots label="Writing the summary" /></div>
            ) : summary ? (
              <>
                <p className="summary-card__text" data-testid="summary">{summary}</p>
                <Chip icon={Cloud}>Written in the cloud from anonymous totals</Chip>
              </>
            ) : (
              <p className="small muted" style={{ marginTop: 6 }}>Gemini reads only the totals below and suggests what to re-teach tomorrow.</p>
            )}
          </div>

          <div className="report__grid">
            <ChartFrame
              title="Hints used per exercise"
              sub="Split by hint level"
              legend={<LevelLegend />}
              table={<Table head={['Exercise', 'Level 1', 'Level 2', 'Level 3']} rows={report.hintsByExercise.map((h) => [h.title, ...h.levels.map(String)])} />}
            >
              <StackedBars rows={report.hintsByExercise.map((h) => ({ label: h.title.replace(/·.*$/, '').trim(), values: h.levels }))} />
            </ChartFrame>
            <ChartFrame title="Most frequent mistakes" sub="Spotted by “Check my work”" table={<Table head={['Mistake', 'Exercise', 'Times']} rows={report.topMistakes.map((m) => [m.label, m.exercise, String(m.count)])} />}>
              {report.topMistakes.length ? (
                <BarList rows={report.topMistakes.map((m) => ({ label: capitalize(m.label), sub: m.exercise.replace(/·.*$/, '').trim(), value: m.count }))} />
              ) : (
                <p className="small muted">No known mistake spotted yet.</p>
              )}
            </ChartFrame>
            <ChartFrame
              title="Practice quiz scores"
              sub={report.quiz.attempts ? `${report.quiz.attempts} attempts · average ${report.quiz.average!.toFixed(1)} / ${report.quiz.max}` : 'No attempts yet'}
              table={<Table head={['Score', 'Attempts']} rows={report.quiz.histogram.map((n, s) => [`${s} / ${report.quiz.max}`, String(n)])} />}
            >
              <Columns values={report.quiz.histogram} labels={report.quiz.histogram.map((_, s) => String(s))} unit="attempt" />
            </ChartFrame>
            {sample && (
              <div className="chart">
                <div className="chart__head"><div className="chart__title">Questions sent to you</div></div>
                <Questions questions={shown!.questions} packs={packs} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="stat">
      <div className="stat__n">{n}</div>
      <div className="stat__l">{label}</div>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table className="privacy__table">
      <thead>
        <tr>{head.map((h, i) => <th key={h} className={i ? 'num' : undefined}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : undefined}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}
