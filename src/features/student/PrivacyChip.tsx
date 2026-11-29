/*
  PrivacyChip.tsx: "0 bytes left this device" (spec 4.6). Clicking opens the list of
  everything this session sent: time, type, size and the reason, in plain words.
*/
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Chip, Modal } from '../../ui/components';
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
  return (
    <>
      <Chip tone={ai === 0 ? 'sage' : 'default'} icon={ShieldCheck} onClick={() => setOpen(true)} aria-label={`${formatBytes(total)} left this device. See details`}>
        <span data-testid="privacy-chip">{formatBytes(total)} left this device</span>
      </Chip>
      <Modal open={open} title="What left this device" onClose={() => setOpen(false)} width={600}>
        <div className="privacy">
          <div className="privacy__sum">
            <div>
              <div className="privacy__big">{formatBytes(ai)}</div>
              <div className="tiny muted">of your work sent to a cloud AI</div>
            </div>
            <div>
              <div className="privacy__big">{formatBytes(total - ai)}</div>
              <div className="tiny muted">anonymous data for your teacher</div>
            </div>
          </div>
          <p className="small muted" style={{ margin: '14px 0' }}>
            {strict
              ? 'Your teacher chose the strict rule: the tutor runs only on this computer, so your messages and work never go to a cloud AI.'
              : 'When this computer can run Gemini Nano, the tutor runs here and nothing is sent. Otherwise Kalima asks Gemini in the cloud, and the request is counted below.'}{' '}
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
