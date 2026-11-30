/*
  Dictation.tsx: the mic next to "Write" (A8). Speech becomes math notation with the
  deterministic parser; when it is unsure, the tutor model gives the notation only. A
  preview chip shows it: Enter writes it on the next free rule, Esc cancels, and the text
  can be edited first. Off in Assignment unless the teacher turned dictation on.
*/
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { parseSpokenMath } from '../../domain/spokenMath';
import { useDictation } from './useDictation';

type Props = {
  allowed: boolean;
  toNotation?: (phrase: string) => Promise<string | null>;
  onWrite: (text: string) => void;
};

export function Dictation({ allowed, toNotation, onWrite }: Props) {
  const [preview, setPreview] = useState<{ said: string; text: string; busy: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const d = useDictation((said) => {
    const r = parseSpokenMath(said);
    setPreview({ said, text: r.text || said, busy: !r.sure && Boolean(toNotation) });
    if (!r.sure && toNotation)
      void toNotation(said).then((t) => setPreview((p) => (p && p.said === said ? { ...p, text: t || p.text, busy: false } : p)));
  });
  useEffect(() => {
    if (preview && !preview.busy) input.current?.focus();
  }, [preview]);

  if (!d.supported) return null;
  const off = !allowed;
  const write = () => {
    if (!preview?.text.trim()) return;
    onWrite(preview.text);
    setPreview(null);
  };
  return (
    <>
      <button
        type="button"
        className={`typebar__mic ${d.listening ? 'is-on' : ''}`}
        aria-label={off ? 'Dictation is off during assignments' : d.listening ? 'Stop dictation' : 'Dictate a line'}
        data-tip={off ? 'Dictation is off during assignments' : d.listening ? 'Listening…' : 'Dictate a line'}
        aria-pressed={d.listening}
        disabled={off}
        onClick={() => (d.listening ? d.stop() : void d.start())}
        data-testid="dictate"
      >
        {off ? <MicOff size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
      </button>
      {(preview || d.error) && (
        <div className="dict" role="dialog" aria-label="Dictated line" data-testid="dictation-preview">
          {d.error && !preview ? (
            <span className="dict__err" role="status" data-testid="dictation-error">
              {d.error}
              <button type="button" className="dict__x" aria-label="Close" onClick={d.clearError}>
                ×
              </button>
            </span>
          ) : preview ? (
            <>
              <span className="dict__said" title="What you said">
                “{preview.said}”
              </span>
              <input
                ref={input}
                className="dict__text"
                value={preview.text}
                aria-label="Line to write"
                disabled={preview.busy}
                onChange={(e) => setPreview({ ...preview, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    write();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setPreview(null);
                  }
                }}
                data-testid="dictation-text"
              />
              <span className="dict__keys" aria-hidden>
                {preview.busy ? 'Writing the notation…' : 'Enter to write · Esc to cancel'}
              </span>
            </>
          ) : null}
        </div>
      )}
    </>
  );
}
