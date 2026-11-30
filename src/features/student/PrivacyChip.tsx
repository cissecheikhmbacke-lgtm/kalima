/*
  PrivacyChip.tsx: the privacy counter (spec 4.6), a shield button in the workspace header.
  It says "Nothing sent to a cloud AI" until a cloud call happens (the UI never shows
  "0 bytes"), then how much left this device. The headline counts only what
  a cloud AI received from this student (prompts of cloud calls). Anonymous events for the
  teacher (session started, hint used...) are real traffic too, but they carry no name and
  nothing the student wrote, so they are listed in the details instead of the headline:
  a session used to open on "99 bytes left this device" because of its session_start event.
  Clicking opens the list of everything this session sent: time, type, size and the reason.
*/
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Modal, cx } from '../../ui/components';
import { aiBytes, formatBytes, totalBytes, type OutgoingItem } from '../../domain/privacy';

const TYPE_LABEL: Record<OutgoingItem['type'], string> = {
  ai_cloud: 'AI request (cloud)',
  event: 'Anonymous event',
  question: 'Question to teacher',
  quiz_result: 'Quiz score',
};

export function PrivacyChip({ items, strict }: { items: OutgoingItem[]; strict: boolean }) {
  const [open, setOpen] = useState(false);
  const total = totalBytes(items);
  const ai = aiBytes(items);
  const other = total - ai;
  const headline = ai === 0 ? 'Nothing sent to a cloud AI' : `${formatBytes(ai)} sent to a cloud AI`;
  return (
    <>
      <button
        type="button"
        className={cx('icon-btn icon-btn--outlined privacy-btn', ai === 0 && 'is-clean')}
        onClick={() => setOpen(true)}
        title={`${headline}.${other ? ` ${formatBytes(other)} of anonymous data for your teacher (never sent to an AI).` : ''} See details.`}
        data-testid="privacy-btn"
      >
        <ShieldCheck size={17} aria-hidden />
        <span className="sr-only" data-testid="privacy-chip">
          {headline}
        </span>
      </button>
      <Modal open={open} title="What left this device" onClose={() => setOpen(false)} width={600}>
        <div className="privacy">
          <div className="privacy__sum">
            <div>
              <div className="privacy__big" data-testid="privacy-ai-bytes">{ai === 0 ? 'Nothing' : formatBytes(ai)}</div>
              <div className="tiny muted">of your data sent to a cloud AI</div>
            </div>
            <div>
              <div className="privacy__big" data-testid="privacy-other-bytes">{other === 0 ? 'Nothing' : formatBytes(other)}</div>
              <div className="tiny muted">anonymous data for your teacher (events, quiz scores, questions you chose to send). Never sent to an AI.</div>
            </div>
          </div>
          <p className="small muted" style={{ margin: '14px 0' }}>
            {strict
              ? 'Your teacher chose the strict rule: the tutor runs only on this computer, so your messages and work never go to a cloud AI.'
              : 'When this computer can run the tutor, it runs here and nothing is sent. Otherwise Kalima asks the cloud, and the request is counted below.'}{' '}
            Events never contain your name or what you wrote.
          </p>
          {items.length === 0 ? (
            <p className="small" style={{ padding: '12px 0' }}>Nothing has left this device in this session.</p>
          ) : (
            <table className="privacy__table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th className="num">Size</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {[...items].reverse().map((i, n) => (
                  <tr key={n}>
                    <td>{new Date(i.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                    <td>{TYPE_LABEL[i.type]}</td>
                    <td className="num">{formatBytes(i.bytes)}</td>
                    <td className="muted">{i.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Modal>
    </>
  );
}
