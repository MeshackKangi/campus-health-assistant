# Campus Health Assistant

A student health support platform built for **Maseno University**. It provides AI-powered symptom assessment, first-aid guidance, appointment management, and a private health journal — all in one calm, accessible interface.

## Features

- **Symptom Guidance** — Describe your symptoms and receive an AI-assessed urgency level, likely concern analysis, and personalised recommendations powered by MedGemma.
- **First-Aid Help** — Get step-by-step first-aid instructions tailored to the specific situation, with clear guidance on when to seek emergency care.
- **Appointment Booking** — Record clinic visits, get countdown reminders, and cancel or complete them.
- **Health Journal** — Log mood, energy, symptoms, and self-care plans in a private, timestamped journal.
- **Authentication** — Secure login via Google OAuth or email/password, with personalised usernames.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS v4 |
| Backend | Next.js API Routes, Supabase (Auth + PostgreSQL) |
| AI Model | Google MedGemma 4B on a self-hosted, OpenAI-compatible server |
| Deployment | Vercel |

## Getting Started

### Prerequisites

- Node.js 20.9+
- A Supabase project with Auth and database configured
- A MedGemma model server (optional; built-in guidance is used without one)

### Installation

```bash
git clone https://github.com/toxicgod0/campus-health-assistant.git
cd campus-health-assistant
npm install
```

### Environment Variables

Create a `.env.local` file:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY=your_supabase_publishable_key
GEMMA_SERVER_URL=https://your-model-server
GEMMA_API_KEY=your_model_server_key
```

### Run the App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### AI Model Server

The assistant calls a self-hosted, OpenAI-compatible server at `GEMMA_SERVER_URL/v1/chat/completions` and requests the `medgemma:4b` model.

If the server is not configured, is unreachable, or returns an unusable reply, students get the built-in guidance from `src/lib/healthAssistant.ts` instead. Phrases such as "chest pain" always show an emergency notice, and the model cannot lower the urgency of symptoms that contain them.

### Checks

```bash
npm test          # needs Node.js 22.18+
npm run typecheck
npm run lint
```

## Project Structure

```
src/
  app/
    (auth)/          Login and signup pages
    api/health-ai/   AI guidance route (sign-in required)
    dashboard/       Main hub after login
    symptom-guidance/ Symptom assessment tool
    first-aid/       First-aid guidance tool
    appointments/    Appointment booking and tracking
    health-journal/  Private health journal
  components/        Reusable UI components
  lib/               Health logic and Supabase client
  utils/supabase/    Server and client Supabase helpers
tests/             Unit tests for the logic in src/lib
```

## License

This project is part of an academic initiative at Maseno University.
