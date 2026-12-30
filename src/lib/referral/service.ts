import type { Patient, ServiceRequest, Task } from 'fhir/r4';
import { escapeSearch, FhirError, type FhirClient } from '../fhir/client';
import { EXCHANGE_ID, STUDENT_NUMBER } from './codes';
import { buildHospitalBundle, type SharedRecord } from './exchange';
import {
  buildPatient, buildReferral, buildVisit, InputError, normaliseStudentNumber, studentNumber,
  type ReferralInput, type StudentInput, type VisitInput,
} from './records';
import { advance, applyHospitalProgress, isOpen, statusOf, type Change } from './workflow';

export type Referral = { task: Task; request: ServiceRequest; patient: Patient };

const idIn = (reference: string | undefined, type: string) => {
  const match = reference?.match(new RegExp(`(?:^|/)${type}/([^/]+)`));
  if (!match) throw new FhirError(`This record has no ${type}.`, 422);
  return match[1];
};

/** Everything the web pages may do. Pages never talk to a FHIR server themselves. */
export function createReferralService(clinic: FhirClient, hospital: FhirClient) {
  async function load(server: FhirClient, taskId: string): Promise<Referral> {
    const task = await server.read('Task', taskId);
    const [request, patient] = await Promise.all([
      server.read('ServiceRequest', idIn(task.focus?.reference, 'ServiceRequest')),
      server.read('Patient', idIn(task.for?.reference, 'Patient')),
    ]);
    return { task, request, patient };
  }

  async function list(server: FhirClient, params: Record<string, string> = {}): Promise<Referral[]> {
    const tasks = await server.search('Task', { _sort: '-authored-on', ...params });
    const fetchAll = async <T extends 'ServiceRequest' | 'Patient'>(type: T, ids: string[]) => {
      const unique = [...new Set(ids)];
      const found: Awaited<ReturnType<typeof server.search<T>>> = [];
      for (let i = 0; i < unique.length; i += 50) {
        found.push(...(await server.search(type, { _id: unique.slice(i, i + 50).join(',') })));
      }
      return new Map(found.map((item) => [(item as { id?: string }).id!, item]));
    };
    const [requests, patients] = await Promise.all([
      fetchAll('ServiceRequest', tasks.map((task) => idIn(task.focus?.reference, 'ServiceRequest'))),
      fetchAll('Patient', tasks.map((task) => idIn(task.for?.reference, 'Patient'))),
    ]);
    return tasks.flatMap((task) => {
      const request = requests.get(idIn(task.focus?.reference, 'ServiceRequest'));
      const patient = patients.get(idIn(task.for?.reference, 'Patient'));
      return request && patient ? [{ task, request, patient }] : [];
    });
  }

  async function history(server: FhirClient, patientId: string) {
    const patient = `Patient/${patientId}`;
    const [encounters, conditions, observations] = await Promise.all([
      server.search('Encounter', { subject: patient, _sort: '-date' }),
      server.search('Condition', { subject: patient, _sort: '-recorded-date' }),
      server.search('Observation', { subject: patient, _sort: '-date' }),
    ]);
    return { encounters, conditions, observations };
  }

  /** The records named by the request, checked to belong to this student. */
  async function sharedRecords(server: FhirClient, request: ServiceRequest, patientId: string) {
    const records = await Promise.all(
      (request.supportingInfo ?? []).flatMap((item) => {
        const match = item.reference?.match(/(Encounter|Condition|Observation)\/([^/]+)/);
        return match ? [server.read(match[1] as SharedRecord['resourceType'], match[2])] : [];
      }),
    );
    if (records.some((record) => record.subject?.reference !== `Patient/${patientId}`)) {
      throw new InputError('Only this student’s own records can be shared.');
    }
    return records as SharedRecord[];
  }

  const hospitalTask = async (clinicTaskId: string) =>
    (await hospital.search('Task', { identifier: `${EXCHANGE_ID}|Task/${clinicTaskId}` }))[0];

  /** Safe to repeat: the hospital ignores anything it already has. */
  async function send(taskId: string) {
    const { task, request, patient } = await load(clinic, taskId);
    if (statusOf(task) !== 'draft') return task;
    const shared = await sharedRecords(clinic, request, patient.id!);
    await hospital.transaction(buildHospitalBundle({ patient, shared, request, task }));
    return clinic.update(advance(task, { to: 'requested' }));
  }

  async function sync(taskId: string) {
    const { task, request } = await load(clinic, taskId);
    if (!isOpen(task)) return { task, missingFeedback: false };
    const remote = await hospitalTask(taskId);
    if (!remote) return { task, missingFeedback: false };
    const result = applyHospitalProgress(task, remote);
    if (!result.changed) return { task, missingFeedback: result.missingFeedback };
    const saved = await clinic.update(result.task);
    const status = statusOf(saved);
    if (status === 'completed' || status === 'rejected') {
      await clinic.update({ ...request, status: status === 'completed' ? 'completed' : 'revoked' });
    }
    return { task: saved, missingFeedback: result.missingFeedback };
  }

  return {
    clinic: {
      async findStudents(text: string) {
        const query = text.trim();
        if (!query) return clinic.search('Patient', { _sort: 'family' });
        const byNumber = /[/\d]/.test(query);
        return clinic.search('Patient', byNumber
          ? { identifier: `${STUDENT_NUMBER}|${escapeSearch(normaliseStudentNumber(query))}` }
          : { name: query.split(/\s+/).map(escapeSearch)[0], _sort: 'family' });
      },
      async registerStudent(input: StudentInput) {
        const patient = buildPatient(input);
        const same = await clinic.search('Patient', { identifier: `${STUDENT_NUMBER}|${studentNumber(patient)}` });
        if (same.length) throw new InputError('A student with this number is already registered.');
        return clinic.create(patient);
      },
      student: (id: string) => clinic.read('Patient', id),
      history: (id: string) => history(clinic, id),
      async recordVisit(patientId: string, input: VisitInput) {
        await clinic.read('Patient', patientId);
        await clinic.transaction(buildVisit(input, patientId));
      },
      /** Saves first, then sends, so nothing is lost if the hospital cannot be reached. */
      async refer(patientId: string, input: ReferralInput, sharedRefs: string[]) {
        await clinic.read('Patient', patientId);
        const bundle = buildReferral(input, patientId, sharedRefs);
        await sharedRecords(clinic, bundle.entry![0].resource as ServiceRequest, patientId);
        const saved = await clinic.transaction(bundle);
        const taskId = idIn(saved.entry?.[1]?.response?.location, 'Task');
        try {
          await send(taskId);
          return { taskId, sent: true };
        } catch (error) {
          if (error instanceof FhirError) return { taskId, sent: false };
          throw error;
        }
      },
      referrals: () => list(clinic),
      referralsOf: (patientId: string) => list(clinic, { patient: `Patient/${patientId}` }),
      referral: (taskId: string) => load(clinic, taskId),
      send,
      sync,
      async syncAll() {
        const open = (await clinic.search('Task', { status: 'requested,accepted' }));
        let failed = 0;
        for (const task of open) {
          try {
            await sync(task.id!);
          } catch (error) {
            if (!(error instanceof FhirError)) throw error;
            failed++;
          }
        }
        return { checked: open.length, failed };
      },
    },
    hospital: {
      referrals: () => list(hospital),
      async referral(taskId: string) {
        const referral = await load(hospital, taskId);
        return { ...referral, shared: await sharedRecords(hospital, referral.request, referral.patient.id!) };
      },
      async update(taskId: string, change: Exclude<Change, { to: 'requested' }>) {
        const { task, request } = await load(hospital, taskId);
        const saved = await hospital.update(advance(task, change));
        if (change.to !== 'accepted') {
          await hospital.update({ ...request, status: change.to === 'completed' ? 'completed' : 'revoked' });
        }
        return saved;
      },
    },
    async studentByNumber(number: string) {
      const found = await clinic.search('Patient', { identifier: `${STUDENT_NUMBER}|${escapeSearch(normaliseStudentNumber(number))}` });
      return found[0] as Patient | undefined;
    },
  };
}

export type ReferralService = ReturnType<typeof createReferralService>;
