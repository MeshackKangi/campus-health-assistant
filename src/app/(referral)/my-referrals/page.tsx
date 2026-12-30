import { FeedbackFacts, RequestFacts, Section, Shell } from '@/components/referral/ui';
import { referrals, requireRole } from '@/lib/referral/server';

export default async function MyReferrals() {
  // The student comes from the signed session, never from the page address
  const actor = await requireRole('student');
  const mine = await referrals().clinic.referralsOf(actor.patientId);
  return (
    <Shell actor={actor} title="My referrals">
      {!mine.length && <p>The clinic has not referred you to a hospital.</p>}
      {mine.map(({ task, request }) => (
        <Section key={task.id} title={request.code?.text ?? 'Referral'}>
          <RequestFacts request={request} task={task} />
          {task.status === 'completed' && <h3 className="pt-2 font-semibold">What the hospital reported</h3>}
          <FeedbackFacts task={task} />
        </Section>
      ))}
    </Shell>
  );
}
