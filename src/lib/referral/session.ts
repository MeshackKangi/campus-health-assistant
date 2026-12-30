import { createHmac, timingSafeEqual } from 'node:crypto';

export type Actor =
  | { role: 'clinic'; name: string }
  | { role: 'hospital'; name: string }
  | { role: 'student'; name: string; patientId: string };

export const SESSION_HOURS = 8;

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function sealActor(actor: Actor, secret: string, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ actor, until: now + SESSION_HOURS * 3_600_000 })).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function openActor(token: string | undefined, secret: string, now = Date.now()): Actor | null {
  const [body, signature] = token?.split('.') ?? [];
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const { actor, until } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { actor: Actor; until: number };
  return until > now ? actor : null;
}
