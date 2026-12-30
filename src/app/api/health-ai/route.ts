import '@/lib/fetchConfig';
import { NextRequest, NextResponse } from 'next/server';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import {
  buildFirstAidGuidance,
  buildSymptomGuidance,
  type FirstAidFormInput,
  type SymptomFormInput,
} from '@/lib/healthAssistant';
import { finalizeFirstAid, finalizeSymptom, parseHealthRequest } from '@/lib/healthRequest';
import { supabase } from '@/lib/supabaseClient';

// ─── Configuration ────────────────────────────────────────────────────────────
const MODEL = 'medgemma:4b';

// ─── Shared message type ──────────────────────────────────────────────────────
type Message = { role: 'system' | 'user'; content: string };

// ─── Core caller — calls our self-hosted Gemma 4 server ───────────────────────
async function callGemma(messages: Message[]): Promise<string> {
  const serverUrl = process.env.GEMMA_SERVER_URL;
  const apiKey = process.env.GEMMA_API_KEY;

  if (!serverUrl || !apiKey) {
    throw new Error(
      'GEMMA_SERVER_URL or GEMMA_API_KEY not found in environment variables.'
    );
  }

  const res = await fetch(`${serverUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: 600,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });

  if (!res.ok) {
    throw new Error(`Gemma server error ${res.status}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}

// ─── JSON extractor ────────────────────────────────────────────────────────────
// Errors here are logged, so they must not include the reply: it can repeat health details.
function extractJSON(raw: string): unknown {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Gemma did not return JSON.');
  try {
    return JSON.parse(match[0]);
  } catch {
    throw new Error('Gemma returned malformed JSON.');
  }
}

async function assessSymptoms(input: SymptomFormInput) {
  const { symptoms, additionalDetails, duration, severity } = input;
  const messages: Message[] = [
    {
      role: 'system',
      content:
            'You are MedGemma, a medical AI at a university health centre. ' +
            'You provide thorough, clinically informed symptom assessments. ' +
            'Always respond with ONLY a raw JSON object — no markdown fences, no extra text.',
    },
    {
      role: 'user',
      content:
        `Student health report:\n` +
        `- Symptoms: ${symptoms.join(', ') || 'not specified'}\n` +
        `- Extra details: ${additionalDetails || 'none'}\n` +
        `- How long: ${duration}\n` +
        `- Severity: ${severity}\n\n` +
        `Analyse these symptoms. Respond with a JSON object:\n` +
        `{\n` +
        `  "urgency": "<choose EXACTLY ONE: Urgent attention suggested | Medical review recommended soon | Monitor and use supportive care>",\n` +
        `  "likelyConcern": "<4-6 detailed sentences: what could be causing these symptoms, how they relate to each other, what the duration and severity suggest, and risk factors>",\n` +
        `  "recommendations": [\n` +
        `    "<detailed recommendation 1 with reasoning>",\n` +
        `    "<detailed recommendation 2 with reasoning>",\n` +
        `    "<detailed recommendation 3 with reasoning>",\n` +
        `    "<detailed recommendation 4: when to escalate to emergency care>"\n` +
        `  ]\n` +
        `}`,
    },
  ];

  return finalizeSymptom(input, extractJSON(await callGemma(messages)));
}

async function assessFirstAid(input: FirstAidFormInput) {
  const { problem, details } = input;
  const messages: Message[] = [
    {
      role: 'system',
      content:
            'You are MedGemma, a medical AI at a university health centre. ' +
            'You provide thorough, clinically informed first-aid guidance. ' +
            'Always respond with ONLY a raw JSON object — no markdown fences, no extra text.',
    },
    {
      role: 'user',
      content:
        `A student needs first-aid help.\n` +
        `- Problem: ${problem}\n` +
        `- Details: ${details || 'none provided'}\n\n` +
        `Provide detailed first-aid guidance. Respond with a JSON object:\n` +
        `{\n` +
        `  "summary": "<3-4 sentences assessing the situation and immediate priority>",\n` +
        `  "tips": [\n` +
        `    "<detailed step 1 with reasoning>",\n` +
        `    "<detailed step 2 with reasoning>",\n` +
        `    "<detailed step 3 with reasoning>",\n` +
        `    "<detailed step 4: what NOT to do and why>"\n` +
        `  ],\n` +
        `  "getHelp": ["<detailed warning signs requiring immediate professional attention>"]\n` +
        `}`,
    },
  ];

  return finalizeFirstAid(input, extractJSON(await callGemma(messages)));
}

function logModelFailure(err: unknown) {
  const error = err instanceof Error ? err : new Error('Unknown error');
  const cause = error.cause instanceof Error ? ` | Cause: ${error.cause.message}` : '';
  console.error(`health-ai: using built-in guidance. ${error.message}${cause}`);
}

// ─── Route handler ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return NextResponse.json({ error: 'Please log in to use the assistant.' }, { status: 401 });
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error && isAuthRetryableFetchError(error)) {
    return NextResponse.json(
      { error: 'We could not verify your session right now. Please try again.' },
      { status: 503 }
    );
  }
  if (error || !data.user) {
    return NextResponse.json(
      { error: 'Your session has expired. Please log in again.' },
      { status: 401 }
    );
  }

  const parsed = parseHealthRequest(await req.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { request } = parsed;
  if (request.type === 'symptom') {
    try {
      return NextResponse.json(await assessSymptoms(request.input));
    } catch (err) {
      logModelFailure(err);
      return NextResponse.json(buildSymptomGuidance(request.input));
    }
  }

  try {
    return NextResponse.json(await assessFirstAid(request.input));
  } catch (err) {
    logModelFailure(err);
    return NextResponse.json(buildFirstAidGuidance(request.input));
  }
}
