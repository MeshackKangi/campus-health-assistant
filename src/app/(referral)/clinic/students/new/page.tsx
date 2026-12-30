import { ActionForm, inputStyle } from '@/components/referral/forms';
import { Field, Shell, today } from '@/components/referral/ui';
import { requireRole } from '@/lib/referral/server';
import { registerStudent } from '../../../actions';

export default async function NewStudent() {
  const actor = await requireRole('clinic');
  return (
    <Shell actor={actor} title="Register a student" back={{ href: '/clinic/students', label: 'Students' }}>
      <p>Use made-up details only.</p>
      <ActionForm action={registerStudent} submit="Register student">
        <Field label="Student number" hint="For example SIM/00050/026" name="studentNumber" required autoComplete="off" />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="First name" name="given" required autoComplete="off" />
          <Field label="Family name" name="family" required autoComplete="off" />
          <Field label="Date of birth" name="birthDate" type="date" max={today()} required />
          <label className="block font-medium">Gender
            <select name="gender" required defaultValue="" className={inputStyle}>
              <option value="" disabled>Choose</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="unknown">Not stated</option>
            </select>
          </label>
        </div>
        <Field label="Phone (optional)" name="phone" type="tel" autoComplete="off" />
      </ActionForm>
    </Shell>
  );
}
