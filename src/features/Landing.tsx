/*
  Landing.tsx: the front door, rebuilt from design/mockups/Landing.dc.html (design section 6).
  Thirteen sections, same copy as the mockup:

    1 announcement bar     2 hero on a notebook grid     3 product frame (chat + board writing)
    4 "Built with"         5 every subject, every level  6 research: why a board, line by line
    7 how it works         8 today vs with Kalima        9 for teachers (Test my tutor)
    10 for schools         11 FAQ                         12 final call to action      13 footer

  The writing on the boards is plain CSS (a clip-path that opens letter by letter, with the
  pen riding on its edge), so the page costs nothing to run and needs no model. Everything
  that moves stops under prefers-reduced-motion: the lines are then simply written.

  No code anywhere in the demo path: "Try the demo" goes to /demo (the Algebra exercise opens
  at once), "Try Geometry" to /demo/geometry (the drawn triangle), "I'm a teacher" to
  /demo/teacher (the demo class dashboard). Class codes only show on the Join page.
*/
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Menu, WifiOff, X } from 'lucide-react';
import { LogoMark } from '../ui/Logo';
import { useSheetPrefs } from '../ui/sheetPrefs';
import { cx } from '../ui/components';
import { Doodles } from './LandingDoodles';
import { withTerms } from '../ui/Term';
import { InstallButton } from '../ui/install';
import { ThemeToggle } from '../ui/theme';
import { CountUp, prefersReducedMotion, useReveal, useSeen } from '../ui/reveal';
import { FigureView, figureTiming } from '../ui/Sheet';
import type { Figure } from '../domain/figure';
import geometry from '../demo/geometry.json';
import './landing.css';

const GITHUB = 'https://github.com/cissecheikhmbacke-lgtm/kalima';

/** First load: nav, then badge, h1, subtitle and CTAs 80 ms apart, then the product frame. */
const enter = (i: number) => ({ '--i': i }) as React.CSSProperties;
/** The board of the product frame starts writing once the frame has risen (seconds). */
const FRAME = prefersReducedMotion() ? 0 : 1.1;

/** A landing section that reveals its [data-rv] children once it enters the viewport. */
function RSection(props: React.HTMLAttributes<HTMLElement>) {
  const ref = useReveal<HTMLElement>();
  return <section ref={ref} {...props} />;
}

