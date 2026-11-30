/*
  PhotoLab.tsx: hidden test page /lab/photo (task 18). A photo of handwritten math steps
  is sent with "Transcribe these handwritten math steps line by line" to the tutor model.
  On device, Gemini Nano accepts text + image (JPEG or PNG only). The same reading path
  (ai/transcribe.ts) is used by the workspace for photos and handwritten lines.
*/
import { useState } from 'react';
import { Camera, Cloud, Cpu, ScanText } from 'lucide-react';
import { Banner, Button, Card, Chip, TypingDots } from '../../ui/components';
import { TRANSCRIBE_PROMPT as PROMPT, fileToBase64 as toBase64, photoModel, type Where } from '../../ai/transcribe';
import { humanizeAiError } from '../../ai/call';

type Mode = Where;

export function PhotoLab() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [out, setOut] = useState<Partial<Record<Mode, { text?: string; error?: string; source?: string; ms?: number }>>>({});
  const [error, setError] = useState<string | null>(null);

  function pick(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) return setError('Use a JPEG or PNG photo (on-device input only accepts these two formats).');
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setOut({});
  }

  async function run(mode: Mode) {
    if (!file) return;
    setBusy(mode);
    const t0 = performance.now();
    try {
      const data = await toBase64(file);
      const r = await photoModel(mode).generateContent([PROMPT, { type: 'inlineData', inlineData: { mimeType: file.type, data } }]);
      setOut((o) => ({ ...o, [mode]: { text: r.response.text(), source: r.response.inferenceSource, ms: Math.round(performance.now() - t0) } }));
    } catch (e) {
      setOut((o) => ({ ...o, [mode]: { error: humanizeAiError(e).message } }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <div className="eyebrow">Lab · not in the app yet</div>
          <h1 className="display page__title">Photo of handwritten work</h1>
          <p className="page__lede">Take or upload a photo of your steps. Kalima asks the model to transcribe them line by line, on this device or in the cloud.</p>
        </div>
      </div>
      {error && <div style={{ marginBottom: 16 }}><Banner kind="warn">{error}</Banner></div>}
      <div className="lab">
        <Card className="lab__pick">
          <label className="lab__drop">
            {preview ? <img src={preview} alt="Your photo" /> : (
              <span className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
                <Camera size={28} aria-hidden />
                <strong>Take or choose a photo</strong>
                <span className="small muted">JPEG or PNG · good light · sheet flat</span>
              </span>
            )}
            <input type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="photo-input" />
          </label>
          <div className="row" style={{ marginTop: 14 }}>
            <Button icon={Cpu} variant="secondary" disabled={!file || !!busy} onClick={() => void run('device')}>Transcribe on device</Button>
            <Button icon={Cloud} disabled={!file || !!busy} onClick={() => void run('cloud')} data-testid="photo-cloud">Transcribe in the cloud</Button>
          </div>
        </Card>
        <div className="stack">
          {(['device', 'cloud'] as Mode[]).map((m) => (
            <Card key={m}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong className="row"><ScanText size={17} aria-hidden /> {m === 'device' ? 'On device (Gemini Nano)' : 'Cloud (Gemini)'}</strong>
                {out[m]?.source && <Chip tone={out[m]?.source === 'on_device' ? 'sage' : 'default'}>{out[m]?.source} · {out[m]?.ms} ms</Chip>}
              </div>
              <div style={{ marginTop: 10 }}>
                {busy === m ? <TypingDots label="Transcribing" /> : out[m]?.error ? (
                  <p className="small" style={{ color: 'var(--danger)' }}>{out[m]?.error}</p>
                ) : out[m]?.text ? (
                  <pre className="lab__out" data-testid={`photo-out-${m}`}>{out[m]?.text}</pre>
                ) : (
                  <p className="small muted">Not run yet.</p>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </main>
  );
}
