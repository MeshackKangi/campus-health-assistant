// Walks one referral through all three views in a real browser.
// Needs: both FHIR servers, `npm run seed`, `npm start`, PLAYWRIGHT_CORE (path to playwright-core).
// BROWSER_CHANNEL=chrome uses the Chrome already installed.
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = process.env.BASE_URL ?? 'http://localhost:3100';
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const problems = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
page.setDefaultTimeout(15_000);
page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`));

const step = async (name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${name}: page is ${wide}px too wide for a phone`);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  console.log('ok', name);
};
const click = (name) => page.getByRole('button', { name, exact: true }).click();
const refused = async (url) => {
  await page.goto(url);
  await page.waitForURL((now) => ['/referrals', '/hospital'].includes(now.pathname));
};
const enter = async (role) => {
  await page.goto(`${base}/referrals`);
  await click(`Enter as ${role} staff`);
  await page.waitForURL(`**/${role}`);
};
const leave = async () => {
  await click('Leave');
  await page.waitForURL('**/referrals');
};

try {
  await refused(`${base}/clinic`);
  await step('1-start');

  await enter('clinic');
  await page.getByRole('link', { name: 'Find a student to refer' }).click();
  await page.getByLabel('Name or student number').fill('sim/00002/026');
  await click('Search');
  await page.getByRole('link', { name: /Baraka Example/ }).click();
  await page.waitForURL(/students\/[^/?]+$/);
  await step('2-student');

  await page.getByRole('link', { name: 'Refer to hospital' }).click();
  const service = `X-ray ${Date.now()}`;
  await page.getByLabel('Service needed').fill(service);
  await page.getByLabel('Reason for referral').fill('Cannot bear weight on the left ankle');
  await page.getByLabel('Urgent').check();
  await page.getByLabel(/Condition: Suspected ankle fracture/).check();
  await click('Send referral');
  await page.getByText('The student has to agree').waitFor();
  assert.equal(await page.getByLabel('Service needed').inputValue(), service, 'an error must not clear the form');
  await page.getByLabel(/student agrees/).check();
  await step('3-refer');
  await click('Send referral');
  await page.waitForURL('**/clinic/referrals/*');
  const clinicUrl = page.url();
  await page.getByText('Sent, waiting for the hospital').waitFor();
  await step('4-sent');
  await leave();

  await enter('hospital');
  await page.getByRole('link', { name: new RegExp(service) }).click();
  await page.getByText('Condition: Suspected ankle fracture', { exact: false }).waitFor();
  assert.equal(await page.getByText('Visit: Ankle pain').count(), 0, 'a record that was not ticked must not be shared');
  await step('5-hospital');
  await click('Accept referral');
  await page.getByRole('button', { name: 'Send feedback and complete' }).waitFor();
  await page.getByLabel('Date seen').fill('2026-12-29');
  await page.getByLabel('Findings').fill('Simple fracture of the fibula');
  await page.getByLabel('Treatment given').fill('   ');
  await click('Send feedback and complete');
  await page.getByText('are needed before a referral can be completed').waitFor();
  await page.getByLabel('Treatment given').fill('Below-knee cast');
  await page.getByLabel(/Follow-up/).fill('Review in two weeks');
  await step('6-feedback');
  await click('Send feedback and complete');
  await page.getByText('Feedback sent').waitFor();
  await refused(clinicUrl); // hospital staff must not open clinic pages
  await page.goto(`${base}/hospital`);
  await leave();

  await enter('clinic');
  await page.goto(clinicUrl);
  await page.getByText('Simple fracture of the fibula').waitFor();
  await step('7-returned');
  await page.goto(`${base}/clinic/referrals/does-not-exist`);
  await page.getByText('could not be found').waitFor();
  await page.goto(`${base}/clinic`);
  await page.getByText('Up to date with the hospital.').waitFor();
  await step('8-clinic');
  await leave();

  await page.getByLabel('Student number').fill('SIM/00002/026');
  await click('See my referrals');
  await page.waitForURL('**/my-referrals');
  await page.getByRole('heading', { name: service }).waitFor();
  await step('9-mine');
  await leave();
  await page.getByLabel('Student number').fill('SIM/00003/026');
  await click('See my referrals');
  await page.waitForURL('**/my-referrals');
  assert.equal(await page.getByText(service).count(), 0, 'one student must not see another student’s referral');

  const [name, value] = ['referral_demo', `${Buffer.from(JSON.stringify({ actor: { role: 'clinic', name: 'x' }, until: Date.now() + 1e9 })).toString('base64url')}.forged`];
  await context.addCookies([{ name, value, url: base }]);
  await refused(`${base}/clinic`); // a forged session
  // The missing-record check above logs one expected 404
  assert.deepEqual(problems.filter((text) => !text.includes('404')), []);
  console.log('all steps passed');
} catch (error) {
  if (shots) await page.screenshot({ path: `${shots}/failed.png`, fullPage: true });
  console.error(problems);
  throw error;
} finally {
  await browser.close();
}
