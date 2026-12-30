import Link from 'next/link';
import { ActionButton } from '@/components/referral/forms';
import { buttonLink, ReferralList, Section, Shell } from '@/components/referral/ui';
import { referrals, requireRole } from '@/lib/referral/server';
import { feedbackRate, isOpen } from '@/lib/referral/workflow';
import { checkAll } from '../actions';

export default async function Clinic() {
  const actor = await requireRole('clinic');
  const all = await referrals().clinic.referrals();
  const open = all.filter(({ task }) => isOpen(task));
  const closed = all.filter(({ task }) => !isOpen(task));
  const rate = feedbackRate(all.map(({ task }) => task));
  return (
    <Shell actor={actor} title="Referrals">
      <div className="flex flex-wrap items-start gap-4">
        <Link href="/clinic/students" className={buttonLink}>Find a student to refer</Link>
        <ActionButton action={checkAll} label="Check for hospital updates" auto quiet />
      </div>
      {rate.accepted > 0 && <p>The hospital has returned feedback for {rate.withFeedback} of the {rate.accepted} referrals it accepted.</p>}
      <Section title="Open"><ReferralList items={open} base="/clinic/referrals" empty="No open referrals." /></Section>
      <Section title="Closed"><ReferralList items={closed} base="/clinic/referrals" empty="No closed referrals yet." /></Section>
    </Shell>
  );
}
