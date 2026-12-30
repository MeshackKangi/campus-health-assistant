import { ActionForm } from '@/components/referral/forms';
import { Field, Shell } from '@/components/referral/ui';
import { fullName } from '@/lib/referral/records';
import { orNotFound, referrals, requireRole } from '@/lib/referral/server';
import { recordVisit } from '../../../../actions';

export default async function Visit({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole('clinic');
  const { id } = await params;
  const name = fullName(await orNotFound(referrals().clinic.student(id)));
  return (
    <Shell actor={actor} title="Record a visit" back={{ href: `/clinic/students/${id}`, label: name }}>
      <ActionForm action={recordVisit.bind(null, id)} submit="Save visit">
        <Field label="Reason for the visit" name="reason" area required />
        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">Measurements (leave empty if not taken)</legend>
          <Field label="Temperature, °C" name="temperature" inputMode="decimal" />
          <Field label="Heart rate, beats per minute" name="pulse" inputMode="numeric" />
          <Field label="Blood pressure, upper number" name="systolic" inputMode="numeric" />
          <Field label="Blood pressure, lower number" name="diastolic" inputMode="numeric" />
        </fieldset>
        <Field label="Condition found or suspected (optional)" name="condition" />
        <Field label="Notes on the condition (optional)" name="notes" area />
      </ActionForm>
    </Shell>
  );
}
