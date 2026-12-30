import Link from 'next/link';
import { inputStyle } from '@/components/referral/forms';
import { buttonLink, Shell } from '@/components/referral/ui';
import { fullName, studentNumber } from '@/lib/referral/records';
import { referrals, requireRole } from '@/lib/referral/server';

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const actor = await requireRole('clinic');
  const { q } = await searchParams;
  const query = (typeof q === 'string' ? q : '').slice(0, 80);
  const students = await referrals().clinic.findStudents(query);
  return (
    <Shell actor={actor} title="Students" back={{ href: '/clinic', label: 'Referrals' }}>
      <form className="flex flex-wrap items-end gap-3">
        <label className="min-w-60 grow font-medium">Name or student number<input type="search" name="q" defaultValue={query} className={inputStyle} /></label>
        <button className={buttonLink}>Search</button>
      </form>
      {students.length ? (
        <ul className="divide-y divide-slate-300 border-y border-slate-300 bg-white">
          {students.map((student) => (
            <li key={student.id}>
              <Link href={`/clinic/students/${student.id}`} className="flex flex-wrap justify-between gap-x-6 px-4 py-3 hover:bg-teal-50">
                <span className="font-semibold">{fullName(student)}</span><span className="text-slate-700">{studentNumber(student)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p>{query ? `No student matches “${query}”.` : 'No students are registered yet.'}</p>}
      <Link href="/clinic/students/new" className="font-semibold text-teal-800 underline underline-offset-4">Register a new student</Link>
    </Shell>
  );
}
