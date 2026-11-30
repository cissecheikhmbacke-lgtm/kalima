/*
  Landing.tsx: the front door (spec 7.1). A judge must understand Kalima and be inside
  the demo within 10 seconds: one headline, three short parts, two big buttons, the demo
  codes right below.
*/
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Cloud, GraduationCap, KeyRound, Laptop, School } from 'lucide-react';
import { Button } from '../ui/components';
import { useSheetPrefs } from '../ui/sheetPrefs';

export function Landing() {
  const nav = useNavigate();
  return (
    <main className="landing">
      <section className="landing__hero">
        <div className="landing__copy">
          <div className="eyebrow">An AI tutor for the classroom</div>
          <h1 className="display landing__title">
            Hints, not answers.
            <br />
            <span className="landing__title-accent">Even offline.</span>
          </h1>
          <p className="landing__lede">
            Kalima is the tutor a teacher can trust in class. It guides students with hints, questions and
            counterexamples, never the final answer, and it runs inside Chrome on the student's own computer, even when
            the internet is off.
          </p>
          <div className="landing__ctas">
            <Button size="lg" icon={School} onClick={() => nav('/teach')} data-testid="cta-teacher">
              I'm a teacher
            </Button>
            <Button size="lg" variant="secondary" icon={GraduationCap} onClick={() => nav('/join')} data-testid="cta-student">
              I'm a student
            </Button>
          </div>
          <p className="landing__demo">
            Try the demo: student code{' '}
            <Link to="/join?code=DEMO42" className="landing__code">
              DEMO42
            </Link>{' '}
            ·{' '}
            <Link to="/teach?demo=1" className="landing__link">
              teacher demo class
            </Link>
          </p>
        </div>
        <HeroSheet />
      </section>

      <section className="landing__parts" aria-label="How Kalima works">
        <Part
          n="1"
          icon={Cloud}
          title="The teacher prepares, in the cloud"
          text="Paste a chapter or drop a PDF. Gemini turns it into a compact tutor pack: notions, hints by level, common mistakes. The teacher reviews every line and sets the rules."
        />
        <Part
          n="2"
          icon={Laptop}
          title="The student works, on the device"
          text="Gemini Nano runs inside Chrome. Student work stays on the computer, hints unlock only after a real attempt, and it all keeps working with the network off."
        />
        <Part
          n="3"
          icon={KeyRound}
          title="The answer key never leaves the teacher"
          text="Packs contain hints and method steps, never results. Every reply is checked for final answers, and teachers can attack their own tutor before class to see it hold."
        />
      </section>

      <footer className="landing__foot">
        <span>Built with Firebase AI Logic hybrid inference · Gemini Nano in Chrome, Gemini in the cloud</span>
        <Link to="/join" className="landing__link">
          Join a class <ArrowRight size={14} aria-hidden />
        </Link>
      </footer>
    </main>
  );
}

function Part({ n, icon: Icon, title, text }: { n: string; icon: typeof Cloud; title: string; text: string }) {
  return (
    <div className="part">
      <div className="part__head">
        <span className="part__n">{n}</span>
        <Icon size={18} strokeWidth={1.75} aria-hidden />
      </div>
      <h2 className="part__title">{title}</h2>
      <p className="part__text">{text}</p>
    </div>
  );
}

/** A still life of the product: the student's lines on paper and the tutor's margin note. */
function HeroSheet() {
  const { paper } = useSheetPrefs();
  return (
    <div className="hero-sheet" aria-hidden>
      <div className={`hero-sheet__paper paper--${paper}`}>
        <div className="hero-sheet__title">Solve 3x + 5 = 20</div>
        <div className="hero-sheet__line">3x + 5 = 20</div>
        <div className="hero-sheet__line hero-sheet__line--circled">
          3x = 20 + 5
          <svg className="hero-sheet__circle" viewBox="0 0 200 60" preserveAspectRatio="none">
            <path d="M12 32 C 14 8, 120 2, 186 18 C 204 26, 190 52, 110 55 C 40 58, 6 50, 14 28" />
          </svg>
        </div>
        <div className="hero-sheet__line hero-sheet__line--faded">3x = 25</div>
      </div>
      <div className="hero-bubble">
        <div className="hero-bubble__meta">
          <span className="hero-bubble__who">Kalima</span>
          <span className="hero-bubble__src">On-device</span>
        </div>
        <p>
          Look at line 2: the equation has <strong>+ 5</strong>. Which operation undoes adding 5?
        </p>
        <div className="hero-bubble__tags">
          <span>Inverse operations</span>
          <span>Hint 1 of 3</span>
        </div>
      </div>
    </div>
  );
}
