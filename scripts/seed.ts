/**
 * Adds simulated students and visits to the clinic server. Safe to run again:
 * students who already have a visit are skipped.   npm run seed
 */
import { createFhirClient } from '../src/lib/fhir/client';
import { createReferralService } from '../src/lib/referral/service';

const url = process.env.CLINIC_FHIR_URL ?? 'http://127.0.0.1:8090/fhir';
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('Simulated students are only added to a server on this computer.');
const clinic = createFhirClient(url);
const service = createReferralService(clinic, clinic).clinic;

const names: [string, string, string][] = [
  ['Achieng', 'Demo', 'female'], ['Baraka', 'Example', 'male'], ['Chebet', 'Sample', 'female'], ['Daudi', 'Mock', 'male'],
  ['Esther', 'Trial', 'female'], ['Fadhili', 'Test', 'male'], ['Grace', 'Specimen', 'female'], ['Hassan', 'Model', 'male'],
];
const visits: [string, string, string, string, string, string, string][] = [
  ['Fever, headache and chills', 'Suspected malaria', 'Started three days ago', '38.9', '102', '112', '72'],
  ['Ankle pain after football', 'Suspected ankle fracture', 'Swollen, cannot bear weight', '36.7', '84', '121', '78'],
  ['Cough for two weeks', 'Lower respiratory tract infection', 'Cough with chest pain', '37.8', '92', '118', '76'],
  ['Burning stomach pain', 'Suspected peptic ulcer', 'Worse when hungry', '36.6', '78', '116', '74'],
];

async function main() {
  let added = 0;
  for (const [i, [given, family, gender]] of names.entries()) {
    const studentNumber = `SIM/${String(i + 1).padStart(5, '0')}/026`;
    let [patient] = await service.findStudents(studentNumber);
    patient ??= await service.registerStudent({
      studentNumber, given, family, gender, birthDate: `${2002 + (i % 5)}-0${(i % 9) + 1}-1${i % 9}`, phone: '',
    });
    // An earlier run may have stopped between the student and the visit
    if ((await service.history(patient.id!)).encounters.length) continue;
    const [reason, condition, notes, temperature, pulse, systolic, diastolic] = visits[i % visits.length];
    await service.recordVisit(patient.id!, { reason, condition, notes, temperature, pulse, systolic, diastolic });
    added++;
  }
  console.log(`${added} simulated students set up, ${names.length - added} already there.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
