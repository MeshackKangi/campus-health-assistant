import { supabase } from '@/lib/supabaseClient';
import type { HealthRequest } from '@/lib/healthRequest';

export async function requestGuidance<T>({ type, input }: HealthRequest): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const res = await fetch('/api/health-ai', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.access_token ?? ''}`,
    },
    body: JSON.stringify({ type, ...input }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
  return data;
}
