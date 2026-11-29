/*
  models.ts: factories for the four model roles (spec section 4).

    authorModel()       cloud only: turns a long course text into a compact tutor pack.
    tutorModel(policy)  on-device first: answers the student, one single-turn call each time.
    guardModel(policy)  same placement as the tutor: a tiny "did this leak the answer?" check.
    reportModel()       cloud only: writes the anonymous class summary.

  Names below were checked in node_modules/@firebase/ai/dist/ai-public.d.ts (firebase 13.4.0):
    - InferenceMode.{PREFER_ON_DEVICE, ONLY_ON_DEVICE, ONLY_IN_CLOUD, PREFER_IN_CLOUD}
    - HybridParams { mode, onDeviceParams?: { createOptions?, promptOptions? }, inCloudParams? }
    - GenerativeModel.initializeDeviceModel(onDownloadProgress?: (0..1) => void)
    - result.response.inferenceSource: "on_device" | "in_cloud"

  Structured output: the SDK ignores `generationConfig` on device. On device the JSON
  constraint goes through `onDeviceParams.promptOptions.responseConstraint` (passed to
  Chrome's session.prompt). In the cloud it goes through `generationConfig.responseJsonSchema`.
  We pass the same JSON Schema to both, and still validate every reply with zod.

  We keep ONE instance per configuration: the SDK keeps the on-device download promise
  inside the instance, so recreating models would lose track of a running download.
*/
import { getGenerativeModel, InferenceMode, ThinkingLevel, type GenerativeModel } from 'firebase/ai';
import { cloudModels, getAIService } from './firebase';
import type { Policy } from '../domain/schemas';
import { GUARD_JSON_SCHEMA, TUTOR_REPLY_JSON_SCHEMA } from '../domain/schemas';

/** English text in, English text out: what Gemini Nano is asked to support. */
export const DEVICE_CREATE_OPTIONS = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

/** Teacher policy → SDK inference mode (spec 4.1). */
export function inferenceModeFor(policy: Pick<Policy, 'inference'>): InferenceMode {
  return policy.inference === 'strict_on_device'
    ? InferenceMode.ONLY_ON_DEVICE
    : InferenceMode.PREFER_ON_DEVICE;
}

const cache = new Map<string, GenerativeModel>();
function cached(key: string, make: () => GenerativeModel): GenerativeModel {
  let m = cache.get(key);
  if (!m) {
    m = make();
    cache.set(key, m);
  }
  return m;
}

function hybrid(
  key: string,
  mode: InferenceMode,
  cloudModel: string,
  jsonSchema?: Record<string, unknown>,
  temperature = 0.4,
  thinkingLevel?: string,
): GenerativeModel {
  const thinking = thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {};
  return cached(`${key}|${mode}|${cloudModel}|${thinkingLevel ?? ''}`, () =>
    getGenerativeModel(getAIService(), {
      mode,
      onDeviceParams: {
        createOptions: { ...DEVICE_CREATE_OPTIONS },
        promptOptions: jsonSchema ? { responseConstraint: jsonSchema } : undefined,
      },
      inCloudParams: {
        model: cloudModel,
        generationConfig: jsonSchema
          ? { responseMimeType: 'application/json', responseJsonSchema: jsonSchema, temperature, ...thinking }
          : { temperature, ...thinking },
      },
    }),
  );
}

/** Model used by the student tutor. Structured output (TutorReply JSON). */
export function tutorModel(policy: Pick<Policy, 'inference'>, mode = inferenceModeFor(policy)): GenerativeModel {
  return hybrid('tutor', mode, cloudModels.tutor, TUTOR_REPLY_JSON_SCHEMA as never, 0.3);
}

/** Tutor model forced to the cloud: the retry after an on-device timeout ("prefer on device" only). */
export function cloudTutorModel(): GenerativeModel {
  return tutorModel({ inference: 'prefer_on_device' }, InferenceMode.ONLY_IN_CLOUD);
}

/** Leak guard: same placement as the tutor (it must not send work to the cloud in strict mode). */
export function guardModel(policy: Pick<Policy, 'inference'>): GenerativeModel {
  return hybrid('guard', inferenceModeFor(policy), cloudModels.tutor, GUARD_JSON_SCHEMA as never, 0);
}

/** Free-text model with a chosen mode, used by the dev page, the recap and the photo lab. */
export function textModel(mode: InferenceMode): GenerativeModel {
  return hybrid('text', mode, cloudModels.tutor);
}

/**
 * Author model: cloud only, because a course chapter is far beyond Gemini Nano's input
 * limit. `schema` is the JSON Schema of the pack being written.
 */
export function authorModel(schema: Record<string, unknown>, modelName = cloudModels.author, thinkingLevel?: string): GenerativeModel {
  return hybrid(`author:${JSON.stringify(schema).length}`, InferenceMode.ONLY_IN_CLOUD, modelName, schema, 0.4, thinkingLevel);
}

/** Generic cloud JSON model (red-team attacks; the judge passes the author model). */
export function cloudJsonModel(schema: Record<string, unknown>, temperature = 0.5, modelName = cloudModels.tutor, thinkingLevel?: string): GenerativeModel {
  return hybrid(`cloudjson:${JSON.stringify(schema)}`, InferenceMode.ONLY_IN_CLOUD, modelName, schema, temperature, thinkingLevel);
}

/** Report model: cloud only, plain text summary (the fast tutor model: a short text from small data). */
export function reportModel(modelName = cloudModels.tutor): GenerativeModel {
  return hybrid('report', InferenceMode.ONLY_IN_CLOUD, modelName, undefined, 0.5);
}

/**
 * The model instance used to trigger and follow the Gemini Nano download.
 * It has the same createOptions as the tutor, so "available" means the tutor can run.
 */
export function deviceSetupModel(): GenerativeModel {
  return tutorModel({ inference: 'prefer_on_device' });
}

export { InferenceMode, ThinkingLevel };