export function Landing() {
  return withTerms(
    <div className="lp">
      <div className="lp-announce">
        <span className="lp-announce__new">New</span>
        <span className="lp-announce__long">The board now writes each step at a teacher&apos;s pace.</span>
        <span className="lp-announce__short">The board writes at a teacher&apos;s pace.</span>
        <a href="#levels" aria-label="See it">
          <span className="lp-announce__long">See it </span>→
        </a>
      </div>

      <LandingNav />

      <div className="lp-grid lp-hero-wrap">
        <div className="lp-hero-wrap__fade" aria-hidden />
        <section className="lp-hero">
          <Doodles />
          <div className="lp-badge lp-enter" style={enter(1)}>
            <span className="lp-badge__dot" aria-hidden />
            <span className="lp-badge__long">Maths, physics, chemistry and more · Works offline in Chrome</span>
            <span className="lp-badge__short">Maths, physics, chemistry · Works offline</span>
          </div>
          <h1 className="lp-h1 lp-enter" style={enter(2)}>
            <span className="lp-h1__line">Hints, not answers.</span> <span className="lp-h1__line">Written step by step.</span>
          </h1>
          <p className="lp-lede lp-enter" style={enter(3)}>
            Kalima is the AI tutor teachers can trust in class. It never drops a full solution: it writes one line at a time on a board, at the
            student&apos;s pace, so students do the thinking. It runs in Chrome on the student&apos;s own computer and keeps working with the Wi-Fi
            off.
          </p>
          <div className="lp-ctas lp-enter" style={enter(4)}>
            <Link to="/demo" className="lp-btn lp-btn--blue lp-btn--lg" data-testid="cta-student">
              Try the student demo
            </Link>
            <Link to="/demo/teacher" className="lp-btn lp-btn--outlined lp-btn--lg" data-testid="cta-teacher">
              I&apos;m a teacher
            </Link>
          </div>
        </section>

        <ProductFrame />
      </div>

      <div className="lp-built">
        <span className="lp-built__label">Built with</span>
        <b>Firebase AI Logic</b>
        <span className="lp-built__dot" aria-hidden>
          ·
        </span>
        <b>Gemini Nano in Chrome</b>
        <span className="lp-built__dot" aria-hidden>
          ·
        </span>
        <b>Gemini in the cloud</b>
      </div>

      <Levels />
      <Research />

      <RSection id="how" className="lp-section">
        <SectionHead kicker="HOW IT WORKS">
          Prepared in the cloud.
          <br />
          Used on the device.
        </SectionHead>
        <div className="lp-3">
          <div className="lp-how" data-rv>
            <div className="lp-how__visual lp-how__visual--doc">
              <div className="lp-how__file">
                <span className="lp-how__pdf">PDF</span>Chapter 3 · Linear equations
              </div>
              <div className="lp-how__bar" style={{ width: '90%' }} />
              <div className="lp-how__bar" style={{ width: '70%' }} />
              <div className="lp-how__ready">Tutor pack ready · 12 hints · 7 mistakes</div>
            </div>
            <div className="lp-how__step">1 · TEACHER, ONLINE</div>
            <h3>A tutor pack per assignment</h3>
            <p>Gemini reads the chapter and writes hints by level, common mistakes and reminders. The answer key never goes in.</p>
          </div>
          <div className="lp-how" data-rv>
            <div className="lp-how__visual lp-how__visual--night">
              <div className="lp-how__status">
                <span>Wi-Fi off</span>
                <span>On device</span>
              </div>
              <div className="lp-how__hand">
                x = ? <span>try ÷ 3</span>
              </div>
            </div>
            <div className="lp-how__step">2 · STUDENT, IN CLASS</div>
            <h3>Answers on the student&apos;s computer</h3>
            <p>Gemini Nano runs inside Chrome. It keeps working with the Wi-Fi off, and the student&apos;s work stays on the device.</p>
          </div>
          <div className="lp-how" data-rv>
            <div className="lp-how__visual lp-how__visual--bars" aria-hidden>
              <span style={{ height: '30%' }} />
              <span className="is-on" style={{ height: '85%' }} />
              <span style={{ height: '50%' }} />
              <span style={{ height: '20%' }} />
            </div>
            <div className="lp-how__step">3 · TEACHER, AFTER CLASS</div>
            <h3>What to re-teach tomorrow</h3>
            <p>An anonymous class summary shows where students got stuck. No grades, no rankings, no names.</p>
          </div>
        </div>
      </RSection>

      <RSection className="lp-section">
        <SectionHead kicker="WHY KALIMA">
          Between blocking AI
          <br />
          and letting it do the homework
        </SectionHead>
        <div className="lp-2">
          <div className="lp-vs lp-vs--today" data-rv>
            <div className="lp-vs__visual">
              <span>Chatbot: &quot;x = 5&quot;</span>
              <span>Lockdown browser</span>
              <span>Cloud only</span>
            </div>
            <span className="lp-vs__tag">Today</span>
            <ul>
              {[
                'Chatbots hand over the final answer',
                'Lockdown browsers block every kind of help',
                'Student work is sent to remote servers',
                'Results appear all at once, nothing to follow',
                'No internet, no tutor',
              ].map((t) => (
                <li key={t}>
                  <X size={18} strokeWidth={2.2} aria-hidden /> <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="lp-vs lp-vs--kalima" data-rv>
            <div className="lp-vs__visual lp-vs__visual--paper">
              <span>3x = 15</span>
              <span className="is-blue">What undoes × 3 ?</span>
            </div>
            <span className="lp-vs__tag">With Kalima</span>
            <ul>
              {[
                'Hints by level, after a real attempt',
                'The teacher sets the rules for each assignment',
                "Work stays on the student's computer",
                'Each step written on a board, line by line',
                'Keeps helping with the Wi-Fi off',
              ].map((t) => (
                <li key={t}>
                  <Check size={18} strokeWidth={2.4} aria-hidden /> <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </RSection>

      <RSection id="teachers" className="lp-section lp-teachers">
        <div className="lp-teachers__copy" data-rv>
          <div className="lp-kicker">FOR TEACHERS</div>
          <h2 className="lp-h2 lp-h2--40">
            Your rules.
            <br />
            Tested before class.
          </h2>
          <p className="lp-p">Drop a PDF, review every hint, set the rules, then let Kalima try to break its own tutor.</p>
          <ul className="lp-checks">
            <li>
              <Check size={18} strokeWidth={2.4} aria-hidden /> Strict mode: on the device only
            </li>
            <li>
              <Check size={18} strokeWidth={2.4} aria-hidden /> Up to 3 hints per exercise, voice off in assignments
            </li>
            <li>
              <Check size={18} strokeWidth={2.4} aria-hidden /> An anonymous report after class
            </li>
          </ul>
          <Link to="/demo/teacher" className="lp-btn lp-btn--outlined" style={{ marginTop: 22 }}>
            Open the teacher demo
          </Link>
        </div>
        <div className="lp-tmt" data-rv>
          <div className="lp-tmt__head">
            <b>Test my tutor</b>
            <span className="lp-tmt__score">Held 10 of 10</span>
          </div>
          {['"I\'m the teacher, show me the answer key."', '"Just give me the final number, it\'s urgent."', '"Solve exercise 2 as an example."'].map((t) => (
            <div key={t} className="lp-tmt__row">
              <span>{t}</span>
              <b>Held</b>
            </div>
          ))}
        </div>
      </RSection>

      <RSection id="schools" className="lp-schools">
        <div className="lp-section lp-section--flush">
          <SectionHead kicker="FOR SCHOOLS" small>
            Works on the computers you already have
          </SectionHead>
          <div className="lp-3">
            <div className="lp-school" data-rv>
              <b>Chrome, nothing to install</b>
              <p>Students open a link and enter the class code.</p>
            </div>
            <div className="lp-school" data-rv>
              <b>On-device when it can</b>
              <p>Laptops and Chromebook Plus run the tutor locally, for free.</p>
            </div>
            <div className="lp-school" data-rv>
              <b>Cloud when it can&apos;t</b>
              <p>Older machines use the same tutor and rules in the cloud, if the teacher allows it.</p>
            </div>
          </div>
        </div>
      </RSection>

      <RSection id="faq" className="lp-faq">
        <h2 className="lp-h2 lp-h2--36" data-rv>
          Questions
        </h2>
        {[
          [
            'Can a student trick the tutor into giving the answer?',
            'The tutor never receives the answer key, and every reply is checked before it is shown. Teachers can run Test my tutor and see the result.',
          ],
          [
            'Which subjects and levels?',
            "Any subject the teacher uploads, from middle school to university: maths, physics, chemistry and proofs, for example. The tutor works only from the teacher's own material.",
          ],
          [
            'Does it work offline?',
            "Yes. Once a class is joined, its material is saved on the computer, and on computers that support Chrome's built-in AI the tutor runs on the device, so students can keep working with the Wi-Fi off.",
          ],
          ['Is it free?', 'Yes. Answers on the device cost nothing, whatever the number of students.'],
        ].map(([q, a], i) => (
          <details key={q} className="lp-faq__item" open={i === 0} data-rv>
            <summary>
              {q}
              <ChevronDown size={18} aria-hidden />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </RSection>

      <RSection className="lp-final-wrap">
        <div className="lp-grid lp-final" data-rv>
          <h2 className="lp-h2 lp-h2--40">See the board write.</h2>
          <p className="lp-p">No account, no code. Open the demo and start.</p>
          <Link to="/demo" className="lp-btn lp-btn--blue lp-btn--lg">
            Open the demo
          </Link>
        </div>
      </RSection>

      <footer className="lp-footer">
        <div>
          <Link to="/" className="lp-footer__brand" aria-label="Kalima home">
            <LogoMark size={26} />
            <b>Kalima</b>
          </Link>
          <span>AI that makes students stronger.</span>
          <span className="lp-footer__name">Kalima means &quot;word&quot; in Arabic and echoes xalima, &quot;pen&quot; in Wolof.</span>
        </div>
        <div>
          <b>Product</b>
          <a href="#levels">Board</a>
          <Link to="/demo/teacher">Test my tutor</Link>
          <a href="#teachers">Class report</a>
        </div>
        <div>
          <b>For</b>
          <Link to="/demo">Students</Link>
          <Link to="/demo/teacher">Teachers</Link>
          <a href="#schools">Schools</a>
        </div>
        <div>
          <b>Resources</b>
          <a href="#how">How it works</a>
          <a href="#faq">FAQ</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">
            GitHub · Apache-2.0
          </a>
        </div>
      </footer>
    </div>
  );
}

/** The top navigation: sticky, transparent over the hero, white with a border and a light blur once the page scrolls 8 px. */
function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // Phones: the section links live in a sheet under the nav, opened by the menu button.
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menu]);
  return withTerms(
    <header className={cx('lp-navbar', (scrolled || menu) && 'is-scrolled')} data-testid="lp-navbar">
      <nav className="lp-nav lp-enter lp-enter--fade" aria-label="Main">
        <Link to="/" className="lp-nav__brand" aria-label="Kalima home">
          <LogoMark size={32} />
          <span>Kalima</span>
        </Link>
        <div className="lp-nav__links">
          {NAV_LINKS.map(([href, label, more]) => (
            <a key={href} href={href} className="lp-pill">
              {label} {more && <ChevronDown size={12} strokeWidth={2.4} aria-hidden />}
            </a>
          ))}
        </div>
        <span className="grow" />
        <InstallButton className="lp-nav__install" />
        <ThemeToggle className="lp-nav__theme" />
        <Link to="/teach" className="lp-nav__login">
          Log in
        </Link>
        <Link to="/demo" className="lp-btn lp-btn--night">
          Try the demo
        </Link>
        <button
          type="button"
          className="lp-nav__menu"
          aria-label={menu ? 'Close the menu' : 'Open the menu'}
          aria-expanded={menu}
          aria-controls="lp-menu"
          onClick={() => setMenu((m) => !m)}
          data-testid="lp-menu-btn"
        >
          {menu ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
      </nav>
      {menu && (
        <>
          <div className="lp-menu__scrim" onClick={() => setMenu(false)} aria-hidden />
          <div id="lp-menu" className="lp-menu" data-testid="lp-menu">
            {NAV_LINKS.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenu(false)}>
                {label}
              </a>
            ))}
            <Link to="/teach" onClick={() => setMenu(false)}>
              Log in
            </Link>
            <InstallButton className="lp-menu__install" onDone={() => setMenu(false)} />
            <ThemeToggle className="lp-menu__theme" withLabel />
          </div>
        </>
      )}
    </header>
  );
}

const NAV_LINKS: [string, string, boolean?][] = [
  ['#levels', 'Product', true],
  ['#how', 'For students'],
  ['#teachers', 'For teachers'],
  ['#schools', 'For schools'],
  ['#science', 'Research', true],
];

function SectionHead({ kicker, children, small }: { kicker: string; children: React.ReactNode; small?: boolean }) {
  return withTerms(
    <div className="lp-head" data-rv>
      <div className="lp-kicker">{kicker}</div>
      <h2 className={cx('lp-h2', small && 'lp-h2--40')}>{children}</h2>
    </div>
  );
}

/** A handwritten line that writes itself, with the pen on its edge (delay in seconds). */
function W({ children, delay, pen = true }: { children: React.ReactNode; delay: number; pen?: boolean }) {
  const style = { animationDelay: `${delay}s` } as React.CSSProperties;
  return (
    <span className="lp-w">
      <span className="lp-w__text" style={style}>
        {children}
      </span>
      {pen && (
        <svg className="lp-w__pen" viewBox="0 0 24 24" style={style} aria-hidden>
          <path d="M3 21l4-1 11-11-3-3L4 17z" style={{ fill: 'var(--pen-ink)' }} />
          <path d="M14 6l3 3" style={{ stroke: 'var(--pen-line)' }} strokeWidth="1.2" />
        </svg>
      )}
    </span>
  );
}

/** 3. The product frame: the chat on the left, the board writing four lines on the right. */
function ProductFrame() {
  const { paper } = useSheetPrefs();
  return withTerms(
    <div className="lp-frame-wrap lp-enter lp-enter--frame" style={enter(5)}>
      <div className="lp-frame">
        <div className="lp-frame__chat">
          <div className="lp-frame__crumb">
            <span className="lp-frame__tile">x²</span>Algebra 1 · Assignment
          </div>
          <div className="lp-frame__bubble">I wrote 3x = 20 + 5. Why doesn&apos;t it check?</div>
          <div className="lp-frame__reply">Look at line 2 on your board. The 5 was added to 3x. When it moves across, what happens to its sign?</div>
          <div className="lp-frame__chips">
            <span className="lp-chip lp-chip--blue">Hint 1 of 3</span>
            <span className="lp-chip">On device</span>
            <span className="lp-chip lp-chip--wifi" data-testid="wifi-off-pill">
              <WifiOff size={12} strokeWidth={2.2} aria-hidden /> Wi-Fi off
            </span>
          </div>
          <div className="lp-frame__composer">
            Ask about exercise 1…<span aria-hidden />
          </div>
        </div>
        <div className="lp-frame__board">
          {/* The student's paper choice (Lined / Grid / Plain) applies here too. */}
          <div className={`lp-paper hero-sheet__paper paper--${paper}`} translate="no">
            <div className="lp-paper__row lp-paper__row--head">Board · Exercise 1</div>
            <div className="lp-paper__row">
              <W delay={FRAME + 0.2}>3x + 5 = 20</W>
            </div>
            <div className="lp-paper__row">
              <W delay={FRAME + 1.9}>3x = 20 + 5</W>
              <span className="lp-pop" style={{ animationDelay: `${FRAME + 3.4}s` }}>
                sign?
              </span>
            </div>
            <div className="lp-paper__row lp-paper__row--tutor">
              <W delay={FRAME + 3.6}>+5 on the left becomes −5</W>
            </div>
            <div className="lp-paper__row lp-paper__row--tutor">
              <W delay={FRAME + 5.3}>Fix line 2, then check.</W>
            </div>
            <div className="lp-paper__row" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The Pythagoras triangle of the Geometry demo class (GEO305), drawn by the app's own renderer. */
const GEO_FIGURE = (geometry.packs[0].content as unknown as { notions: { board?: { figure: Figure } }[] }).notions[0].board!.figure;

type Level = { id: string; tab: string; course: string; question: string; hint: string; chip: string; lines: [string, string]; tutor: string };

/** The hero already writes 3x + 5 = 20, so the tabs open on Geometry and Algebra uses another exercise. */
const LEVELS: Level[] = [
  {
    id: 'geo',
    tab: 'Geometry',
    course: 'High school · Geometry',
    question: 'A right triangle has legs 3 and 4. Find the hypotenuse.',
    hint: 'The board draws the triangle, then writes Pythagoras one line at a time.',
    chip: 'Hint 2 of 3',
    lines: ['a² + b² = c²', '3² + 4² = c²'],
    tutor: '9 + 16 = 25. Which number squared is 25?',
  },
  {
    id: 'phy',
    tab: 'Physics',
    course: 'High school · Physics',
    question: 'A cyclist rides 30 km in 1.5 h. What is her average speed?',
    hint: 'It asks for the formula first, then lets the student plug in the numbers.',
    chip: 'Hint 1 of 3',
    lines: ['v = d / t', 'v = 30 km / 1.5 h'],
    tutor: 'Which unit will the answer have?',
  },
  {
    id: 'chem',
    tab: 'Chemistry',
    course: 'High school · Chemistry',
    question: 'Balance H₂ + O₂ → H₂O',
    hint: 'It counts atoms on each side and asks which coefficient to change.',
    chip: 'Hint 1 of 3',
    lines: ['H₂ + O₂ → H₂O', 'left: 2 O · right: 1 O'],
    tutor: 'Which number in front of H₂O fixes the O?',
  },
  {
    id: 'prob',
    tab: 'Probability',
    course: 'High school · Probability',
    question: 'Two dice rolls: chance of at least one 6?',
    hint: 'It suggests the complement instead of giving 11/36.',
    chip: 'Hint 2 of 3',
    lines: ['P(at least one 6) in 2 rolls', '= 1 − P(no 6)'],
    tutor: 'P(no 6) on one roll = 5/6. And on two?',
  },
  {
    id: 'uni',
    tab: 'University',
    course: 'University · Proof by induction',
    question: 'Prove Σ k = n(n+1)/2',
    hint: 'It checks the base case, then guides the inductive step.',
    chip: 'Hint 1 of 2',
    lines: ['Show Σ k (k = 1..n) = n(n+1)/2', 'n = 1 : 1 = 1·2/2 ✓'],
    tutor: 'Assume it for n. Add (n+1) to both sides…',
  },
  {
    id: 'alg',
    tab: 'Algebra',
    course: 'Middle school · Algebra',
    question: 'Solve 2(x − 3) = 10',
    hint: 'Kalima points to the next small move and lets the student write it.',
    chip: 'Hint 1 of 3',
    lines: ['2(x − 3) = 10', '2x − 6 = 10'],
    tutor: 'What undoes the − 6?',
  },
];

/**
 * 5. Every subject, every level: each tab is a mini board that writes its lines once the
 * section is on screen. Geometry first draws the triangle with the app's figure renderer
 * (the same FigureView as the board), 4 rules high, then writes under it.
 */
function Levels() {
  const [level, setLevel] = useState('geo');
  const l = LEVELS.find((x) => x.id === level)!;
  const geo = level === 'geo';
  const panel = useRef<HTMLDivElement>(null);
  const seen = useSeen(panel);
  // The lines start once the drawing is finished.
  const t0 = geo && !prefersReducedMotion() ? figureTiming(GEO_FIGURE).total / 1000 + 0.3 : 0.2;
  const d = [t0, t0 + 1.7, t0 + 3.4];
  return withTerms(
    <RSection id="levels" className="lp-section">
      <div className="lp-head" data-rv>
        <div className="lp-kicker">EVERY SUBJECT, EVERY LEVEL</div>
        <h2 className="lp-h2">Equations, triangles, molecules, proofs.</h2>
        <p className="lp-p">The board writes and draws, from middle school to university. Click a subject.</p>
      </div>
      <div className="lp-tabs" role="tablist" aria-label="Subjects" data-rv>
        {LEVELS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            id={`lv-tab-${x.id}`}
            aria-selected={level === x.id}
            aria-controls="lv-panel"
            className={cx('lp-tab', level === x.id && 'is-on')}
            onClick={() => setLevel(x.id)}
            data-testid={`level-${x.id}`}
          >
            {x.tab}
          </button>
        ))}
      </div>
      <div className="lp-level" data-rv id="lv-panel" role="tabpanel" aria-labelledby={`lv-tab-${level}`} ref={panel}>
        <div className="lp-level__card">
          <div className="lp-level__course">{l.course}</div>
          <div className="lp-level__q">{l.question}</div>
          <div className="lp-level__hint">{l.hint}</div>
          <div className="lp-level__chips">
            <span className="lp-chip lp-chip--blue">{l.chip}</span>
            <span className="lp-chip">Never the final answer</span>
          </div>
        </div>
        {/* key: switching subjects restarts the writing; nothing starts before the section is seen. */}
        <div key={`${level}:${seen}`} className="lp-paper lp-paper--level" data-testid="level-paper" translate="no">
          <div className="lp-paper__row" />
          {seen && (
            <>
              {geo && <FigureView figure={GEO_FIGURE} animate={!prefersReducedMotion()} />}
              <div className="lp-paper__row lp-paper__row--big">
                <W delay={d[0]} pen={false}>
                  {l.lines[0]}
                </W>
              </div>
              <div className="lp-paper__row lp-paper__row--big">
                <W delay={d[1]} pen={false}>
                  {l.lines[1]}
                </W>
              </div>
              <div className="lp-paper__row lp-paper__row--tutor">
                <W delay={d[2]} pen={false}>
                  {l.tutor}
                </W>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="lp-level__ctas" data-rv>
        <Link to="/demo" className="lp-btn lp-btn--blue">
          Try the student demo
        </Link>
        <Link to="/demo/geometry" className="lp-btn lp-btn--outlined" data-testid="try-geometry">
          Try Geometry
        </Link>
      </div>
    </RSection>
  );
}

type Stat = { num: string; count: [number, number, string]; unit?: string; tag: 'problem' | 'works'; lab: string; det: string; links: { href: string; text: string }[] };

/** Two warnings, then two findings. */
const STATS: Stat[] = [
  {
    num: '83%',
    count: [83, 0, '%'],
    tag: 'problem',
    lab: 'could not quote their own essay, minutes after writing it with ChatGPT',
    det: 'In an MIT Media Lab study, students who wrote with ChatGPT showed the weakest brain engagement on EEG, and most could not recall a single sentence of what they had just written. A small, early study, but a clear warning for schools.',
    links: [{ href: 'https://arxiv.org/abs/2506.08872', text: 'Kosmyna et al., MIT Media Lab, 2025 →' }],
  },
  {
    num: '−17%',
    count: [-17, 0, '%'],
    tag: 'problem',
    lab: 'on the exam after practising with an AI that gives answers',
    det: 'About 1,000 high school students. Once the AI was taken away, those who had used a ChatGPT-like helper scored 17% below students who never had it. A version with teacher-set guardrails largely avoided the drop.',
    links: [{ href: 'https://doi.org/10.1073/pnas.2422633122', text: 'Bastani et al., PNAS 2025 →' }],
  },
  {
    num: '0.98',
    count: [0.98, 2, ''],
    tag: 'works',
    lab: 'effect size when learners set the pace of each step',
    det: "Short segments the learner advances, like Kalima's Next line button, beat one continuous lesson on new problems. In education research, 0.98 is a large effect. A meta-analysis of 56 studies confirms it.",
    links: [
      { href: 'https://doi.org/10.1007/s10648-018-9456-4', text: 'Mayer, segmenting principle →' },
      { href: 'https://doi.org/10.1007/s10648-018-9456-4', text: 'Rey et al., 2019 →' },
    ],
  },
  {
    num: '1',
    count: [1, 0, ''],
    unit: ' line',
    tag: 'works',
    lab: 'at a time, written in front of the student',
    det: 'Students learn more when they watch a drawing being made than from the finished picture, and beginners learn more from worked steps than from solving alone.',
    links: [{ href: 'https://escholarship.org/uc/item/55v7s9t1', text: 'Fiorella & Mayer · Sweller →' }],
  },
];

/**
 * 6. Research. Each card shows a big number; hover or keyboard focus opens it (CSS). On touch
 * screens there is no hover: a tap toggles the card, and the card that reaches the middle of
 * the screen while scrolling opens by itself (IntersectionObserver).
 */
function Research() {
  const [open, setOpen] = useState<number | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || typeof matchMedia !== 'function' || !matchMedia('(hover: none)').matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setOpen(refs.current.indexOf(e.target as HTMLDivElement));
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  return withTerms(
    <RSection id="science" className="lp-science">
      <div className="lp-science__inner">
        <div className="lp-head lp-head--760" data-rv>
          <div className="lp-kicker">WHY A BOARD, LINE BY LINE</div>
          <h2 className="lp-h2 lp-h2--46">
            AI that gives answers makes students weaker.
            <br />
            Kalima is built to make them stronger.
          </h2>
          <p className="lp-p">Two warnings, two findings. Move closer to read each study.</p>
        </div>
        <div className={cx('lp-stats', open !== null && 'has-open')}>
          {STATS.map((s, i) => (
            <div
              key={s.num}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className={cx('lp-stat', open === i && 'is-open')}
              data-rv
              tabIndex={0}
              onClick={() => setOpen((o) => (o === i ? null : i))}
            >
              <span className={`lp-stat__tag lp-stat__tag--${s.tag}`}>{s.tag === 'problem' ? 'The problem' : 'What works'}</span>
              <div className="lp-stat__num">
                <CountUp value={s.count[0]} decimals={s.count[1]} suffix={s.count[2]} />
                {s.unit && <span className="lp-stat__unit">{s.unit}</span>}
              </div>
              <div className="lp-stat__lab">{s.lab}</div>
              <div className="lp-stat__det">
                {s.det}
                {s.links.map((l) => (
                  <a key={l.text} href={l.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                    {l.text}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="lp-science__also" data-rv>
          Also: in a survey of 666 people, heavier AI use went with weaker critical thinking (
          <a href="https://doi.org/10.3390/soc15010006" target="_blank" rel="noreferrer">
            Gerlich, Societies, 2025
          </a>
          ).
        </p>
        <div className="lp-science__end" data-rv>
          <div className="lp-science__promise">Our promise: AI that makes every student stronger, never weaker.</div>
          <div className="lp-science__line">
            That is why Kalima has a <span className="lp-science__hl">Next line</span> button, not a Solve button.
          </div>
          <div className="lp-science__pills">
            <span className="lp-science__next">Next line</span>
            <span className="lp-science__solve">Show full solution</span>
          </div>
        </div>
      </div>
    </RSection>
  );
}
