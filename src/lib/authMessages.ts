export const LOGIN_SERVICE_DOWN =
  'The login service cannot be reached right now. Check your connection and try again in a few minutes.';
export const GOOGLE_LOGIN_FAILED =
  'Google sign-in did not finish. Try again, or use your email and password.';

type AuthProblem = { name?: string; message: string };

/** Supabase reports a server it cannot reach as "Failed to fetch". */
export function authMessage(error: AuthProblem): string {
  return error.name === 'AuthRetryableFetchError' ? LOGIN_SERVICE_DOWN : error.message;
}

/** Google login leaves this site, so check first or the student lands on a browser error page. */
export async function loginServiceAnswers(): Promise<boolean> {
  try {
    // Any answer will do, so the reply does not need to be readable.
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    return true;
  } catch {
    return false;
  }
}
