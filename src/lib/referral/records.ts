import type { Bundle, Condition, Encounter, Observation, Patient, Reference, ServiceRequest, Task } from 'fhir/r4';
import { CLINIC, HOSPITAL, PRIORITIES, STUDENT_NUMBER, VITALS, loinc, type Priority } from './codes';

/** A message for the person filling in the form. */
export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

export type StudentInput = { studentNumber: string; given: string; family: string; gender: string; birthDate: string; phone: string };
export type VisitInput = {
  reason: string;
  condition: string;
  notes: string;
  temperature: string;
  pulse: string;
  systolic: string;
  diastolic: string;
};
export type ReferralInput = { service: string; reason: string; priority: string; note: string; agreed: boolean };

function required(value: string, name: string, max = 2000) {
  const text = value.trim();
  if (!text) throw new InputError(`${name} is needed.`);
  if (text.length > max) throw new InputError(`${name} is too long (${max} characters at most).`);
  return text;
}

/** Calendar date that really exists and is not in the future. */
export function pastDate(value: string, name: string, now = new Date()) {
  const text = required(value, name, 10);
  const date = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new InputError(`${name} is not a valid date.`);
  }
  // Kenya is three hours ahead of UTC
  if (text > new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10)) throw new InputError(`${name} is in the future.`);
  return text;
}

/** One spelling per student: "ccs/00054/022 " and "CCS/00054/022" are the same person. */
export const normaliseStudentNumber = (value: string) => value.trim().toUpperCase().replace(/\s+/g, '');

export function buildPatient(input: StudentInput): Patient {
  const number = normaliseStudentNumber(required(input.studentNumber, 'Student number', 40));
  if (!/^[A-Z]{2,8}(\/[A-Z0-9]{1,8}){2,3}$/.test(number)) {
    throw new InputError('Student number should look like CCS/00054/022.');
  }
  if (!['female', 'male', 'other', 'unknown'].includes(input.gender)) throw new InputError('Choose a gender.');
  const phone = input.phone.replace(/[\s-]/g, '');
  if (phone && !/^\+?\d{9,15}$/.test(phone)) throw new InputError('Phone number should have 9 to 15 digits.');
  return {
    resourceType: 'Patient',
    active: true,
    identifier: [{ system: STUDENT_NUMBER, value: number }],
    name: [{ use: 'official', family: required(input.family, 'Family name', 80), given: [required(input.given, 'First name', 80)] }],
    gender: input.gender as Patient['gender'],
    birthDate: pastDate(input.birthDate, 'Date of birth'),
    ...(phone ? { telecom: [{ system: 'phone', value: phone, use: 'mobile' }] } : {}),
  };
}

function measure(value: string, kind: keyof typeof VITALS) {
  if (!value.trim()) return null;
  const rule = VITALS[kind];
  const number = Number(value);
  if (!Number.isFinite(number) || number < rule.min || number > rule.max) {
    throw new InputError(`${rule.display} should be between ${rule.min} and ${rule.max} ${rule.unit}.`);
  }
  return { value: number, unit: rule.unit, system: 'http://unitsofmeasure.org', code: rule.ucum };
}

