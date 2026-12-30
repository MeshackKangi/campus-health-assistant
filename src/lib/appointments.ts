type AppointmentLike = { appointment_at: string; status: string };

const timeOf = (item: AppointmentLike) => new Date(item.appointment_at).getTime();

/** Upcoming visits soonest first; everything else most recent first. */
export function splitAppointments<T extends AppointmentLike>(appointments: T[], now: number) {
  const isUpcoming = (item: T) => item.status === 'scheduled' && timeOf(item) > now;

  return {
    upcoming: appointments.filter(isUpcoming).sort((a, b) => timeOf(a) - timeOf(b)),
    history: appointments
      .filter((item) => !isUpcoming(item))
      .sort((a, b) => timeOf(b) - timeOf(a)),
  };
}
