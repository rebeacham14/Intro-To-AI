# Advisor Triage Dashboard (frontend)

React + Vite UI for the AI-assisted student message triage project.

## Run

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

## What's in it

- **Triage Performance (SIMULATED):** live counters computed from the synthetic evaluation scenarios in `src/data/scenarios.js`: avg. triage time, escalation routing accuracy, high-urgency flags, and urgency accuracy. "Replay evaluation" re-runs the counters.
- **Baseline Engagement (Public reports):** real-world CPP/Mainstay figures. Fill in the values and citations in `src/data/baseline.js`.
- **Triage a Message:** submit a new message. It goes to the backend if one is connected; otherwise a keyword-based mock classifier handles it. Live messages are tagged and kept out of the simulated metrics.
- **Triage Queue + Message Details:** filter, search, sort, and inspect each AI decision (route, urgency, confidence, flags, rationale, ground-truth check).
- **Footnote:** "Baseline engagement metrics sourced from CPP/Mainstay public reports; triage metrics generated from synthetic evaluation dataset."

## Connecting the backend

All backend calls are in `src/api/client.js`. Copy `.env.example` to `.env` and set `VITE_USE_BACKEND=true`. In dev, `/api/*` is proxied to `http://localhost:8000` (override with the `BACKEND_URL` env var, or set `VITE_API_BASE_URL`).

Expected endpoints:

| Method | Path             | Body                   | Returns |
|--------|------------------|------------------------|---------|
| GET    | `/api/health`    | none                   | `{ "status": "ok" }` |
| GET    | `/api/scenarios` | none                   | `Scenario[]` (shape documented in `src/data/scenarios.js`) |
| POST   | `/api/triage`    | `{ message, channel }` | `{ urgency, route, category, confidence, triageTimeSec, flags[], rationale }` |

If the backend is unreachable, the UI falls back to local data and shows that status in the header.
