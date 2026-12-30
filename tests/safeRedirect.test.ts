import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSafeRedirectPath } from '../src/lib/safeRedirect.ts';

test('keeps local paths, including query strings', () => {
  assert.equal(getSafeRedirectPath('/appointments?tab=past'), '/appointments?tab=past');
});

test('falls back to the dashboard for missing or off-site targets', () => {
  for (const next of [null, '', 'dashboard', 'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example']) {
    assert.equal(getSafeRedirectPath(next), '/dashboard', String(next));
  }
});
