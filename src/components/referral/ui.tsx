import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Condition, Encounter, Observation, Patient, ServiceRequest, Task } from 'fhir/r4';
import { leave } from '@/app/(referral)/actions';
import { PRIORITIES, type Priority } from '@/lib/referral/codes';
import { describeObservation, fullName, studentNumber } from '@/lib/referral/records';
import type { Referral } from '@/lib/referral/service';
import type { Actor } from '@/lib/referral/session';
import { readFeedback, STATUS_LABEL, statusOf, type ReferralStatus } from '@/lib/referral/workflow';
import { inputStyle } from './forms';

export const linkStyle = 'font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950';
export const buttonLink = 'inline-flex min-h-11 items-center rounded-lg bg-teal-800 px-5 py-2 font-semibold text-white hover:bg-teal-900';

const PLACE = { clinic: 'Maseno University Clinic', hospital: 'Partner Hospital', student: 'My referrals' } as const;
const HOME = { clinic: '/clinic', hospital: '/hospital', student: '/my-referrals' } as const;

export function Shell({ actor, title, back, children }: { actor?: Actor; title: string; back?: { href: string; label: string }; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">Test system. Every student and record here is simulated.</p>
      {actor && (
        <header className="border-b border-slate-300 bg-white">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
            <Link href={HOME[actor.role]} className="font-semibold text-teal-900">{PLACE[actor.role]}</Link>
            <div className="flex items-center gap-4 text-sm">
              {actor.role === 'clinic' && <Link href="/clinic/students" className={linkStyle}>Students</Link>}
              <span>{actor.name}</span>
              <form action={leave}><button className={`${linkStyle} min-h-11`}>Leave</button></form>
            </div>
          </div>
        </header>
      )}
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-8">
        <div>
          {back && <Link href={back.href} className={`${linkStyle} text-sm`}>{back.label}</Link>}
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{title}</h1>
        </div>
        {children}
      </main>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Field({ label, hint, name, area, ...rest }: { label: string; hint?: string; name: string; area?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name'>) {
  return (
    <label className="block font-medium">
      {label}
      {hint && <span className="block text-sm font-normal text-slate-700">{hint}</span>}
      {area
        ? <textarea name={name} rows={3} required={rest.required} maxLength={2000} className={inputStyle} />
        : <input name={name} {...rest} className={inputStyle} />}
    </label>
  );
}

const zone = { timeZone: 'Africa/Nairobi' } as const;
export const day = (value?: string) => (value ? new Date(value).toLocaleDateString('en-GB', { ...zone, day: 'numeric', month: 'short', year: 'numeric' }) : 'No date');
export const moment = (value?: string) => (value ? new Date(value).toLocaleString('en-GB', { ...zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export const today = () => new Date().toLocaleDateString('en-CA', zone);

const TONE: Record<ReferralStatus, string> = {
  draft: 'text-red-800', requested: 'text-amber-900', accepted: 'text-sky-900', rejected: 'text-red-800', completed: 'text-emerald-900',
};

/** Each side reads the same status in its own words. */
const FOR_HOSPITAL: Partial<Record<ReferralStatus, string>> = {
  requested: 'New, needs an answer', accepted: 'Accepted, feedback due', rejected: 'Declined', completed: 'Completed',
};

export function Status({ task, side = 'clinic' }: { task: Task; side?: 'clinic' | 'hospital' }) {
  const status = statusOf(task);
  return <span className={`font-semibold ${TONE[status]}`}>{(side === 'hospital' && FOR_HOSPITAL[status]) || STATUS_LABEL[status]}</span>;
}

export const priorityOf = (request: ServiceRequest) => PRIORITIES[(request.priority ?? 'routine') as Priority] ?? 'Routine';

export function ReferralList({ items, base, side, empty, hideName }: { items: Referral[]; base?: string; side?: 'clinic' | 'hospital'; empty: string; hideName?: boolean }) {
  if (!items.length) return <p className="text-slate-700">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-300 border-y border-slate-300 bg-white">
      {items.map(({ task, request, patient }) => {
        const content = (
          <>
            <span className="min-w-0">
              <span className="block font-semibold">{hideName ? request.code?.text : fullName(patient)}</span>
              <span className="block text-sm text-slate-700">
                {hideName ? '' : `${request.code?.text}. `}{priorityOf(request)}, {day(task.authoredOn)}
              </span>
            </span>
            <span className="text-sm"><Status task={task} side={side} /></span>
          </>
        );
        const row = 'flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3';
        return <li key={task.id}>{base ? <Link href={`${base}/${task.id}`} className={`${row} hover:bg-teal-50`}>{content}</Link> : <div className={row}>{content}</div>}</li>;
      })}
    </ul>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-200 border-y border-slate-300 bg-white">
      {items.filter(([, value]) => value).map(([name, value]) => (
        <div key={name} className="grid gap-x-6 px-4 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-sm text-slate-700">{name}</dt>
          <dd className="whitespace-pre-wrap break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PatientFacts({ patient }: { patient: Patient }) {
  return <Facts items={[
    ['Student number', studentNumber(patient)], ['Date of birth', day(patient.birthDate)],
    ['Gender', patient.gender], ['Phone', patient.telecom?.[0]?.value],
  ]} />;
}

export function RequestFacts({ request, task, side }: { request: ServiceRequest; task: Task; side?: 'clinic' | 'hospital' }) {
  return <Facts items={[
    ['Status', <Status key="s" task={task} side={side} />], ['Reason declined', task.statusReason?.text],
    ['Service needed', request.code?.text], ['Urgency', priorityOf(request)],
    ['Reason for referral', request.reasonCode?.[0]?.text], ['Note', request.note?.[0]?.text],
    ['From', request.requester?.display], ['To', request.performer?.[0]?.display], ['Written', moment(request.authoredOn)],
  ]} />;
}

export function FeedbackFacts({ task }: { task: Task }) {
  const feedback = readFeedback(task);
  return feedback && <Facts items={[
    ['Date seen', day(feedback.seenOn)], ['Findings', feedback.findings], ['Treatment given', feedback.treatment], ['Follow-up at the clinic', feedback.followUp],
  ]} />;
}

export type Shareable = { ref: string; text: string; date?: string };
export function shareable(history: { encounters: Encounter[]; conditions: Condition[]; observations: Observation[] }): Shareable[] {
  return [
    ...history.encounters.map((e) => ({ ref: `Encounter/${e.id}`, text: `Visit: ${e.reasonCode?.[0]?.text ?? 'no reason recorded'}`, date: e.period?.start })),
    ...history.conditions.map((c) => ({ ref: `Condition/${c.id}`, text: `Condition: ${c.code?.text ?? 'not named'}${c.note?.[0]?.text ? ` (${c.note[0].text})` : ''}`, date: c.recordedDate })),
    ...history.observations.map((o) => ({ ref: `Observation/${o.id}`, text: describeObservation(o), date: o.effectiveDateTime })),
  ].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

export function RecordList({ items, empty }: { items: Shareable[]; empty: string }) {
  if (!items.length) return <p className="text-slate-700">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-200 border-y border-slate-300 bg-white">
      {items.map((item) => (
        <li key={item.ref} className="flex flex-wrap justify-between gap-x-6 px-4 py-3"><span>{item.text}</span><span className="text-sm text-slate-700">{day(item.date)}</span></li>
      ))}
    </ul>
  );
}
