# Student referral system

Final-year project, Maseno University: *A FHIR-Based Student Referral System*.
The campus clinic refers a student to a partner hospital, and the referral stays open until the hospital returns its feedback. All data is simulated.

This document covers how to run it, how it is built, and what is left to do until February 2027.

## Run it

Needs Node 20 or newer, and Docker with about 3 GB of free memory.

```bash
npm install
cp .env.example .env.local        # fill in REFERRAL_DEMO_SECRET and the Supabase values
docker compose up -d              # first start takes about two minutes
npm run seed                      # 8 simulated students, each with a visit
npm run dev                       # then open http://localhost:3000/referrals
```

If the containers start but `curl http://127.0.0.1:8090/fhir/metadata` never answers, Docker's internal network is not working. On Linux use the computer's own network:

```bash
docker compose -f docker-compose.yml -f docker-compose.host.yml up -d
```

Stop with `docker compose stop`. Records are kept. `docker compose down -v` deletes them.

| Check | Command | Needs |
|---|---|---|
| Rules and record building | `npm test` | nothing |
| Exchange between both servers, FHIR validation | `npm run test:live` | both FHIR servers |
| Full referral in a browser | `node tests/live/browser.mjs` | servers, seed, `npm run build`, `npm start`, Playwright |
| Student sign-up and login in a browser | `node tests/live/signin.mjs` | app started as the file's first lines say, Playwright. No Supabase project |
| Types, style | `npm run typecheck`, `npm run lint` | nothing |

### Student login

The referral pages do not use it: open `/referrals` and pick a role. The older student pages (`/login`, `/signup`, `/dashboard`, journal, appointments) need a running Supabase project:

1. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`, from the project's API settings. Restart the app after changing them.
2. The project must not be paused. A paused project has no web address, and login says the service cannot be reached.
3. For Google login, `http://localhost:3000/auth/callback` must be in the project's allowed redirect URLs and the Google provider must be on.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    S[Student view]
    C[Clinic view]
    H[Hospital view]
  end
  subgraph App["Next.js application"]
    A[Pages and actions: role check] --> R[Referral service: workflow rules]
  end
  S --> A
  C --> A
  H --> A
  R -->|FHIR R4| CF[(Clinic FHIR server)]
  R -->|FHIR R4| HF[(Hospital test server)]
```

This is the three-tier design of section 3.6. The browser never talks to a FHIR server. The two servers never share a database: they have separate databases inside one PostgreSQL to save memory, and everything passes between them as FHIR messages.

| Part | Choice | Why |
|---|---|---|
| Web application | Next.js, React, TypeScript, Tailwind | Named in the proposal, and already used by this app |
| Records | HAPI FHIR 8.8 (FHIR R4), PostgreSQL 16 | Named in the proposal |
| Running it | Docker Compose | Named in the proposal |
| Tests | Vitest, Playwright | Unit, exchange and black-box tests of section 3.8 |
| Student login, journal, appointments | Supabase, unchanged | Existing features. No referral data is kept there |

### Where things are

| Path | Holds |
|---|---|
| `src/lib/referral/workflow.ts` | The allowed steps of a referral. The only place a status changes |
| `src/lib/referral/records.ts` | Checks form input and builds FHIR records |
| `src/lib/referral/exchange.ts` | What is sent to the hospital, and what is left out |
| `src/lib/referral/service.ts` | Everything the pages may do |
| `src/lib/referral/server.ts` | Sign-in and role checks |
| `src/app/(referral)/` | Pages and form actions |

### Records

| In the clinic | FHIR resource |
|---|---|
| Student | Patient, identified by student number |
| Visit | Encounter |
| Condition found | Condition |
| Temperature, heart rate, blood pressure | Observation, LOINC codes and UCUM units |
| Referral | ServiceRequest |
| Progress and feedback | Task. The feedback is in `Task.output` |

### Life of a referral

```mermaid
stateDiagram-v2
  [*] --> draft: saved at the clinic
  draft --> requested: hospital received it
  requested --> accepted
  requested --> rejected: reason required
  accepted --> completed: feedback required
```

### Decisions

1. **Feedback is required in the code, not only in the form.** A referral cannot become completed without date seen, findings and treatment. If another hospital system completes one without feedback, the clinic's copy stays open and says so.
2. **Save first, then send.** If the hospital is unreachable the referral stays at the clinic as "Not sent yet" and can be sent again. Sending twice cannot create a duplicate or undo the hospital's work.
3. **Share only what is ticked.** Name, student number, date of birth, gender and phone are always sent. Links to records that were not shared are removed. Sending requires a tick that the student agreed.
4. **The clinic asks the hospital for updates** when a referral page opens. The hospital does not need access to the clinic's server.
5. **Two people cannot overwrite each other.** The second to save is asked to reload.

### Known limits

- Sign-in is a role picker for the usability test. It is off unless `REFERRAL_DEMO=true`. It is not real security, so real records must never be entered.
- The FHIR servers have no login of their own. They only accept connections from the same computer.
- There is one partner hospital.
- The student's agreement is required on the form but not yet stored as a FHIR Consent.
- Conditions are free text, without a coding system.

## Roadmap

The weeks follow Table 4.2 of the proposal.

| When | Milestone | Objective | State |
|---|---|---|---|
| Dec 2026 | Records, referral, feedback and exchange working end to end | 2, 3 | Done |
| Jan, weeks 1-2 | Questionnaire approved and sent, Ministry of Health referral guideline reviewed, requirements specification | 1 | To do |
| Jan, weeks 1-2 | Context, data flow, use case, sequence and entity diagrams, screen mock-ups | 2 | To do |
| Jan, weeks 3-4 | Changes the requirements call for in the records module. Synthea patients adjusted to student age and conditions. FHIR Consent | 2 | To do |
| Jan week 3 to Feb week 2 | Real sign-in with clinic, hospital and student roles. FHIR server access control. Choice of hospital | 3 | To do |
| Feb, weeks 1-2 | At least 20 written test cases with results, load test, feedback rate over a set of simulated referrals, HL7 validator report | 4 | Started: automated tests exist |
| Feb, weeks 1-2 | Hosting for the usability test, then the test with about 10 students and 3 people acting as clinic staff, SUS score | 4 | To do |
| Feb, weeks 3-4 | Final report and submission | all | To do |

### How each hypothesis is tested

| Hypothesis | Where it stands |
|---|---|
| 1. Records are valid and exchanged without loss | `npm run test:live` validates every type of record with HAPI's validator and compares both servers field by field. Still needed: the same on the full Synthea set |
| 2. Every completed referral returns its outcome | Enforced by the workflow and tested. The clinic page shows the live count. Still needed: a measured run over many referrals |
| 3. Mean SUS score of 68 or higher | Needs people, planned for February |

### Decisions needed

- **Hosting.** Two FHIR servers need about 2.5 GB of memory. Free web hosting runs the Next.js part but not these servers. The simplest option for the usability test is one laptop with phones on the same Wi-Fi.
- **Requirements before more features.** The proposal places requirements in early January. The working version is a base to adjust, not the final list of features.
