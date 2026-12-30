export default function EmergencyNotice() {
  return (
    <div
      role="alert"
      className="mt-5 rounded-2xl border border-red-300 bg-red-50 p-5 text-sm leading-7 text-red-900"
    >
      <p className="text-base font-semibold">This may be an emergency. Do not wait for the assistant.</p>
      <p className="mt-1">
        Call{' '}
        <a href="tel:999" className="font-semibold underline">
          999
        </a>{' '}
        or{' '}
        <a href="tel:112" className="font-semibold underline">
          112
        </a>
        , or go to the nearest hospital now. Ask someone to stay with you.
      </p>
    </div>
  );
}
