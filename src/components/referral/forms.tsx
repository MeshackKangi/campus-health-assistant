'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { FormState } from '@/app/(referral)/actions';

export const inputStyle =
  'mt-1 block min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-offset-1 focus:outline-teal-700';
const primary =
  'min-h-11 rounded-lg bg-teal-800 px-5 py-2 font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:opacity-60';
const secondary =
  'min-h-11 rounded-lg border border-teal-800 bg-white px-5 py-2 font-semibold text-teal-900 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:opacity-60';

function Message({ state }: { state: FormState }) {
  return (
    <div aria-live="polite">
      {state.error && <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-900">{state.error}</p>}
      {state.done && <p className="text-sm text-slate-700">{state.done}</p>}
    </div>
  );
}

/** Runs an action and keeps its message and whether it is still working. */
function useAction() {
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  const run = (work: () => Promise<FormState>) =>
    start(async () => {
      const result = await work();
      // Undefined when the action moved to another page
      setState(result ?? {});
    });
  return { state, pending, run };
}

/** Submits without clearing the fields, so a mistake never costs the person what they typed. */
export function ActionForm({ action, submit, quiet, children }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  quiet?: boolean;
  children?: ReactNode;
}) {
  const { state, pending, run } = useAction();
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => action(state, form));
      }}
    >
      {children}
      <Message state={state} />
      <button type="submit" disabled={pending} className={quiet ? secondary : primary}>
        {pending ? 'Working…' : submit}
      </button>
    </form>
  );
}

/** One button, one action. With `auto` it also runs once when the page opens. */
export function ActionButton({ action, label, auto, quiet }: {
  action: () => Promise<FormState>;
  label: string;
  auto?: boolean;
  quiet?: boolean;
}) {
  const { state, pending, run } = useAction();
  const started = useRef(false);
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    run(action);
  });
  return (
    <div className="space-y-2">
      <button type="button" disabled={pending} onClick={() => run(action)} className={quiet ? secondary : primary}>
        {pending ? 'Working…' : label}
      </button>
      <Message state={state} />
    </div>
  );
}
