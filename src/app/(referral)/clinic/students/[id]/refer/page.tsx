import { ActionForm } from '@/components/referral/forms';
import { day, Field, shareable, Shell } from '@/components/referral/ui';
import { HOSPITAL, PRIORITIES } from '@/lib/referral/codes';
import { fullName } from '@/lib/referral/records';
import { orNotFound, referrals, requireRole } from '@/lib/referral/server';
import { referStudent } from '../../../../actions';

export default async function Refer({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole('clinic');
  const { id } = await params;
  const { clinic } = referrals();
  const name = fullName(await orNotFound(clinic.student(id)));
  const records = shareable(await clinic.history(id));
  return (
    <Shell actor={actor} title={`Refer ${name}`} back={{ href: `/clinic/students/${id}`, label: name }}>
      <p>To {HOSPITAL.display}</p>
      <ActionForm action={referStudent.bind(null, id)} submit="Send referral">
        <Field label="Service needed" hint="For example laboratory tests, X-ray or admission" name="service" required />
        <Field label="Reason for referral" name="reason" area required />
        <fieldset>
          <legend className="font-medium">How urgent is it?</legend>
          {Object.entries(PRIORITIES).map(([value, label]) => (
            <label key={value} className="mr-6 inline-flex min-h-11 items-center gap-2"><input type="radio" name="priority" value={value} required className="size-5 accent-teal-800" />{label}</label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="font-medium">Records to share</legend>
          <p className="text-sm text-slate-700">Tick only what the hospital needs. Name, student number, date of birth, gender and phone are always sent.</p>
          {records.length ? records.map((record) => (
            <label key={record.ref} className="flex min-h-11 items-center gap-3 border-b border-slate-200 py-1">
              <input type="checkbox" name="shared" value={record.ref} className="size-5 shrink-0 accent-teal-800" /><span className="grow">{record.text}</span><span className="shrink-0 text-sm text-slate-700">{day(record.date)}</span>
            </label>
          )) : <p>This student has no clinic records to share.</p>}
        </fieldset>
        <Field label="Note to the hospital (optional)" hint="Allergies, current medicine or anything they should know" name="note" area />
        <label className="flex items-start gap-3"><input type="checkbox" name="agreed" className="mt-1 size-5 shrink-0 accent-teal-800" /><span>The student agrees to these details being sent to the hospital.</span></label>
      </ActionForm>
    </Shell>
  );
}
