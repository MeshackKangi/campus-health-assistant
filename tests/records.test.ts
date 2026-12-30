import type { Condition, Encounter, Observation, Patient, ServiceRequest, Task } from 'fhir/r4';
import { describe, expect, it, vi } from 'vitest';
import { createFhirClient, escapeSearch, isFhirId } from '@/lib/fhir/client';
import { buildHospitalBundle, NOT_SHARED } from '@/lib/referral/exchange';
import { buildPatient, buildReferral, buildVisit, describeObservation, pastDate } from '@/lib/referral/records';

const student = { studentNumber: ' ccs/00054/022 ', given: 'Test', family: 'Student', gender: 'female', birthDate: '2004-05-06', phone: '0700 000 000' };
const visit = { reason: 'Fever', condition: 'Suspected malaria', notes: '', temperature: '38.6', pulse: '', systolic: '118', diastolic: '76' };
const referral = { service: 'Laboratory tests', reason: 'Fever for 3 days', priority: 'urgent', note: '', agreed: true };

describe('student details', () => {
  it('uses one spelling of the student number', () => {
    expect(buildPatient(student).identifier?.[0].value).toBe('CCS/00054/022');
  });
  it.each([
    [{ studentNumber: '123' }, /CCS\/00054\/022/], [{ family: ' ' }, /Family name/], [{ gender: 'x' }, /gender/],
    [{ birthDate: '2004-02-31' }, /valid date/], [{ birthDate: '2999-01-01' }, /future/], [{ phone: '12' }, /digits/],
  ])('refuses %o', (change, message) => {
    expect(() => buildPatient({ ...student, ...change })).toThrow(message);
  });
  it('knows today by the Kenyan calendar', () => {
    const lateEvening = new Date('2027-01-10T22:00:00Z');
    expect(pastDate('2027-01-11', 'Date', lateEvening)).toBe('2027-01-11');
    expect(() => pastDate('2027-01-12', 'Date', lateEvening)).toThrow(/future/);
  });
});

describe('a clinic visit', () => {
  it('saves the visit with its condition and measurements', () => {
    const types = buildVisit(visit, 'p1').entry!.map((entry) => entry.resource!.resourceType);
    expect(types).toEqual(['Encounter', 'Condition', 'Observation', 'Observation']);
  });
  it('shows blood pressure the usual way', () => {
    const last = buildVisit(visit, 'p1').entry!.at(-1)!.resource as Observation;
    expect(describeObservation(last)).toBe('Blood pressure 118/76 mmHg');
  });
  it.each([
    [{ temperature: '386' }, /between 30 and 45/], [{ temperature: 'hot' }, /between/], [{ diastolic: '' }, /both numbers/],
    [{ systolic: '70', diastolic: '110' }, /higher/], [{ reason: '' }, /Reason/], [{ condition: '', notes: 'x' }, /condition/],
  ])('refuses %o', (change, message) => {
    expect(() => buildVisit({ ...visit, ...change }, 'p1')).toThrow(message);
  });
});

describe('a referral', () => {
  it('starts as not sent, linked to its request', () => {
    const [request, task] = buildReferral(referral, 'p1', ['Condition/c1']).entry!;
    expect((task.resource as Task).status).toBe('draft');
    expect((task.resource as Task).focus?.reference).toBe(request.fullUrl);
  });
  it('is not created unless the student agreed', () => {
    expect(() => buildReferral({ ...referral, agreed: false }, 'p1', [])).toThrow(/agree/);
  });
});

describe('what the hospital receives', () => {
  const patient: Patient = {
    ...buildPatient(student), id: 'p1', address: [{ text: 'Hostel 4' }], contact: [{ name: { text: 'Parent' } }],
    identifier: [...buildPatient(student).identifier!, { system: 'https://example.org/national-id', value: '999' }],
  };
  const condition: Condition = {
    resourceType: 'Condition', id: 'c1', subject: { reference: 'Patient/p1' }, encounter: { reference: 'Encounter/e1' }, code: { text: 'Malaria' },
  };
  const encounter: Encounter = { resourceType: 'Encounter', id: 'e1', status: 'finished', class: { code: 'AMB' }, subject: { reference: 'Patient/p1' } };
  const request: ServiceRequest = {
    resourceType: 'ServiceRequest', id: 's1', status: 'active', intent: 'order', subject: { reference: 'Patient/p1' }, supportingInfo: [{ reference: 'Condition/c1' }],
  };
  const task: Task = { resourceType: 'Task', id: 't1', status: 'draft', intent: 'order', focus: { reference: 'ServiceRequest/s1' }, for: { reference: 'Patient/p1' } };
  const text = (shared: (Condition | Encounter)[]) => JSON.stringify(buildHospitalBundle({ patient, shared, request, task }));

  it('leaves out address, contacts and other id numbers', () => {
    expect(text([condition])).not.toMatch(/Hostel|Parent|999/);
  });
  it('drops the link to a visit that was not shared', () => {
    expect(text([condition])).not.toContain('Encounter/e1');
    expect(text([condition])).toContain(NOT_SHARED);
  });
  it('keeps no address from the clinic server', () => {
    expect(text([condition, encounter])).not.toMatch(/"reference":"(?!urn:uuid:)/);
  });
  it('creates each record only if the hospital does not have it', () => {
    const bundle = buildHospitalBundle({ patient, shared: [condition], request, task });
    expect(bundle.entry!.every((entry) => entry.request?.method === 'POST' && entry.request.ifNoneExist)).toBe(true);
    expect((bundle.entry!.at(-1)!.resource as Task).status).toBe('requested');
  });
});

describe('talking to a FHIR server', () => {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  it('refuses ids that could change the address', async () => {
    const fetcher = vi.fn();
    await expect(createFhirClient('http://x/fhir', fetcher).read('Patient', '../Task/1')).rejects.toThrow('Not found');
    expect(fetcher).not.toHaveBeenCalled();
    expect(isFhirId('..')).toBe(false);
  });
  it('reads every page of a long list from our own address', async () => {
    const page = (id: string, url?: string) => ({ resourceType: 'Bundle', type: 'searchset', entry: [{ resource: { resourceType: 'Task', id } }], link: url ? [{ relation: 'next', url }] : [] });
    const fetcher = vi.fn().mockResolvedValueOnce(reply(page('1', 'http://inside:8080/fhir?_getpages=abc'))).mockResolvedValueOnce(reply(page('2')));
    expect(await createFhirClient('http://outside/fhir', fetcher).search('Task', {})).toHaveLength(2);
    expect(fetcher.mock.calls[1][0]).toBe('http://outside/fhir?_getpages=abc');
  });
  it('explains when the server is down', async () => {
    const down = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(createFhirClient('http://x', down).search('Task', {})).rejects.toMatchObject({ status: 0 });
  });
  it('sends the version it read, so changes by others are not overwritten', async () => {
    const fetcher = vi.fn().mockResolvedValue(reply({}));
    await createFhirClient('http://x', fetcher).update({ resourceType: 'Patient', id: '1', meta: { versionId: '3' } });
    expect(fetcher.mock.calls[0][1].headers['If-Match']).toBe('W/"3"');
  });
  it('escapes characters that mean something in a search', () => {
    expect(escapeSearch('a,b|c$d')).toBe('a\\,b\\|c\\$d');
  });
});
