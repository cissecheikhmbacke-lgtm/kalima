/*
  Help.tsx: /help, a short page in plain English (Journée Notebook, N3, "Get help" in the
  account menu): how the tutor works, Assignment and Revision, privacy, offline, the
  notebook, and how to reach the teacher.
*/
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageBar } from '../app/Shell';
import { Term } from '../ui/Term';

export function Help() {
  const nav = useNavigate();
  return (
    <main className="page page--narrow help" data-testid="help-page">
      <PageBar title="Help" />
      <button type="button" className="backlink" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>
        <ArrowLeft size={16} aria-hidden /> Back
      </button>
      <h1 className="display page__title">How Kalima helps you</h1>
      <p className="page__lede">
        <Term>Kalima</Term> is a tutor your teacher sets up for your class. It helps you think through an exercise. It does not do the exercise for you.
      </p>

      <section className="help__block">
        <h2>How the tutor works</h2>
        <p>
          Write your steps on the board, by hand or by typing. Ask a question, ask for a hint, or press Check my work. Kalima reads your lines
          and answers in the chat, and writes on your page in blue, one line at a time. Press Next line when you are ready for the next one.
        </p>
      </section>

      <section className="help__block">
        <h2>Assignment and Revision</h2>
        <p>
          <b>Assignment</b> is homework your teacher will look at. Kalima gives hints, never the final answer. Hints unlock once you have tried
          something, and your teacher decides how many you get.
        </p>
        <p>
          <b>Revision</b> is for learning the course. Kalima explains fully, shows worked examples on the board and can quiz you. You can also
          ask a general study question; the answer is short and marked when it does not come from your course.
        </p>
      </section>

      <section className="help__block">
        <h2>Your notebook</h2>
        <p>
          Each exercise has its own page. Write anywhere with the Pen, highlight with the Highlighter, and use the Lasso to move or tidy your
          handwriting. Add a page with +, or open a Draft page for rough work. You can download a page or a whole course as a PDF.
        </p>
      </section>

      <section className="help__block">
        <h2>Privacy</h2>
        <p>
          When this computer can run the tutor (Chrome with its built-in model), what you write stays here. If your teacher allows it and
          the computer cannot, Kalima asks the cloud. The shield at the top of the chat counts every time something left this computer, and
          why. Your teacher only sees anonymous counts (hints used, common mistakes), never your name.
        </p>
      </section>

      <section className="help__block">
        <h2>Offline</h2>
        <p>
          Once you have joined a class, its material lives on this computer. With no Wi-Fi you can still write, get hints from the
          on-device tutor and check your work. Anything for your teacher waits and is sent when you are back online.
        </p>
      </section>

      <section className="help__block">
        <h2>Contact your teacher</h2>
        <p>
          Stuck after the hints? When Kalima offers it, press Send to my teacher under its reply: your question goes to your teacher with
          the exercise, without your name. You can also ask in class.
        </p>
      </section>
    </main>
  );
}
