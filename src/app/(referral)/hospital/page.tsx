import { ReferralList, Section, Shell } from '@/components/referral/ui';
import { referrals, requireRole } from '@/lib/referral/server';

export default async function Hospital() {
  const actor = await requireRole('hospital');
  const all = await referrals().hospital.referrals();
  const urgency = { stat: 0, asap: 1, urgent: 1, routine: 2 } as const;
  const by = (...statuses: string[]) => all.filter(({ task }) => statuses.includes(task.status));
  const waiting = by('requested').sort((a, b) => urgency[a.request.priority ?? 'routine'] - urgency[b.request.priority ?? 'routine']);
  return (
    <Shell actor={actor} title="Referrals received">
      <Section title="New"><ReferralList side="hospital" items={waiting} base="/hospital" empty="No new referrals." /></Section>
      <Section title="Feedback due"><ReferralList side="hospital" items={by('accepted')} base="/hospital" empty="No feedback is due." /></Section>
      <Section title="Closed"><ReferralList side="hospital" items={by('completed', 'rejected')} base="/hospital" empty="No closed referrals yet." /></Section>
    </Shell>
  );
}
