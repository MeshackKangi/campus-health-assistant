'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { FhirError } from '@/lib/fhir/client';
import { fullName, InputError, pastDate } from '@/lib/referral/records';
import { referrals, requireRole, signIn, signOut } from '@/lib/referral/server';
import { WorkflowError } from '@/lib/referral/workflow';

export type FormState = { error?: string; done?: string };

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** Turns expected problems into a message on the form. Anything else is a bug and is not hidden. */
async function attempt(work: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await work()) ?? {};
  } catch (error) {
    if (error instanceof InputError || error instanceof WorkflowError) return { error: error.message };
    if (error instanceof FhirError) {
      if (error.isConflict) return { error: 'Someone else changed this record. Reload the page and try again.' };
      console.error('FHIR server:', error.status, error.message);
      return { error: error.status === 0 ? 'The records server could not be reached. Nothing was saved. Try again in a minute.' : 'The records server did not accept this. Nothing was saved.' };
    }
    throw error;
  }
}

export async function enterAs(_: FormState, form: FormData): Promise<FormState> {
  const role = text(form, 'role');
  let target = '';
  const state = await attempt(async () => {
    if (role === 'clinic') {
      await signIn({ role, name: 'Clinic staff' });
      target = '/clinic';
    } else if (role === 'hospital') {
      await signIn({ role, name: 'Hospital staff' });
      target = '/hospital';
    } else {
      const patient = await referrals().studentByNumber(text(form, 'studentNumber'));
      if (!patient?.id) throw new InputError('No simulated student has that number.');
      await signIn({ role: 'student', name: fullName(patient), patientId: patient.id });
      target = '/my-referrals';
    }
  });
  if (target) redirect(target);
  return state;
}

export async function leave() {
  await signOut();
  redirect('/referrals');
}

export async function registerStudent(_: FormState, form: FormData): Promise<FormState> {
  await requireRole('clinic');
  let id = '';
  const state = await attempt(async () => {
    const patient = await referrals().clinic.registerStudent({
      studentNumber: text(form, 'studentNumber'), given: text(form, 'given'), family: text(form, 'family'),
      gender: text(form, 'gender'), birthDate: text(form, 'birthDate'), phone: text(form, 'phone'),
    });
    id = patient.id!;
  });
  if (id) redirect(`/clinic/students/${id}`);
  return state;
}

export async function recordVisit(patientId: string, _: FormState, form: FormData): Promise<FormState> {
  await requireRole('clinic');
  let saved = false;
  const state = await attempt(async () => {
    await referrals().clinic.recordVisit(patientId, {
      reason: text(form, 'reason'), condition: text(form, 'condition'), notes: text(form, 'notes'),
      temperature: text(form, 'temperature'), pulse: text(form, 'pulse'),
      systolic: text(form, 'systolic'), diastolic: text(form, 'diastolic'),
    });
    saved = true;
  });
  if (saved) redirect(`/clinic/students/${patientId}`);
  return state;
}

export async function referStudent(patientId: string, _: FormState, form: FormData): Promise<FormState> {
  await requireRole('clinic');
  let taskId = '';
  const state = await attempt(async () => {
    const shared = form.getAll('shared').filter((item): item is string => typeof item === 'string' && /^(Encounter|Condition|Observation)\/[A-Za-z0-9\-.]{1,64}$/.test(item));
    const result = await referrals().clinic.refer(patientId, {
      service: text(form, 'service'), reason: text(form, 'reason'), priority: text(form, 'priority'),
      note: text(form, 'note'), agreed: form.get('agreed') === 'on',
    }, shared);
    taskId = result.taskId;
  });
  if (taskId) redirect(`/clinic/referrals/${taskId}`);
  return state;
}

export async function sendAgain(taskId: string): Promise<FormState> {
  await requireRole('clinic');
  return attempt(async () => {
    await referrals().clinic.send(taskId);
    revalidatePath(`/clinic/referrals/${taskId}`);
    return { done: 'Sent to the hospital.' };
  });
}

export async function checkOne(taskId: string): Promise<FormState> {
  await requireRole('clinic');
  return attempt(async () => {
    const { missingFeedback } = await referrals().clinic.sync(taskId);
    revalidatePath(`/clinic/referrals/${taskId}`);
    return { done: missingFeedback ? 'The hospital closed this referral without feedback. Ask them for the outcome.' : 'Up to date with the hospital.' };
  });
}

export async function checkAll(): Promise<FormState> {
  await requireRole('clinic');
  return attempt(async () => {
    const { failed } = await referrals().clinic.syncAll();
    revalidatePath('/clinic');
    return failed ? { error: 'The hospital could not be reached for some referrals, so their status may be out of date.' } : { done: 'Up to date with the hospital.' };
  });
}

export async function acceptReferral(taskId: string): Promise<FormState> {
  await requireRole('hospital');
  return attempt(async () => {
    await referrals().hospital.update(taskId, { to: 'accepted' });
    revalidatePath(`/hospital/${taskId}`);
  });
}

export async function declineReferral(taskId: string, _: FormState, form: FormData): Promise<FormState> {
  await requireRole('hospital');
  return attempt(async () => {
    await referrals().hospital.update(taskId, { to: 'rejected', reason: text(form, 'reason') });
    revalidatePath(`/hospital/${taskId}`);
  });
}

export async function sendFeedback(taskId: string, _: FormState, form: FormData): Promise<FormState> {
  await requireRole('hospital');
  return attempt(async () => {
    await referrals().hospital.update(taskId, {
      to: 'completed',
      feedback: {
        seenOn: pastDate(text(form, 'seenOn'), 'Date seen'), findings: text(form, 'findings'),
        treatment: text(form, 'treatment'), followUp: text(form, 'followUp'),
      },
    });
    revalidatePath(`/hospital/${taskId}`);
  });
}
