/*
  DevAI.tsx: hidden page /dev/ai to send one prompt in each inference mode and see
  the reply plus where it really ran (inferenceSource). Used to verify task 3.
*/
import { useState } from 'react';
import { Cloud, Cpu, Send } from 'lucide-react';
import { Button, Card, Chip, Field, TextArea, TypingDots } from '../../ui/components';
import { generate, type CallResult } from '../../ai/call';
import { InferenceMode, textModel } from '../../ai/models';
import { cloudModels, firebaseStatus } from '../../ai/firebase';
import { useDevice } from '../../ai/device';

const MODES = [
  InferenceMode.ONLY_IN_CLOUD,
  InferenceMode.PREFER_ON_DEVICE,
  InferenceMode.ONLY_ON_DEVICE,
] as const;

export function DevAI() {
  const [prompt, setPrompt] = useState('In one sentence, what is an inverse operation in algebra?');
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, CallResult | { error: string }>>({});
  const device = useDevice();

  async function run(mode: (typeof MODES)[number]) {
    setBusy(mode);
    try {
      const r = await generate(textModel(mode), prompt);
      setResults((x) => ({ ...x, [mode]: r }));
    } catch (e) {
      setResults((x) => ({ ...x, [mode]: { error: (e as Error).message } }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="page page--narrow">
      <div className="page__head">
        <div>
          <div className="eyebrow">Developer</div>
          <h1 className="display page__title">Hybrid inference check</h1>
          <p className="page__lede">
            App Check: {firebaseStatus.appCheck} · cloud model: {cloudModels.tutor} · device:{' '}
            {device.availability}
          </p>
        </div>
      </div>
      <Card>
        <Field label="Prompt">
          <TextArea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </Field>
        <div className="row wrap" style={{ marginTop: 16 }}>
          {MODES.map((m) => (
            <Button
              key={m}
              variant={m === InferenceMode.ONLY_IN_CLOUD ? 'primary' : 'secondary'}
              icon={Send}
              disabled={!!busy}
              onClick={() => run(m)}
              data-testid={`run-${m}`}
            >
              {m}
            </Button>
          ))}
        </div>
      </Card>
      <div className="stack" style={{ marginTop: 20 }}>
        {MODES.map((m) => {
          const r = results[m];
          return (
            <Card key={m} data-testid={`result-${m}`}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{m}</strong>
                {r && 'source' in r && (
                  <Chip tone={r.source === 'on_device' ? 'sage' : 'default'} icon={r.source === 'on_device' ? Cpu : Cloud}>
                    <span data-testid={`source-${m}`}>{r.source}</span> · {r.ms} ms
                  </Chip>
                )}
              </div>
              <div style={{ marginTop: 8 }}>
                {busy === m ? (
                  <TypingDots />
                ) : r ? (
                  'error' in r ? (
                    <p style={{ color: 'var(--danger)' }}>{r.error}</p>
                  ) : (
                    <p data-testid={`text-${m}`}>{r.text}</p>
                  )
                ) : (
                  <p className="muted small">Not run yet.</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </main>
  );
}
