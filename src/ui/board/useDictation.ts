/*
  useDictation.ts: dictation into the board (A8), with the Web Speech API.

  Chrome can recognise speech on the device (`processLocally`, after a one-time language
  download): then dictation works offline. Elsewhere the browser sends the audio to its
  speech service, so dictation needs the internet; offline it says so instead of failing.
*/
import { useCallback, useEffect, useRef, useState } from 'react';

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  processLocally?: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
};
type Ctor = (new () => Recognition) & {
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

function ctor(): Ctor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const NEEDS_INTERNET = 'Dictation needs the internet on this computer.';

export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  }, [onText]);
  const supported = Boolean(ctor());

  const start = useCallback(async () => {
    const C = ctor();
    if (!C || rec.current) return;
    setError(null);
    const lang = 'en-US';
    let local = false;
    try {
      // On-device recognition when this Chrome has it (and its language pack).
      const st = await C.available?.({ langs: [lang], processLocally: true });
      if (st === 'available') local = true;
      else if (st === 'downloadable' && navigator.onLine) void C.install?.({ langs: [lang], processLocally: true }).catch(() => {});
    } catch {
      /* no on-device recognition */
    }
    if (!local && !navigator.onLine) return setError(NEEDS_INTERNET);
    const r = new C();
    r.lang = lang;
    r.interimResults = false;
    r.continuous = false;
    if (local) r.processLocally = true;
    r.onresult = (e) => {
      let text = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) text += e.results[i][0].transcript;
      if (text.trim()) cb.current(text.trim());
    };
    r.onerror = (e) => {
      if (e.error === 'network') setError(NEEDS_INTERNET);
      else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Allow the microphone to dictate.');
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
    }
  }, []);
  const stop = useCallback(() => rec.current?.stop(), []);
  useEffect(() => () => rec.current?.abort(), []);
  return { supported, listening, error, start, stop, clearError: () => setError(null) };
}
