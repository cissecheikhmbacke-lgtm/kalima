/*
  transcribe.ts: reading handwritten math from an image (the "photo of work" path).
  Used by the photo lab, by the composer's "+" (a photo of the student's work) and by
  "Check my work" when the board holds handwritten lines: those lines are rasterised to PNG
  and read here before the check, so the tutor works on text as usual.

  Cloud only in the student workspace: it runs only when the teacher's policy allows the
  cloud ("prefer on device") and the browser is online. In Strict mode or offline, the
  workspace asks the student to type what they wrote instead. Each call is counted by the
  privacy ledger like any cloud request.
*/
import { InferenceMode, getGenerativeModel } from 'firebase/ai';
import { cloudModels, getAIService } from './firebase';
import { humanizeAiError } from './call';

export const TRANSCRIBE_PROMPT =
  'Transcribe these handwritten math steps line by line. Output one line per written line, as plain text math (for example "3x + 5 = 20"). Do not correct anything and do not solve anything.';

export type Where = 'device' | 'cloud';

/** A model that expects an image input on device (needed for availability with images). */
export function photoModel(mode: Where) {
  return getGenerativeModel(getAIService(), {
    mode: mode === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD,
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      },
    },
    inCloudParams: { model: cloudModels.tutor },
  });
}

export type Transcription = { lines: string[]; text: string; source?: string; bytesSent: number; ms: number };

/** Reads the lines of a PNG or JPEG image (base64 without the data: prefix). */
export async function transcribeImage(data: string, mimeType: 'image/png' | 'image/jpeg', where: Where = 'cloud'): Promise<Transcription> {
  const t0 = performance.now();
  try {
    const r = await photoModel(where).generateContent([TRANSCRIBE_PROMPT, { type: 'inlineData', inlineData: { mimeType, data } }]);
    const text = r.response.text().trim();
    const lines = text
      .split('\n')
      .map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').replace(/[`$]/g, '').trim())
      .filter(Boolean);
    const source = r.response.inferenceSource;
    return { lines, text, source, bytesSent: source === 'in_cloud' ? data.length + TRANSCRIBE_PROMPT.length : 0, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    throw humanizeAiError(e);
  }
}

export async function fileToBase64(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
