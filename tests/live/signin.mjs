/**
 * Checks sign-up, password login and Google login in Chrome against a small
 * fake Supabase Auth server, so no Supabase project or real account is needed.
 *
 * Start the app pointing at the fake server, then run this file:
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54999 npm run dev
 *   BROWSER_CHANNEL=chrome node tests/live/signin.mjs
 */
import http from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const APP = process.env.BASE_URL ?? 'http://localhost:3000';
const PORT = 54999;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const user = {
  id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
  email: 'test.student@example.com', app_metadata: {}, identities: [],
  user_metadata: { username: 'test_student', display_name: 'test_student' },
  created_at: '2026-01-01T00:00:00Z',
};
const session = () => {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp: expires_at })}.fake`,
    refresh_token: 'fake', token_type: 'bearer', expires_in: 3600, expires_at, user,
  };
};

const fake = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  let body = '';
  for await (const chunk of req) body += chunk;
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
    'access-control-allow-methods': '*', 'content-type': 'application/json',
  };
  const send = (status, data) => res.writeHead(status, headers).end(JSON.stringify(data));
  if (req.method === 'OPTIONS') return res.writeHead(204, headers).end();
  if (url.pathname === '/auth/v1/authorize') {
    // Same as Supabase: a code for the PKCE flow, tokens in the fragment otherwise.
    const back = new URL(url.searchParams.get('redirect_to'));
    if (url.searchParams.get('code_challenge')) back.searchParams.set('code', 'good-code');
    else back.hash = new URLSearchParams({ ...session(), user: '' }).toString();
    return res.writeHead(302, { location: back.toString() }).end();
  }
  if (url.pathname === '/auth/v1/token') {
    const sent = JSON.parse(body || '{}');
    const ok = url.searchParams.get('grant_type') === 'pkce'
      ? sent.auth_code === 'good-code' && Boolean(sent.code_verifier)
      : sent.password !== 'wrong-password';
    return ok ? send(200, session()) : send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
  }
  if (url.pathname === '/auth/v1/signup') return send(200, session());
  if (url.pathname === '/auth/v1/user') return send(200, user);
  return send(200, url.pathname.startsWith('/rest/') ? [] : {});
});
await new Promise((resolve) => fake.listen(PORT, '127.0.0.1', resolve));

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
let failed = 0;
async function check(name, run) {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await run(page);
    console.log(`ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      at ${page.url()}\n      ${String(error.message).split('\n')[0]}`);
  } finally {
    await context.close();
  }
}
const login = async (page, password) => {
  await page.goto(`${APP}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[type=email]', user.email);
  await page.fill('input[type=password]', password);
  await page.click('button[type=submit]');
};
const onDashboard = async (page) => {
  await page.waitForURL(`${APP}/dashboard**`, { timeout: 15000 });
  await page.getByRole('button', { name: 'Log out' }).first().waitFor({ timeout: 15000 });
};

await check('password login opens the dashboard', async (page) => {
  await login(page, 'local-test-only-1');
  await onDashboard(page);
});
await check('home page knows the student is logged in', async (page) => {
  await login(page, 'local-test-only-1');
  await onDashboard(page);
  await page.goto(`${APP}/`);
  await onDashboard(page);
});
await check('wrong password shows the reason', async (page) => {
  await login(page, 'wrong-password');
  await page.getByText('Invalid login credentials').waitFor({ timeout: 10000 });
});
await check('sign-up opens the dashboard', async (page) => {
  await page.goto(`${APP}/signup`, { waitUntil: 'networkidle' });
  await page.locator('input:not([type=email]):not([type=password])').first().fill('test_student');
  await page.fill('input[type=email]', user.email);
  await page.fill('input[type=password]', 'local-test-only-1');
  await page.click('button[type=submit]');
  await onDashboard(page);
});
await check('Google login opens the dashboard and is seen by the server', async (page) => {
  await page.goto(`${APP}/login`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await onDashboard(page);
  await page.goto(`${APP}/`);
  await onDashboard(page);
});
await check('failed Google login returns to login with a message', async (page) => {
  await page.goto(`${APP}/auth/callback?error=access_denied&error_description=Denied`);
  await page.waitForURL(`${APP}/login**`, { timeout: 10000 });
  await page.getByText('Google sign-in did not finish').waitFor({ timeout: 10000 });
});
await check('log out returns to login', async (page) => {
  await login(page, 'local-test-only-1');
  await onDashboard(page);
  await page.getByRole('button', { name: 'Log out' }).first().click();
  await page.waitForURL(`${APP}/login**`, { timeout: 10000 });
});

await browser.close();

// With the fake server gone, both forms must say so in plain words.
fake.closeAllConnections();
await new Promise((resolve) => fake.close(resolve));
const offline = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
for (const [name, act] of [
  ['password', (page) => login(page, 'local-test-only-1')],
  ['Google', async (page) => {
    await page.goto(`${APP}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
  }],
]) {
  const page = await offline.newPage();
  try {
    await act(page);
    await page.getByText('login service cannot be reached').waitFor({ timeout: 15000 });
    console.log(`ok    ${name} login explains an unreachable login service`);
  } catch {
    failed += 1;
    console.log(`FAIL  ${name} login explains an unreachable login service\n      at ${page.url()}`);
  }
}
await offline.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
