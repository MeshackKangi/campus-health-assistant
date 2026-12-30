import type { Task, TaskOutput } from 'fhir/r4';
import { FEEDBACK_FIELD } from './codes';

/**
 * A referral moves in one direction:
 *
 *   draft -> requested -> accepted -> completed
 *                     \-> rejected
 *
 * "draft" means saved at the clinic but not yet received by the hospital.
 */
export type ReferralStatus = 'draft' | 'requested' | 'accepted' | 'rejected' | 'completed';

export const STATUS_LABEL: Record<ReferralStatus, string> = {
  draft: 'Not sent yet',
  requested: 'Sent, waiting for the hospital',
  accepted: 'Accepted by the hospital',
  rejected: 'Declined by the hospital',
  completed: 'Seen, feedback received',
};

const NEXT: Record<ReferralStatus, ReferralStatus[]> = {
  draft: ['requested'],
  requested: ['accepted', 'rejected'],
  accepted: ['completed'],
  rejected: [],
  completed: [],
};

export class WorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkflowError';
  }
}

export type Feedback = {
  seenOn: string;
  findings: string;
  treatment: string;
  followUp?: string;
};

const FIELDS = {
  seenOn: 'Date seen',
  findings: 'Findings',
  treatment: 'Treatment given',
  followUp: 'Follow-up at the clinic',
} as const;

export function statusOf(task: Task): ReferralStatus {
  if (task.status in NEXT) return task.status as ReferralStatus;
  throw new WorkflowError(`This referral has a status the system does not use: ${task.status}.`);
}

export const isOpen = (task: Task) => NEXT[statusOf(task)].length > 0;

export function readFeedback(task: Task): Feedback | null {
  const get = (field: keyof typeof FIELDS) => {
    const output = task.output?.find((item) => item.type.coding?.some((c) => c.system === FEEDBACK_FIELD && c.code === field));
    return (output?.valueString ?? output?.valueDate ?? '').trim();
  };
  const feedback = { seenOn: get('seenOn'), findings: get('findings'), treatment: get('treatment'), followUp: get('followUp') || undefined };
  return feedback.seenOn && feedback.findings && feedback.treatment ? feedback : null;
}

function writeFeedback(feedback: Feedback): TaskOutput[] {
  return (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).flatMap((field) => {
    const value = feedback[field]?.trim();
    if (!value) return [];
    const type = { coding: [{ system: FEEDBACK_FIELD, code: field, display: FIELDS[field] }], text: FIELDS[field] };
    return [field === 'seenOn' ? { type, valueDate: value } : { type, valueString: value }];
  });
}

export type Change =
  | { to: 'requested' }
  | { to: 'accepted' }
  | { to: 'rejected'; reason: string }
  | { to: 'completed'; feedback: Feedback };

/** The only way a referral changes status. Completing one without feedback is not possible. */
export function advance(task: Task, change: Change, now = new Date()): Task {
  const from = statusOf(task);
  if (!NEXT[from].includes(change.to)) {
    throw new WorkflowError(`A referral that is "${STATUS_LABEL[from]}" cannot become "${STATUS_LABEL[change.to]}".`);
  }

  const next: Task = { ...task, status: change.to, lastModified: now.toISOString() };

  if (change.to === 'rejected') {
    if (!change.reason.trim()) throw new WorkflowError('Give a reason for declining, so the clinic can act on it.');
    next.statusReason = { text: change.reason.trim() };
  }
  if (change.to === 'completed') {
    next.output = writeFeedback(change.feedback);
    if (!readFeedback(next)) throw new WorkflowError('Date seen, findings and treatment are needed before a referral can be completed.');
  }
  return next;
}

/**
 * Brings the hospital's progress into the clinic's copy, one allowed step at a time.
 * A hospital system that completes a referral without feedback leaves it open here.
 */
export function applyHospitalProgress(clinic: Task, hospital: Task, now = new Date()): { task: Task; changed: boolean; missingFeedback: boolean } {
  let task = clinic;
  const target = statusOf(hospital);
  const missingFeedback = target === 'completed' && !readFeedback(hospital);

  if (statusOf(task) === 'draft') task = advance(task, { to: 'requested' }, now);
  if (statusOf(task) === 'requested' && (target === 'accepted' || target === 'completed')) task = advance(task, { to: 'accepted' }, now);
  if (statusOf(task) === 'requested' && target === 'rejected') {
    task = advance(task, { to: 'rejected', reason: hospital.statusReason?.text || 'No reason given' }, now);
  }
  if (statusOf(task) === 'accepted' && target === 'completed' && !missingFeedback) {
    task = advance(task, { to: 'completed', feedback: readFeedback(hospital)! }, now);
  }
  return { task, changed: task !== clinic, missingFeedback };
}

/** Second hypothesis of the proposal: how many completed referrals returned their outcome. */
export function feedbackRate(tasks: Task[]) {
  const accepted = tasks.filter((task) => ['accepted', 'completed'].includes(task.status));
  const withFeedback = accepted.filter((task) => readFeedback(task) !== null);
  return { accepted: accepted.length, withFeedback: withFeedback.length };
}
