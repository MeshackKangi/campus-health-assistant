import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import { authMessage, LOGIN_SERVICE_DOWN } from '@/lib/authMessages';

it('explains an unreachable login service in plain words', () => {
  expect(authMessage(new AuthRetryableFetchError('Failed to fetch', 0))).toBe(LOGIN_SERVICE_DOWN);
});

it('keeps the reason Supabase gives', () => {
  const error = new AuthApiError('Invalid login credentials', 400, 'invalid_credentials');
  expect(authMessage(error)).toBe('Invalid login credentials');
});
