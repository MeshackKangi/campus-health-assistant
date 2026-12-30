import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Student Referrals, Maseno University', robots: { index: false } };
export const dynamic = 'force-dynamic';

/*
 * Do not add a loading.tsx here. With one, about a third of "Accept referral" clicks were saved
 * but left the page on "Working…" (Next 16.1.7, measured 4 of 14 with it and 0 of 20 without).
 */
export default function ReferralLayout({ children }: { children: React.ReactNode }) {
  return children;
}
