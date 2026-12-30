import type { Task } from 'fhir/r4';
import { describe, expect, it } from 'vitest';
import { advance, applyHospitalProgress, feedbackRate, isOpen, readFeedback, type ReferralStatus } from '@/lib/referral/workflow';

const task = (status: ReferralStatus): Task => ({ resourceType: 'Task', id: '1', status, intent: 'order' });
const feedback = { seenOn: '2027-01-20', findings: 'Simple fracture', treatment: 'Cast fitted', followUp: 'Check in 2 weeks' };
const completed = () => advance(task('accepted'), { to: 'completed', feedback });

describe('moving a referral forward', () => {
  it('goes from draft to completed one step at a time', () => {
    const sent = advance(task('draft'), { to: 'requested' });
    const accepted = advance(sent, { to: 'accepted' });
    const done = advance(accepted, { to: 'completed', feedback });
    expect(done.status).toBe('completed');
    expect(readFeedback(done)).toEqual(feedback);
    expect(isOpen(done)).toBe(false);
  });

  it.each([
    ['draft', 'accepted'], ['requested', 'completed'], ['rejected', 'accepted'], ['completed', 'accepted'], ['accepted', 'rejected'],
  ] as const)('does not allow %s to become %s', (from, to) => {
    const change = to === 'completed' ? { to, feedback } : to === 'rejected' ? { to, reason: 'x' } : { to };
    expect(() => advance(task(from), change)).toThrow(/cannot become/);
  });

  it.each(['seenOn', 'findings', 'treatment'] as const)('cannot be completed without %s', (field) => {
    expect(() => advance(task('accepted'), { to: 'completed', feedback: { ...feedback, [field]: '  ' } })).toThrow(/needed/);
  });

  it('needs a reason to decline', () => {
    expect(() => advance(task('requested'), { to: 'rejected', reason: ' ' })).toThrow(/reason/);
    expect(advance(task('requested'), { to: 'rejected', reason: 'No beds' }).statusReason?.text).toBe('No beds');
  });

  it('does not change the task it was given', () => {
    const before = task('draft');
    advance(before, { to: 'requested' });
    expect(before.status).toBe('draft');
  });
});

describe('bringing hospital progress back to the clinic', () => {
  it('copies the outcome, even if several steps happened in between', () => {
    const result = applyHospitalProgress(task('requested'), completed());
    expect(result.task.status).toBe('completed');
    expect(readFeedback(result.task)).toEqual(feedback);
  });

  it('keeps the referral open when the hospital completes it without feedback', () => {
    const result = applyHospitalProgress(task('requested'), task('completed'));
    expect(result.task.status).toBe('accepted');
    expect(result.missingFeedback).toBe(true);
  });

  it('copies the reason when the hospital declines', () => {
    const declined = advance(task('requested'), { to: 'rejected', reason: 'No specialist' });
    expect(applyHospitalProgress(task('requested'), declined).task.statusReason?.text).toBe('No specialist');
  });

  it('repairs a referral that arrived but was never marked as sent', () => {
    expect(applyHospitalProgress(task('draft'), task('requested')).task.status).toBe('requested');
  });

  it('reports no change when nothing happened', () => {
    expect(applyHospitalProgress(task('accepted'), task('accepted')).changed).toBe(false);
  });
});

it('counts the share of accepted referrals that returned feedback', () => {
  expect(feedbackRate([task('requested'), task('accepted'), completed(), task('rejected')])).toEqual({ accepted: 2, withFeedback: 1 });
});
