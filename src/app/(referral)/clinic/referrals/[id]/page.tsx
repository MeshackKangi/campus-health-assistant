import { ActionButton } from '@/components/referral/forms';
import { FeedbackFacts, RequestFacts, Section, Shell } from '@/components/referral/ui';
import { fullName } from '@/lib/referral/records';
import { orNotFound, referrals, requireRole } from '@/lib/referral/server';
import { isOpen, statusOf } from '@/lib/referral/workflow';
import { checkOne, sendAgain } from '../../../actions';

export default async function ClinicReferral({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole('clinic');
  const { id } = await params;
  const { task, request, patient } = await orNotFound(referrals().clinic.referral(id));
  const status = statusOf(task);
  return (
    <Shell actor={actor} title={`Referral for ${fullName(patient)}`} back={{ href: `/clinic/students/${patient.id}`, label: fullName(patient) }}>
      {status === 'draft' && (
        <div className="space-y-3">
          <p>The referral is saved here, but the hospital could not be reached.</p>
          <ActionButton action={sendAgain.bind(null, id)} label="Send again" />
        </div>
      )}
      {status === 'completed' && <Section title="Hospital feedback"><FeedbackFacts task={task} /></Section>}
      <RequestFacts request={request} task={task} />
      {isOpen(task) && status !== 'draft' && <ActionButton action={checkOne.bind(null, id)} label="Check for hospital updates" auto quiet />}
    </Shell>
  );
}
