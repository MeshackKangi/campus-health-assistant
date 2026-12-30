import type { Condition, Encounter, Observation } from 'fhir/r4';
import { ActionButton, ActionForm } from '@/components/referral/forms';
import { FeedbackFacts, Field, PatientFacts, RecordList, RequestFacts, Section, shareable, Shell, today } from '@/components/referral/ui';
import { fullName } from '@/lib/referral/records';
import { orNotFound, referrals, requireRole } from '@/lib/referral/server';
import { statusOf } from '@/lib/referral/workflow';
import { acceptReferral, declineReferral, sendFeedback } from '../../actions';

export default async function HospitalReferral({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole('hospital');
  const { id } = await params;
  const { task, request, patient, shared } = await orNotFound(referrals().hospital.referral(id));
  const status = statusOf(task);
  const only = <T extends { resourceType: string }>(type: T['resourceType']) => shared.filter((item) => item.resourceType === type) as unknown as T[];
  const records = shareable({ encounters: only<Encounter>('Encounter'), conditions: only<Condition>('Condition'), observations: only<Observation>('Observation') });
  return (
    <Shell actor={actor} title={fullName(patient)} back={{ href: '/hospital', label: 'Referrals received' }}>
      <RequestFacts request={request} task={task} side="hospital" />
      <Section title="Student"><PatientFacts patient={patient} /></Section>
      <Section title="Shared by the clinic"><RecordList items={records} empty="The clinic shared no records with this referral." /></Section>
      {status === 'requested' && (
        <Section title="Answer this referral">
          <ActionButton action={acceptReferral.bind(null, id)} label="Accept referral" />
          <details className="pt-2"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-teal-900">Decline instead</summary>
            <ActionForm action={declineReferral.bind(null, id)} submit="Decline referral" quiet><Field label="Reason, sent to the clinic" name="reason" area required /></ActionForm>
          </details>
        </Section>
      )}
      {status === 'accepted' && (
        <Section title="Return feedback to the clinic">
          <p>The referral stays open until this is sent.</p>
          <ActionForm action={sendFeedback.bind(null, id)} submit="Send feedback and complete">
            <Field label="Date seen" name="seenOn" type="date" max={today()} required />
            <Field label="Findings" name="findings" area required />
            <Field label="Treatment given" name="treatment" area required />
            <Field label="Follow-up at the clinic (optional)" name="followUp" area />
          </ActionForm>
        </Section>
      )}
      {status === 'completed' && <Section title="Feedback sent"><FeedbackFacts task={task} /></Section>}
    </Shell>
  );
}
