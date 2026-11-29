/*
  Quiz.tsx: the revision practice quiz (spec 7.3). Five questions from the course pack,
  the same for every student, one at a time with the explanation after each answer.
  At the end: the score and an anonymous distribution ("You're in the top half of 14
  attempts"). Never names, never a ranking of people.
*/
import { useEffect, useState } from 'react';
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import { Button, Progress, TypingDots, cx } from '../../ui/components';
import type { CoursePackDoc } from '../../domain/schemas';
import { listQuizResults, withTimeout } from '../../data/remote';

export function Quiz({
  classId,
  pack,
  onClose,
  onResult,
}: {
  classId: string;
  pack: CoursePackDoc;
  onClose: () => void;
  onResult: (quizId: string, score: number, max: number) => void;
}) {
  const qs = pack.content.quiz;
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const q = qs[i];

  function choose(n: number) {
    if (picked !== null) return;
    setPicked(n);
    if (n === q.correctIndex) setScore((s) => s + 1);
  }
  function next() {
    if (i + 1 >= qs.length) {
      setDone(true);
      onResult(`${pack.id}-quiz`, score, qs.length);
    } else {
      setI(i + 1);
      setPicked(null);
    }
  }
  function again() {
    setI(0);
    setPicked(null);
    setScore(0);
    setDone(false);
  }

  if (!qs.length) return null;
  if (done) return <QuizResult classId={classId} packId={pack.id} score={score} max={qs.length} onAgain={again} onClose={onClose} />;

  return (
    <div className="quiz" data-testid="quiz">
      <div className="quiz__head">
        <div>
          <div className="eyebrow">Practice quiz · {pack.title}</div>
          <div className="small muted" style={{ marginTop: 2 }}>
            Question {i + 1} of {qs.length}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>Back to the tutor</Button>
      </div>
      <Progress value={(i + (picked !== null ? 1 : 0)) / qs.length} label="Quiz progress" />
      <h2 className="quiz__q">{q.question}</h2>
      <div className="quiz__choices" role="radiogroup" aria-label="Choices">
        {q.choices.map((c, n) => {
          const state = picked === null ? '' : n === q.correctIndex ? 'is-right' : n === picked ? 'is-wrong' : 'is-dim';
          return (
            <button key={n} type="button" role="radio" aria-checked={picked === n} className={cx('choice', state)} onClick={() => choose(n)} disabled={picked !== null} data-testid={`choice-${n}`}>
              <span className="choice__letter">{String.fromCharCode(65 + n)}</span>
              <span className="grow">{c}</span>
              {state === 'is-right' && <Check size={18} aria-label="Correct" />}
              {state === 'is-wrong' && <X size={18} aria-label="Not this one" />}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className={cx('quiz__expl', picked === q.correctIndex ? 'is-right' : 'is-wrong')} role="status">
          <strong>{picked === q.correctIndex ? 'Right.' : 'Not quite.'}</strong> {q.explanation}
        </div>
      )}
      <div className="quiz__foot">
        <Button variant="accent" iconRight={ArrowRight} disabled={picked === null} onClick={next} data-testid="quiz-next">
          {i + 1 >= qs.length ? 'See my score' : 'Next question'}
        </Button>
      </div>
      <Retry onAgain={again} hidden />
    </div>
  );
}

function Retry({ onAgain, hidden }: { onAgain: () => void; hidden?: boolean }) {
  if (hidden) return null;
  return (
    <Button variant="secondary" icon={RotateCcw} onClick={onAgain}>
      Try again
    </Button>
  );
}

function QuizResult({ classId, packId, score, max, onAgain, onClose }: { classId: string; packId: string; score: number; max: number; onAgain: () => void; onClose: () => void }) {
  const [dist, setDist] = useState<{ n: number; below: number } | 'offline' | null>(null);
  useEffect(() => {
    let alive = true;
    if (!navigator.onLine) {
      setDist('offline');
      return;
    }
    // Give the outbox a moment to send our own result, then read the anonymous scores.
    const t = setTimeout(() => {
      withTimeout(listQuizResults(classId, packId), 8000, 'Scores')
        .then((rs) => {
          if (!alive) return;
          const scores = rs.filter((r) => r.max === max).map((r) => r.score);
          setDist({ n: scores.length, below: scores.filter((s) => s < score).length });
        })
        .catch(() => alive && setDist('offline'));
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [classId, packId, score, max]);

  let line = '';
  if (dist && dist !== 'offline' && dist.n > 1) {
    const share = dist.below / dist.n;
    line =
      share >= 0.5
        ? `You're in the top half of ${dist.n} attempts.`
        : `${dist.n} attempts so far. The explanations show exactly where to look next.`;
  }
  return (
    <div className="quiz quiz--result" data-testid="quiz-result">
      <div className="eyebrow">Practice quiz</div>
      <div className="quiz__score">
        <span className="quiz__big">{score}</span>
        <span className="quiz__of">/ {max}</span>
      </div>
      <p className="muted">
        {score === max ? 'Every answer right. Well done.' : score >= max / 2 ? 'Good work. Review the questions you missed in the course outline.' : 'A good start. Pick a notion on the left and ask for a worked example.'}
      </p>
      <p className="small" style={{ marginTop: 10 }} data-testid="quiz-dist">
        {dist === null ? (
          <TypingDots label="Loading anonymous scores" />
        ) : dist === 'offline' ? (
          "You're offline: your score will be shared anonymously when you're back online."
        ) : (
          line || 'You are one of the first to try this quiz.'
        )}
      </p>
      <p className="tiny muted" style={{ marginTop: 4 }}>Scores are anonymous. Kalima never ranks named students.</p>
      <div className="row" style={{ marginTop: 20 }}>
        <Retry onAgain={onAgain} />
        <Button variant="accent" onClick={onClose}>Back to the tutor</Button>
      </div>
    </div>
  );
}