/** A visit is saved in one step: the encounter, the condition found and any measurements. */
export function buildVisit(input: VisitInput, patientId: string, now = new Date()): Bundle {
  const time = now.toISOString();
  const subject: Reference = { reference: `Patient/${patientId}` };
  const visitUrl = `urn:uuid:${crypto.randomUUID()}`;
  const encounterRef: Reference = { reference: visitUrl };

  const encounter: Encounter = {
    resourceType: 'Encounter',
    status: 'finished',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    subject,
    period: { start: time, end: time },
    reasonCode: [{ text: required(input.reason, 'Reason for the visit') }],
    serviceProvider: CLINIC,
  };

  const found: (Condition | Observation)[] = [];
  if (input.condition.trim()) {
    found.push({
      resourceType: 'Condition',
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
      verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'provisional' }] },
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'encounter-diagnosis' }] }],
      code: { text: required(input.condition, 'Condition', 300) },
      subject,
      encounter: encounterRef,
      recordedDate: time,
      ...(input.notes.trim() ? { note: [{ text: required(input.notes, 'Notes') }] } : {}),
    });
  } else if (input.notes.trim()) {
    throw new InputError('Add the condition these notes are about.');
  }

  const vital = (content: Pick<Observation, 'code' | 'valueQuantity' | 'component'>): Observation => ({
    resourceType: 'Observation',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    subject,
    encounter: encounterRef,
    effectiveDateTime: time,
    performer: [CLINIC],
    ...content,
  });
  for (const kind of ['temperature', 'pulse'] as const) {
    const valueQuantity = measure(input[kind], kind);
    if (valueQuantity) found.push(vital({ code: loinc(VITALS[kind].code, VITALS[kind].display), valueQuantity }));
  }
  const systolic = measure(input.systolic, 'systolic');
  const diastolic = measure(input.diastolic, 'diastolic');
  if (Boolean(systolic) !== Boolean(diastolic)) throw new InputError('Blood pressure needs both numbers.');
  if (systolic && diastolic) {
    if (systolic.value <= diastolic.value) throw new InputError('The first blood pressure number should be the higher one.');
    found.push(
      vital({
        code: loinc('85354-9', 'Blood pressure panel with all children optional'),
        component: [
          { code: loinc(VITALS.systolic.code, VITALS.systolic.display), valueQuantity: systolic },
          { code: loinc(VITALS.diastolic.code, VITALS.diastolic.display), valueQuantity: diastolic },
        ],
      }),
    );
  }

  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      { fullUrl: visitUrl, resource: encounter, request: { method: 'POST', url: 'Encounter' } },
      ...found.map((resource) => ({
        fullUrl: `urn:uuid:${crypto.randomUUID()}`,
        resource,
        request: { method: 'POST' as const, url: resource.resourceType },
      })),
    ],
  };
}

/** The request and the task that tracks it, saved together at the clinic as "not sent yet". */
export function buildReferral(input: ReferralInput, patientId: string, sharedRefs: string[], now = new Date()): Bundle {
  if (!(input.priority in PRIORITIES)) throw new InputError('Choose how urgent the referral is.');
  if (!input.agreed) throw new InputError('The student has to agree to share this information before it can be sent.');
  const time = now.toISOString();
  const subject: Reference = { reference: `Patient/${patientId}` };
  const requestUrl = `urn:uuid:${crypto.randomUUID()}`;

  const request: ServiceRequest = {
    resourceType: 'ServiceRequest',
    status: 'active',
    intent: 'order',
    priority: input.priority as Priority,
    code: { text: required(input.service, 'Service needed', 200) },
    subject,
    authoredOn: time,
    requester: CLINIC,
    performer: [HOSPITAL],
    reasonCode: [{ text: required(input.reason, 'Reason for referral') }],
    ...(sharedRefs.length ? { supportingInfo: sharedRefs.map((reference) => ({ reference })) } : {}),
    ...(input.note.trim() ? { note: [{ text: required(input.note, 'Note') }] } : {}),
  };
  const task: Task = {
    resourceType: 'Task',
    status: 'draft',
    intent: 'order',
    priority: request.priority,
    code: { coding: [{ system: 'http://hl7.org/fhir/CodeSystem/task-code', code: 'fulfill', display: 'Fulfill the focal request' }] },
    focus: { reference: requestUrl },
    for: subject,
    authoredOn: time,
    lastModified: time,
    requester: CLINIC,
    owner: HOSPITAL,
  };
  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      { fullUrl: requestUrl, resource: request, request: { method: 'POST', url: 'ServiceRequest' } },
      { fullUrl: `urn:uuid:${crypto.randomUUID()}`, resource: task, request: { method: 'POST', url: 'Task' } },
    ],
  };
}

export const fullName = (patient?: Patient) => {
  const name = patient?.name?.[0];
  return [...(name?.given ?? []), name?.family].filter(Boolean).join(' ') || 'Unnamed student';
};
export const studentNumber = (patient?: Patient) => patient?.identifier?.find((item) => item.system === STUDENT_NUMBER)?.value ?? '';

export function describeObservation(observation: Observation) {
  const name = observation.code.text ?? observation.code.coding?.[0]?.display ?? 'Measurement';
  if (observation.component?.length) {
    const values = observation.component.map((part) => part.valueQuantity?.value).join('/');
    return `Blood pressure ${values} ${observation.component[0].valueQuantity?.unit ?? ''}`.trim();
  }
  const quantity = observation.valueQuantity;
  return quantity ? `${name} ${quantity.value} ${quantity.unit ?? ''}`.trim() : name;
}
