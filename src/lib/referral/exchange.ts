import type { Bundle, Condition, Encounter, FhirResource, Observation, Patient, ServiceRequest, Task } from 'fhir/r4';
import { EXCHANGE_ID, STUDENT_NUMBER } from './codes';

export type SharedRecord = Encounter | Condition | Observation;

export const NOT_SHARED = 'Not shared with this referral';

const refOf = (resource: FhirResource) => `${resource.resourceType}/${resource.id}`;

/** Only what the hospital needs to recognise and contact the student. */
export function patientForHospital(patient: Patient): Patient {
  const { resourceType, id, name, gender, birthDate, telecom } = patient;
  const identifier = patient.identifier?.filter((item) => item.system === STUDENT_NUMBER);
  return { resourceType, id, identifier, name, gender, birthDate, telecom };
}

/** Points references at the copies in the bundle. Anything not being shared loses its link. */
function rewrite(value: unknown, map: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => rewrite(item, map));
  if (value === null || typeof value !== 'object') return value;
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'reference' && typeof item === 'string') {
      const target = map.get(item);
      if (target) copy.reference = target;
      else copy.display = NOT_SHARED;
    } else if (!(key === 'display' && copy.display === NOT_SHARED)) {
      copy[key] = rewrite(item, map);
    }
  }
  return copy;
}

/**
 * The message sent to the hospital: one transaction, so it arrives whole or not at all.
 * Every entry is "create only if not already there", which makes sending again safe
 * and never overwrites what the hospital has done since.
 */
export function buildHospitalBundle(input: {
  patient: Patient;
  shared: SharedRecord[];
  request: ServiceRequest;
  task: Task;
}): Bundle {
  const resources: FhirResource[] = [
    patientForHospital(input.patient),
    ...input.shared,
    input.request,
    { ...input.task, status: 'requested' },
  ];
  const urls = new Map(resources.map((resource) => [refOf(resource), `urn:uuid:${crypto.randomUUID()}`]));

  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: resources.map((resource) => {
      const { id, meta, ...content } = resource;
      void id;
      void meta;
      const copy = rewrite(content, urls) as FhirResource;
      let ifNoneExist: string;
      if (copy.resourceType === 'Patient') {
        const number = copy.identifier?.[0]?.value;
        if (!number) throw new Error('The student has no student number.');
        ifNoneExist = new URLSearchParams({ identifier: `${STUDENT_NUMBER}|${number}` }).toString();
      } else {
        const exchange = { system: EXCHANGE_ID, value: refOf(resource) };
        const target = copy as SharedRecord | ServiceRequest | Task;
        target.identifier = [...(target.identifier ?? []).filter((item) => item.system !== EXCHANGE_ID), exchange];
        ifNoneExist = new URLSearchParams({ identifier: `${EXCHANGE_ID}|${exchange.value}` }).toString();
      }
      return {
        fullUrl: urls.get(refOf(resource)),
        resource: copy,
        request: { method: 'POST', url: copy.resourceType, ifNoneExist },
      };
    }),
  };
}

/** The clinical content of a record without the parts every server sets for itself. */
export function comparable(resource: FhirResource) {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'reference')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, strip(item)]),
    );
  };
  const { id, meta, ...content } = resource;
  void id;
  void meta;
  const copy = strip(content) as Record<string, unknown>;
  if (resource.resourceType !== 'Patient') delete copy.identifier;
  return copy;
}
