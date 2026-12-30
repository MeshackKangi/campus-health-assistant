import {
  FIRST_AID_PROBLEMS,
  URGENCY_LEVELS,
  buildSymptomGuidance,
  hasRedFlags,
  type FirstAidFormInput,
  type FirstAidResult,
  type SymptomFormInput,
  type SymptomResult,
} from './healthAssistant.ts';

const MAX_DETAILS_LENGTH = 2000;
const MAX_SYMPTOMS = 20;
const MAX_SYMPTOM_LENGTH = 100;
const DURATIONS = ['today', 'few-days', 'more-than-week'];
const SEVERITIES = ['mild', 'moderate', 'severe'];

export type HealthRequest =
  | { type: 'symptom'; input: SymptomFormInput }
  | { type: 'firstaid'; input: FirstAidFormInput };

type ParseResult = { ok: true; request: HealthRequest } | { ok: false; error: string };

const fail = (error: string): ParseResult => ({ ok: false, error });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates an untrusted request body. */
export function parseHealthRequest(body: unknown): ParseResult {
  if (!isRecord(body)) return fail('Invalid request.');

  if (body.type === 'symptom') {
    const { symptoms, additionalDetails = '', duration, severity } = body;

    if (
      !Array.isArray(symptoms) ||
      symptoms.length > MAX_SYMPTOMS ||
      !symptoms.every((item) => typeof item === 'string' && item.length <= MAX_SYMPTOM_LENGTH)
    ) {
      return fail('Invalid symptoms.');
    }
    if (typeof additionalDetails !== 'string' || additionalDetails.length > MAX_DETAILS_LENGTH) {
      return fail(`Keep extra details under ${MAX_DETAILS_LENGTH} characters.`);
    }
    if (typeof duration !== 'string' || !DURATIONS.includes(duration)) {
      return fail('Invalid duration.');
    }
    if (typeof severity !== 'string' || !SEVERITIES.includes(severity)) {
      return fail('Invalid severity.');
    }
    if (symptoms.length === 0 && !additionalDetails.trim()) {
      return fail('Choose at least one symptom or describe how you feel.');
    }

    return {
      ok: true,
      request: { type: 'symptom', input: { symptoms, additionalDetails, duration, severity } },
    };
  }

  if (body.type === 'firstaid') {
    const { problem, details = '' } = body;

    if (typeof problem !== 'string' || !FIRST_AID_PROBLEMS.includes(problem)) {
      return fail('Invalid problem.');
    }
    if (typeof details !== 'string' || details.length > MAX_DETAILS_LENGTH) {
      return fail(`Keep extra details under ${MAX_DETAILS_LENGTH} characters.`);
    }
    if (problem === 'other' && !details.trim()) {
      return fail('Describe what happened so the guidance can match it.');
    }

    return { ok: true, request: { type: 'firstaid', input: { problem, details } } };
  }

  return fail('Invalid request type.');
}

function requireText(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Model reply has no usable "${field}".`);
  }
  return value.trim();
}

function requireTextList(value: unknown, field: string) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Model reply has no usable "${field}".`);
  }
  return value.map((item) => requireText(item, field));
}

/** Checks a model reply and applies the red-flag safety floor. Throws if the reply is unusable. */
export function finalizeSymptom(input: SymptomFormInput, reply: unknown): SymptomResult {
  if (!isRecord(reply)) throw new Error('Model reply is not an object.');

  const urgency = requireText(reply.urgency, 'urgency');
  if (!URGENCY_LEVELS.includes(urgency)) {
    throw new Error('Model reply has an unknown urgency level.');
  }
  const likelyConcern = requireText(reply.likelyConcern, 'likelyConcern');
  const recommendations = requireTextList(reply.recommendations, 'recommendations');

  const emergency = hasRedFlags(`${input.symptoms.join(', ')} ${input.additionalDetails}`);
  // A reassuring reply to red-flag symptoms is wrong as a whole, not only in its label.
  if (emergency && urgency !== URGENCY_LEVELS[0]) return buildSymptomGuidance(input);

  return {
    urgency,
    likelyConcern,
    recommendations,
    emergency,
    source: 'ai',
    note: 'Assessed by MedGemma. Preliminary AI guidance, not a medical diagnosis.',
  };
}

/** Checks a model reply. Throws if the reply is unusable. */
export function finalizeFirstAid(input: FirstAidFormInput, reply: unknown): FirstAidResult {
  if (!isRecord(reply)) throw new Error('Model reply is not an object.');

  return {
    summary: requireText(reply.summary, 'summary'),
    tips: requireTextList(reply.tips, 'tips'),
    getHelp: requireTextList(reply.getHelp, 'getHelp'),
    emergency: hasRedFlags(input.details),
    source: 'ai',
    note: 'Assessed by MedGemma. Not a substitute for emergency care.',
  };
}
