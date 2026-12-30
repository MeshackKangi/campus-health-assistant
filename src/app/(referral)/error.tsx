'use client';

export default function ReferralError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto min-h-screen max-w-2xl space-y-4 bg-slate-50 px-4 py-16 text-slate-900">
      <h1 className="text-2xl font-semibold">This page could not be loaded</h1>
      <p>The records server may be starting or switched off. Records already saved are not affected.</p>
      <button onClick={reset} className="min-h-11 rounded-lg bg-teal-800 px-5 py-2 font-semibold text-white">Try again</button>
    </main>
  );
}
