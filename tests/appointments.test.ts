import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitAppointments } from '../src/lib/appointments.ts';

const now = new Date('2026-01-10T12:00:00Z').getTime();
const make = (id: string, appointment_at: string, status = 'scheduled') => ({
  id,
  appointment_at,
  status,
});

test('past, cancelled and completed visits are never upcoming', () => {
  const { upcoming, history } = splitAppointments(
    [
      make('past', '2026-01-09T12:00:00Z'),
      make('later', '2026-01-12T12:00:00Z'),
      make('cancelled', '2026-01-11T09:00:00Z', 'cancelled'),
      make('completed', '2026-01-08T12:00:00Z', 'completed'),
      make('next', '2026-01-11T12:00:00Z'),
    ],
    now
  );
  assert.deepEqual(upcoming.map((item) => item.id), ['next', 'later']);
  assert.deepEqual(history.map((item) => item.id), ['cancelled', 'past', 'completed']);
});

test('compares instants, not strings, across timezone offsets', () => {
  const { upcoming } = splitAppointments([make('a', '2026-01-10T14:30:00+03:00')], now);
  assert.equal(upcoming.length, 0);
});
