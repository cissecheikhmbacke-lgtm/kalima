/*
  authorModelPick.ts: chooses the cloud model for long "author" work (packs, class summary).

  The preferred model (VITE_CLOUD_MODEL_AUTHOR) may not be enabled for a project: in our
  tests a request to it never answered. So before the first author call we send a tiny ping
  with a 12-second limit. If it doesn't answer correctly, we use the fallback model for the
  rest of the session, and log which one worked (spec section 5).
*/
import { generate, parseJsonLoose } from './call';
import { authorModel } from './models';
import { cloudModels } from './firebase';

let picked: Promise<string> | null = null;

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export function pickAuthorModel(): Promise<string> {
  if (!picked) {
    const ping = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
    picked = withTimeout(generate(authorModel(ping, cloudModels.author), 'Reply with {"ok": true}.'), 12_000)
      .then((r) => {
        const ok = (parseJsonLoose(r.text) as { ok?: boolean }).ok === true;
        if (!ok) throw new Error('bad ping');
        console.info(`[kalima] author model: ${cloudModels.author}`);
        return cloudModels.author;
      })
      .catch((e) => {
        console.warn(`[kalima] author model ${cloudModels.author} unavailable (${(e as Error).message}); using ${cloudModels.fallback}`);
        return cloudModels.fallback;
      });
  }
  return picked;
}
