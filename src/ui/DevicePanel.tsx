/*
  DevicePanel.tsx: the global device status chip (top bar) and the Device panel it opens.
  It tells the user, in plain words, whether the tutor can run on this computer, and
  offers the one-click Gemini Nano download (spec section 7).
*/
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Check, Cloud, Cpu, Download, RefreshCw, WifiOff, X } from 'lucide-react';
import { Button, Chip, Modal, Progress } from './components';
import { terms } from './Term';
import { downloadDeviceModel, refreshDevice, useDevice, type DeviceState } from '../ai/device';

const PanelCtx = createContext<() => void>(() => {});
export const useOpenDevicePanel = () => useContext(PanelCtx);

export function DevicePanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <PanelCtx.Provider value={() => setOpen(true)}>
      {children}
      <Modal open={open} title="This device" onClose={() => setOpen(false)} width={560}>
        <DevicePanelBody />
      </Modal>
    </PanelCtx.Provider>
  );
}

export function deviceChipLabel(s: DeviceState): string {
  if (s.availability === 'available') return 'On-device tutor ready';
  if (!s.online) return 'Offline';
  if (s.availability === 'downloading')
    return s.progress !== null ? `Downloading ${Math.round(s.progress * 100)}%` : 'Downloading';
  if (s.availability === 'checking') return 'Checking device';
  return 'Cloud only on this device';
}

export function DeviceChip() {
  const s = useDevice();
  const open = useOpenDevicePanel();
  const label = deviceChipLabel(s);
  const tone = s.availability === 'available' ? 'ok' : s.online ? 'default' : 'quiet';
  const icon = s.availability === 'available' ? Cpu : !s.online ? WifiOff : s.availability === 'downloading' ? Download : Cloud;
  return (
    <Chip tone={tone} icon={icon} onClick={open} aria-label={`${label}. Open device panel`}>
      <span data-testid="device-chip">{terms(label)}</span>
    </Chip>
  );
}

const STATE_COPY: Record<DeviceState['availability'], { title: string; text: string }> = {
  checking: { title: 'Checking this device', text: 'Asking Chrome whether Gemini Nano can run here.' },
  'no-api': {
    title: 'Cloud only on this device',
    text: "This browser doesn't have Chrome's built-in AI. Kalima still works: the tutor runs in the cloud, unless your teacher requires the on-device tutor.",
  },
  unavailable: {
    title: 'Cloud only on this device',
    text: "Chrome says Gemini Nano can't run on this computer (hardware, storage or settings). The tutor runs in the cloud instead.",
  },
  downloadable: {
    title: 'The on-device tutor can be installed',
    text: 'Download Gemini Nano once (a few GB, handled by Chrome). Then the tutor runs on this computer: private, free and working offline.',
  },
  downloading: {
    title: 'Downloading the on-device tutor',
    text: 'Chrome is downloading Gemini Nano. You can keep working: the tutor uses the cloud until the download ends.',
  },
  available: {
    title: 'On-device tutor ready',
    text: "Gemini Nano runs inside Chrome on this computer. Your work stays here, and the tutor keeps working with the network off.",
  },
};

function Row({ label, value, ok }: { label: string; value: ReactNode; ok?: boolean | null }) {
  return (
    <div className="dp__row">
      <span className="muted">{label}</span>
      <span className="dp__val">
        {ok === true && <Check size={15} color="var(--ok)" aria-hidden />}
        {ok === false && <X size={15} color="var(--danger)" aria-hidden />}
        {value}
      </span>
    </div>
  );
}

export function DevicePanelBody() {
  const s = useDevice();
  const copy = STATE_COPY[s.availability];
  const hasApi = s.availability !== 'no-api' && s.availability !== 'checking';
  return (
    <div className="dp" data-testid="device-panel">
      <div className={`dp__state dp__state--${s.availability === 'available' ? 'ok' : 'neutral'}`}>
        <strong>{copy.title}</strong>
        <p className="small">{copy.text}</p>
        {s.availability === 'downloading' && (
          <div style={{ marginTop: 12 }}>
            <Progress value={s.progress ?? 0} label="Gemini Nano download" />
            <div className="tiny muted" style={{ marginTop: 6 }}>
              {s.progress !== null ? `${Math.round(s.progress * 100)}%` : 'Starting'}
            </div>
          </div>
        )}
        {(s.availability === 'downloadable' || (s.availability === 'downloading' && s.progress === null)) && (
          <Button
            icon={Download}
            style={{ marginTop: 14 }}
            onClick={() => void downloadDeviceModel()}
            data-testid="get-device-tutor"
          >
            Get the on-device tutor
          </Button>
        )}
      </div>

      <div className="dp__rows">
        <Row label="Browser" value={s.browser || 'Unknown'} />
        <Row label="Chrome built-in AI (LanguageModel)" value={hasApi ? 'Present' : 'Not present'} ok={hasApi} />
        <Row label="Gemini Nano" value={<code>{s.availability}</code>} ok={s.availability === 'available' ? true : null} />
        <Row label="Network" value={s.online ? 'Online' : 'Offline'} />
      </div>
      {s.error && <p className="small" style={{ color: 'var(--danger)', marginTop: 10 }}>{s.error}</p>}

      <details className="dp__help">
        <summary>What do these states mean?</summary>
        <ul className="small muted">
          <li>
            <strong>available</strong>: the tutor runs on this computer.
          </li>
          <li>
            <strong>downloadable</strong>: Chrome can install Gemini Nano; click the button above.
          </li>
          <li>
            <strong>downloading</strong>: the install is running; the cloud is used meanwhile.
          </li>
          <li>
            <strong>unavailable</strong> or no built-in AI: the tutor uses the cloud (Gemini), unless your teacher
            chose the strict on-device rule.
          </li>
        </ul>
        <p className="small muted">
          Needs desktop Chrome 138 or later with about 22 GB of free disk space. Kalima never downloads the model
          without your click.
        </p>
      </details>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void refreshDevice()}>
          Check again
        </Button>
      </div>
    </div>
  );
}
