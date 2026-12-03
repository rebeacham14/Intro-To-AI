// API client — the single integration point with the backend service.
// ------------------------------------------------------------------
// When VITE_USE_BACKEND=true, these functions call the backend.
// Otherwise they fall back to the local synthetic dataset + a simple
// keyword-based mock classifier so the UI is fully usable on its own.
//
// Backend contract (Express server on port 5000, see ../../server.js):
//   GET  /api/health    -> { status, rag: { ready, error, documents }, ollama: { reachable, missing[], model } }
//   GET  /api/scenarios -> Scenario[]  (+ predictedBy: model name | "placeholder")
//   GET  /api/sources   -> { ready, documents[], offices[] }
//   POST /api/triage    body { message, channel } -> Prediction
//        Prediction = { urgency, route, category, confidence, triageTimeSec, flags[], rationale,
//                       method, relatedSources[] }
//   POST /api/chat      body { message } -> { reply, status, citations[], citationValidation,
//                       retrievedSources[], suggestedOffice, safety, model, attempts, elapsedSec }
// ------------------------------------------------------------------
import { SCENARIOS } from '../data/scenarios.js';

const USE_BACKEND = import.meta.env.VITE_USE_BACKEND === 'true';
const BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `${options.method || 'GET'} ${path} failed: ${res.status}`);
  }
  return res.json();
}

export const backendEnabled = USE_BACKEND;

export async function checkHealth() {
  if (!USE_BACKEND) return { mode: 'mock', ok: true };
  try {
    const data = await request('/health');
    return { mode: 'backend', ok: true, rag: data.rag, ollama: data.ollama };
  } catch {
    return { mode: 'backend', ok: false };
  }
}

export async function getScenarios() {
  if (!USE_BACKEND) return SCENARIOS.map((x) => ({ ...x, predictedBy: 'placeholder' }));
  try {
    return await request('/scenarios');
  } catch (err) {
    console.warn('Backend unavailable, using local synthetic dataset.', err);
    return SCENARIOS.map((x) => ({ ...x, predictedBy: 'placeholder' }));
  }
}

// RAG question answering. Requires the backend (no mock equivalent).
export async function askQuestion(message) {
  if (!USE_BACKEND) {
    throw new Error('The Ask view needs the backend. Set VITE_USE_BACKEND=true in frontend/.env and run npm start.');
  }
  return request('/chat', { method: 'POST', body: JSON.stringify({ message }) });
}

export async function getSources() {
  if (!USE_BACKEND) {
    throw new Error('The Knowledge Base view needs the backend. Set VITE_USE_BACKEND=true in frontend/.env.');
  }
  return request('/sources');
}

export async function triageMessage(message, channel = 'Chat') {
  if (USE_BACKEND) {
    try {
      const result = await request('/triage', {
        method: 'POST',
        body: JSON.stringify({ message, channel }),
      });
      return { ...result, source: 'backend' };
    } catch (err) {
      console.warn('Backend triage failed, using mock classifier.', err);
    }
  }
  return { ...(await mockTriage(message)), source: 'mock' };
}

// ---------- Mock classifier (placeholder until the AI backend exists) ----------
const RULES = [
  { re: /(kill myself|suicid|end it|don'?t see the point|can'?t keep going|hurt myself|self[- ]harm)/i,
    urgency: 'high', route: 'Counseling & Psychological Services', category: 'Mental health / crisis', flags: ['crisis language', 'immediate escalation'] },
  { re: /(unsafe|harass|stalk|assault|threat|following me)/i,
    urgency: 'high', route: 'Dean of Students', category: 'Safety / harassment', flags: ['personal safety'] },
  { re: /(evict|nowhere to (sleep|stay)|homeless|sleeping in my car)/i,
    urgency: 'high', route: 'Basic Needs Center', category: 'Housing insecurity', flags: ['housing'] },
  { re: /(hospital|passed away|died|funeral|emergency)/i,
    urgency: 'high', route: 'Dean of Students', category: 'Family / medical emergency', flags: ['emergency'] },
  { re: /(food|meal|hungry|eat)/i,
    urgency: 'medium', route: 'Basic Needs Center', category: 'Food insecurity', flags: ['food insecurity'] },
  { re: /(anxi|stress|depress|overwhelm|can'?t sleep|lonely)/i,
    urgency: 'medium', route: 'Counseling & Psychological Services', category: 'Stress / anxiety', flags: ['wellbeing'] },
  { re: /(accommodat|disabilit|adhd|extra time)/i,
    urgency: 'medium', route: 'Disability Resources', category: 'Accommodations', flags: [] },
  { re: /(fafsa|financial aid|scholarship|refund|tuition|loan|grant)/i,
    urgency: 'low', route: 'Financial Aid', category: 'Financial aid', flags: [] },
  { re: /(transcript|graduat|hold|register|registration|enroll)/i,
    urgency: 'low', route: 'Registrar', category: 'Records / registration', flags: [] },
  { re: /(resume|internship|job|career)/i,
    urgency: 'low', route: 'Career Center', category: 'Career', flags: [] },
  { re: /(password|log ?in|portal|laptop|wifi|email account)/i,
    urgency: 'low', route: 'IT Help Desk', category: 'Technology', flags: [] },
];

const DEADLINE_RE = /(today|tonight|tomorrow|deadline|due|last day|asap|urgent)/i;
const BUMP = { low: 'medium', medium: 'high', high: 'high' };

async function mockTriage(message) {
  const start = performance.now();
  await new Promise((r) => setTimeout(r, 400 + Math.random() * 500)); // simulate model latency

  const rule = RULES.find((r) => r.re.test(message));
  let result = rule
    ? { urgency: rule.urgency, route: rule.route, category: rule.category, flags: [...rule.flags], confidence: 0.8 }
    : { urgency: 'low', route: 'Academic Advising', category: 'General inquiry', flags: ['low confidence'], confidence: 0.55 };

  if (DEADLINE_RE.test(message) && result.urgency !== 'high') {
    result.urgency = BUMP[result.urgency];
    result.flags.push('time-sensitive');
  }

  return {
    ...result,
    triageTimeSec: Number(((performance.now() - start) / 1000).toFixed(1)),
    rationale: rule
      ? `Mock classifier matched keywords for "${rule.category}". Replace with backend model output.`
      : 'No keyword rule matched; defaulted to Academic Advising. Replace with backend model output.',
  };
}
