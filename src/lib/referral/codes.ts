import type { CodeableConcept, Identifier, Reference } from 'fhir/r4';

const ROOT = 'https://student-referral.maseno.example/fhir';

export const STUDENT_NUMBER = `${ROOT}/sid/student-number`;
/** Marks the same record on both servers, so a repeated send never makes a duplicate. */
export const EXCHANGE_ID = `${ROOT}/sid/exchange-id`;
export const FACILITY = `${ROOT}/sid/facility`;
export const FEEDBACK_FIELD = `${ROOT}/CodeSystem/referral-feedback`;

const facility = (id: string, display: string): Reference & { identifier: Identifier; display: string } => ({
  type: 'Organization',
  identifier: { system: FACILITY, value: id },
  display,
});

export const CLINIC = facility('maseno-university-clinic', 'Maseno University Clinic');
export const HOSPITAL = facility('partner-hospital', 'Partner Hospital (test server)');

export const PRIORITIES = {
  routine: 'Routine',
  urgent: 'Urgent',
  stat: 'Emergency',
} as const;
export type Priority = keyof typeof PRIORITIES;

export const VITALS = {
  temperature: { code: '8310-5', display: 'Body temperature', unit: '°C', ucum: 'Cel', min: 30, max: 45 },
  pulse: { code: '8867-4', display: 'Heart rate', unit: 'beats/minute', ucum: '/min', min: 20, max: 250 },
  systolic: { code: '8480-6', display: 'Systolic blood pressure', unit: 'mmHg', ucum: 'mm[Hg]', min: 50, max: 260 },
  diastolic: { code: '8462-4', display: 'Diastolic blood pressure', unit: 'mmHg', ucum: 'mm[Hg]', min: 20, max: 180 },
} as const;

export const loinc = (code: string, display: string): CodeableConcept => ({
  coding: [{ system: 'http://loinc.org', code, display }],
  text: display,
});
