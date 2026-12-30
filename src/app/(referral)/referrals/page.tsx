import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/referral/forms';
import { Field, Section, Shell } from '@/components/referral/ui';
import { demoEnabled, getActor } from '@/lib/referral/server';
import { enterAs } from '../actions';

export default async function Start() {
  const actor = await getActor();
  if (actor) redirect(actor.role === 'student' ? '/my-referrals' : `/${actor.role}`);
  if (!demoEnabled()) {
    return <Shell title="Student referrals"><p>The referral system is not switched on here. The setup steps are in docs/REFERRAL_SYSTEM.md.</p></Shell>;
  }
  return (
    <Shell title="Student referrals">
      <p className="max-w-prose">The campus clinic refers a student to a partner hospital, and the hospital returns the outcome. Choose who you are for this test.</p>
      <div className="grid gap-8 sm:grid-cols-2">
        <Section title="Clinic staff">
          <p>Register students, record visits and send referrals.</p>
          <ActionForm action={enterAs} submit="Enter as clinic staff"><input type="hidden" name="role" value="clinic" /></ActionForm>
        </Section>
        <Section title="Hospital staff">
          <p>Answer referrals and return feedback.</p>
          <ActionForm action={enterAs} submit="Enter as hospital staff"><input type="hidden" name="role" value="hospital" /></ActionForm>
        </Section>
      </div>
      <Section title="Student">
        <ActionForm action={enterAs} submit="See my referrals">
          <input type="hidden" name="role" value="student" />
          <Field label="Student number" hint="Use one of the simulated students, for example SIM/00001/026" name="studentNumber" required autoComplete="off" />
        </ActionForm>
      </Section>
    </Shell>
  );
}
