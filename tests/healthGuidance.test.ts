import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFirstAidGuidance,
  buildSymptomGuidance,
  hasRedFlags,
} from '../src/lib/healthAssistant.ts';
import {
  finalizeFirstAid,
  finalizeSymptom,
  parseHealthRequest,
} from '../src/lib/healthRequest.ts';

const symptomBody = {
  type: 'symptom',
  symptoms: ['Headache'],
  additionalDetails: '',
  duration: 'today',
  severity: 'mild',
};
const parseSymptom = (overrides = {}) => {
  const parsed = parseHealthRequest({ ...symptomBody, ...overrides });
  if (!parsed.ok || parsed.request.type !== 'symptom') throw new Error('expected a symptom request');
  return parsed.request.input;
};

test('rejects malformed requests', () => {
  const bad = [
    null,
    'text',
    [],
    {},
    { type: 'other' },
    { ...symptomBody, symptoms: 'Headache' },
    { ...symptomBody, symptoms: [1] },
    { ...symptomBody, symptoms: [], additionalDetails: '  ' },
    { ...symptomBody, additionalDetails: 'x'.repeat(2001) },
    { ...symptomBody, duration: 'forever' },
    { ...symptomBody, severity: 'toString' },
    { type: 'firstaid', problem: 'toString', details: '' },
    { type: 'firstaid', problem: 'other', details: '' },
  ];
  for (const body of bad) assert.equal(parseHealthRequest(body).ok, false, JSON.stringify(body)?.slice(0, 80));
});

test('accepts valid requests', () => {
  assert.equal(parseHealthRequest(symptomBody).ok, true);
  assert.equal(parseHealthRequest({ type: 'firstaid', problem: 'burns' }).ok, true);
});

test('detects red flags regardless of case and apostrophe style', () => {
  assert.equal(hasRedFlags('Bad CHEST PAIN since noon'), true);
  assert.equal(hasRedFlags('I can’t breathe properly'), true);
  assert.equal(hasRedFlags('I want to kill myself'), true);
  assert.equal(hasRedFlags('mild cough'), false);
  assert.equal(hasRedFlags('I hurt myself playing football'), false);
});

const modelReply = {
  urgency: 'Monitor and use supportive care',
  likelyConcern: 'Probably nothing.',
  recommendations: ['Rest.'],
};

test('the model cannot downgrade red-flag symptoms', () => {
  const result = finalizeSymptom(parseSymptom({ additionalDetails: 'chest pain' }), modelReply);
  assert.equal(result.urgency, 'Urgent attention suggested');
  assert.equal(result.emergency, true);
  assert.doesNotMatch(result.likelyConcern, /Probably nothing/);
});

test('an ordinary model reply is passed through', () => {
  const result = finalizeSymptom(parseSymptom(), modelReply);
  assert.equal(result.likelyConcern, 'Probably nothing.');
  assert.equal(result.emergency, false);
  assert.equal(result.source, 'ai');
});

test('unusable model replies are rejected so the caller can fall back', () => {
  const input = parseSymptom();
  assert.throws(() => finalizeSymptom(input, null));
  assert.throws(() => finalizeSymptom(input, { ...modelReply, urgency: 'dunno' }));
  assert.throws(() => finalizeSymptom(input, { ...modelReply, recommendations: 'Rest' }));
  assert.throws(() => finalizeFirstAid({ problem: 'cuts', details: '' }, { summary: 'x', tips: [], getHelp: ['y'] }));
});

test('built-in guidance covers both flows and flags emergencies', () => {
  assert.equal(buildSymptomGuidance(parseSymptom()).source, 'builtin');
  assert.equal(buildSymptomGuidance(parseSymptom({ severity: 'severe' })).urgency, 'Urgent attention suggested');
  const burn = buildFirstAidGuidance({ problem: 'burns', details: 'now unconscious' });
  assert.match(burn.summary, /burn/i);
  assert.equal(burn.emergency, true);
});
