'use client';

import { useEffect, useRef } from 'react';

const EMERGENCY_NUMBERS = ['999', '112'];

export default function EmergencyNotice() {
  const ref = useRef<HTMLDivElement>(null);

  // On a phone the notice can open below the visible area, so bring it into view.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center' });
  }, []);

  return (
    <div
      ref={ref}
      role="alert"
      className="rounded-2xl border border-red-300 bg-red-50 p-5 text-sm leading-7 text-red-900"
    >
      <p className="text-base font-semibold">This may be an emergency. Do not wait for the assistant.</p>
      <p className="mt-1">
        Call now, or go to the nearest hospital. Ask someone to stay with you.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {EMERGENCY_NUMBERS.map((number) => (
          <a
            key={number}
            href={`tel:${number}`}
            className="rounded-full bg-red-700 px-6 py-3 text-base font-semibold text-white hover:bg-red-800"
          >
            Call {number}
          </a>
        ))}
      </div>
    </div>
  );
}
