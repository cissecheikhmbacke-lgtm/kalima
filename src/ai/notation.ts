/*
  notation.ts: when the spoken-math parser is unsure (A8), the tutor model writes the
  notation only: no words, no solving. On device or in the cloud, by the class's policy.
*/
import { InferenceMode, getGenerativeModel } from 'firebase/ai';
import { cloudModels, getAIService } from './firebase';

export const NOTATION_PROMPT =
  'Write this spoken math as compact notation with Unicode symbols (², √, Σ, ∫, →, subscripts like H₂O). Output the notation only, on one line. Do not solve, simplify or add anything. Spoken: ';

export async function notationFromModel(phrase: string, where: 'device' | 'cloud'): Promise<{ text: string; bytesSent: number }> {
  const model = getGenerativeModel(getAIService(), {
    mode: where === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: cloudModels.tutor },
  });
  const prompt = NOTATION_PROMPT + JSON.stringify(phrase.slice(0, 200));
  const r = await model.generateContent(prompt);
  const text = r.response
    .text()
    .split('\n')[0]
    .replace(/[`$]/g, '')
    .replace(/^notation:\s*/i, '')
    .trim()
    .slice(0, 80);
  return { text, bytesSent: r.response.inferenceSource === 'in_cloud' ? prompt.length : 0 };
}
