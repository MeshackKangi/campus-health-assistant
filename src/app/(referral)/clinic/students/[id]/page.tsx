import Link from 'next/link';
import { buttonLink, linkStyle, PatientFacts, RecordList, ReferralList, Section, shareable, Shell } from '@/components/referral/ui';
import { fullName } from '@/lib/referral/records';
import { orNotFound, referrals, requireRole } from '@/lib/referral/server';

export default async function Student({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole('clinic');
  const { id } = await params;
  const { clinic } = referrals();
  const patient = await orNotFound(clinic.student(id));
  const [history, sent] = await Promise.all([clinic.history(id), clinic.referralsOf(id)]);
  return (
    <Shell actor={actor} title={fullName(patient)} back={{ href: '/clinic/students', label: 'Students' }}>
      <PatientFacts patient={patient} />
      <div className="flex flex-wrap items-center gap-6">
        <Link href={`/clinic/students/${id}/refer`} className={buttonLink}>Refer to hospital</Link>
        <Link href={`/clinic/students/${id}/visit`} className={linkStyle}>Record a visit</Link>
      </div>
      <Section title="Referrals"><ReferralList items={sent} base="/clinic/referrals" hideName empty="Not referred before." /></Section>
      <Section title="Clinic record"><RecordList items={shareable(history)} empty="No visits recorded." /></Section>
    </Shell>
  );
}
