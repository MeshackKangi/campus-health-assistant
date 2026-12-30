import 'server-only';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { createFhirClient, FhirError } from '../fhir/client';
import { createReferralService, type ReferralService } from './service';
import { openActor, SESSION_HOURS, sealActor, type Actor } from './session';

const COOKIE = 'referral_demo';

/**
 * Demo sign-in: whoever opens the page picks a role. It exists for development and the
 * usability test, with simulated data only, and stays off unless both settings are present.
 */
function demoSecret() {
  const secret = process.env.REFERRAL_DEMO_SECRET;
  return process.env.REFERRAL_DEMO === 'true' && secret && secret.length >= 32 ? secret : null;
}

export const demoEnabled = () => demoSecret() !== null;

export async function getActor(): Promise<Actor | null> {
  const secret = demoSecret();
  return secret ? openActor((await cookies()).get(COOKIE)?.value, secret) : null;
}

export async function signIn(actor: Actor) {
  const secret = demoSecret();
  if (!secret) throw new Error('Demo sign-in is off.');
  (await cookies()).set(COOKIE, sealActor(actor, secret), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: SESSION_HOURS * 3600, path: '/',
  });
}

export const signOut = async () => void (await cookies()).delete(COOKIE);

/** Every page and every action calls this first. */
export async function requireRole<R extends Actor['role']>(role: R) {
  const actor = await getActor();
  if (actor?.role !== role) redirect('/referrals');
  return actor as Extract<Actor, { role: R }>;
}

let service: ReferralService | undefined;
export function referrals() {
  const { CLINIC_FHIR_URL, HOSPITAL_FHIR_URL } = process.env;
  if (!CLINIC_FHIR_URL || !HOSPITAL_FHIR_URL) throw new Error('Set CLINIC_FHIR_URL and HOSPITAL_FHIR_URL.');
  return (service ??= createReferralService(createFhirClient(CLINIC_FHIR_URL), createFhirClient(HOSPITAL_FHIR_URL)));
}

/** For pages: a record that does not exist becomes the "not found" page. */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof FhirError && (error.status === 404 || error.status === 410)) notFound();
    throw error;
  }
}
