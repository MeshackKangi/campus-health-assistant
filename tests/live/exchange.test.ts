import type { FhirResource, OperationOutcome } from 'fhir/r4';
import { beforeAll, describe, expect, it } from 'vitest';
import { createFhirClient } from '@/lib/fhir/client';
import { EXCHANGE_ID, STUDENT_NUMBER } from '@/lib/referral/codes';
import { comparable, patientForHospital } from '@/lib/referral/exchange';
import { createReferralService } from '@/lib/referral/service';
import { readFeedback } from '@/lib/referral/workflow';

const clinic = createFhirClient(process.env.CLINIC_FHIR_URL ?? 'http://127.0.0.1:8090/fhir');
const hospital = createFhirClient(process.env.HOSPITAL_FHIR_URL ?? 'http://127.0.0.1:8091/fhir');
const service = createReferralService(clinic, hospital);

const number = `TST/${Date.now().toString(36).toUpperCase().slice(-6)}/027`;
const student = { studentNumber: number, given: 'Simulated', family: 'Student', gender: 'female', birthDate: '2004-05-06', phone: '0700000000' };
const visit = { reason: 'Fever and headache', condition: 'Suspected malaria', notes: 'Started 3 days ago', temperature: '38.6', pulse: '96', systolic: '118', diastolic: '76' };
const referral = { service: 'Laboratory tests', reason: 'Fever for 3 days', priority: 'urgent', note: 'Allergic to penicillin', agreed: true };
const feedback = { seenOn: '2026-12-01', findings: 'Malaria confirmed', treatment: 'Artemether-lumefantrine', followUp: 'Review in 1 week' };

const errorsIn = (outcome: OperationOutcome) =>
  outcome.issue.filter((issue) => issue.severity === 'error' || issue.severity === 'fatal').map((issue) => issue.diagnostics ?? issue.details?.text);

let patientId = '';
let shared: string[] = [];
const refer = () => service.clinic.refer(patientId, referral, shared);
const atHospital = async (taskId: string) => (await hospital.search('Task', { identifier: `${EXCHANGE_ID}|Task/${taskId}` }));

beforeAll(async () => {
  patientId = (await service.clinic.registerStudent(student)).id!;
  await service.clinic.recordVisit(patientId, visit);
  const { encounters, conditions, observations } = await service.clinic.history(patientId);
  shared = [...encounters, ...conditions, ...observations].map((item) => `${item.resourceType}/${item.id}`);
});

describe('records at the clinic', () => {
  it('keeps the whole visit', () => expect(shared).toHaveLength(5));
  it('finds the student by number in any spelling, and by name', async () => {
    expect((await service.clinic.findStudents(number.toLowerCase())).map((p) => p.id)).toEqual([patientId]);
    expect((await service.clinic.findStudents('simulated')).some((p) => p.id === patientId)).toBe(true);
  });
  it('refuses to register the same student twice', async () => {
    await expect(service.clinic.registerStudent(student)).rejects.toThrow('already registered');
  });
});

describe('hypothesis 1: valid records, exchanged without loss', () => {
  it('passes FHIR validation and arrives unchanged', async () => {
    const { taskId, sent } = await refer();
    expect(sent).toBe(true);
    const mine = await service.clinic.referral(taskId);
    const [remoteTask] = await atHospital(taskId);
    const theirs = await service.hospital.referral(remoteTask.id!);

    const local: FhirResource[] = await Promise.all(shared.map((ref) => {
      const [type, id] = ref.split('/');
      return clinic.read(type as 'Encounter', id);
    }));
    const problems: Record<string, unknown> = {};
    for (const resource of [mine.patient, mine.request, mine.task, ...local]) {
      const errors = errorsIn(await clinic.validate(resource));
      if (errors.length) problems[resource.resourceType] = errors;
    }
    expect(problems).toEqual({});

    expect(theirs.shared.map(comparable)).toEqual(local.map(comparable));
    expect(comparable(theirs.request)).toEqual(comparable(mine.request));
    expect(comparable(theirs.patient)).toEqual(comparable(patientForHospital(mine.patient)));
  });
});

describe('hypothesis 2: every completed referral returns its outcome', () => {
  it('brings feedback back to the clinic and closes both records', async () => {
    const { taskId } = await refer();
    const [remote] = await atHospital(taskId);
    await service.hospital.update(remote.id!, { to: 'accepted' });
    expect((await service.clinic.sync(taskId)).task.status).toBe('accepted');
    await expect(service.hospital.update(remote.id!, { to: 'completed', feedback: { ...feedback, findings: '' } })).rejects.toThrow('needed');
    await service.hospital.update(remote.id!, { to: 'completed', feedback });

    const { task } = await service.clinic.sync(taskId);
    expect(readFeedback(task)).toEqual(feedback);
    expect(errorsIn(await clinic.validate(task))).toEqual([]);
    expect((await service.clinic.referral(taskId)).request.status).toBe('completed');
  });

  it('stays open if another hospital system completes it without feedback', async () => {
    const { taskId } = await refer();
    const [remote] = await atHospital(taskId);
    await hospital.update({ ...remote, status: 'completed' });
    const result = await service.clinic.sync(taskId);
    expect(result.missingFeedback).toBe(true);
    expect(result.task.status).toBe('accepted');
  });

  it('returns the reason when the hospital declines', async () => {
    const { taskId } = await refer();
    const [remote] = await atHospital(taskId);
    await service.hospital.update(remote.id!, { to: 'rejected', reason: 'No specialist today' });
    expect((await service.clinic.sync(taskId)).task.statusReason?.text).toBe('No specialist today');
    expect((await service.clinic.referral(taskId)).request.status).toBe('revoked');
  });
});

describe('when things go wrong', () => {
  it('keeps the referral when the hospital is down, and sends it once later', async () => {
    const offline = createReferralService(clinic, createFhirClient('http://127.0.0.1:9/fhir'));
    const { taskId, sent } = await offline.clinic.refer(patientId, referral, shared);
    expect(sent).toBe(false);
    expect((await service.clinic.referral(taskId)).task.status).toBe('draft');
    expect((await service.clinic.send(taskId)).status).toBe('requested');
  });

  it('sending again makes no duplicate and does not undo the hospital’s work', async () => {
    const { taskId } = await refer();
    const [remote] = await atHospital(taskId);
    await service.hospital.update(remote.id!, { to: 'accepted' });
    // As if the clinic had crashed before noting that the referral arrived
    const { task } = await service.clinic.referral(taskId);
    await clinic.update({ ...task, status: 'draft' });
    await service.clinic.send(taskId);
    const copies = await atHospital(taskId);
    expect(copies.map((copy) => copy.status)).toEqual(['accepted']);
    expect(await hospital.search('Patient', { identifier: `${STUDENT_NUMBER}|${number}` })).toHaveLength(1);
  });

  it('two people saving at once: the second is told, not silently overwritten', async () => {
    const { task } = await service.clinic.referral((await refer()).taskId);
    await clinic.update({ ...task, description: 'first' });
    await expect(clinic.update({ ...task, description: 'second' })).rejects.toMatchObject({ isConflict: true });
  });

  it('refuses to share another student’s records', async () => {
    const other = await service.clinic.registerStudent({ ...student, studentNumber: `${number.slice(0, -3)}028` });
    await expect(service.clinic.refer(other.id!, referral, shared)).rejects.toThrow('own records');
  });
});
