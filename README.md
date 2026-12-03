# Billy-PECAR: Advisor Triage + RAG Assistant

Final project for CIS 3300 (Intro to AI). An Express backend answers student
questions from official CPP policy documents (RAG, with verified citations)
and triages student messages to the right campus office. Both run on local
models through Ollama. A React dashboard (in `frontend/`) shows both.

## Requirements

- Node.js 18+ (tested on 22)
- [Ollama](https://ollama.com) running, with:
  ```
  ollama pull mistral
  ollama pull nomic-embed-text
  ```
  `mistral` (7B, ~4.4 GB) fits on an 8 GB GPU next to the embedding model.

## Run it

```bash
npm run setup        # installs backend + frontend dependencies (first time only)
npm start            # terminal 1: backend on http://localhost:5000
npm run frontend     # terminal 2: dashboard on http://localhost:5173
```

The backend starts immediately and indexes the documents in the background
(~10-20 s); the dashboard's status badge says when it's ready.

Configuration is in `.env` (copy from `.env.example`) and `frontend/.env`
(copy from `frontend/.env.example`; `VITE_USE_BACKEND=true` connects the UI).

## Dashboard views

| View | What it shows |
|---|---|
| Triage Dashboard | Metrics from the synthetic scenarios, a form to triage new messages, the queue, and per-message details (decision method, related policies) |
| Ask Billy (RAG) | Ask a policy question; the answer shows clickable `[S1]` citations, expandable sources, and the citation check. History of questions on the right |
| Knowledge Base | Every loaded document grouped by office, filterable by office/folder, plus which offices have no documents yet |

## API (port 5000)

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Server, knowledge base and Ollama status |
| POST | `/api/triage` | `{ message, channel }` → office, urgency, category, confidence, flags, rationale |
| POST | `/api/chat` | `{ message }` → cited answer + citation validation + retrieved sources |
| GET | `/api/scenarios` | Synthetic evaluation scenarios with model predictions |
| GET | `/api/sources` | Loaded documents and offices |

## How it works

- **ingest.js**: loads `.txt` docs from every folder in `DATA_DIRS`
  (`cpp_docs_jasmine`, `cpp_docs`, `cpp_docs_extra`), reads the `SOURCE` /
  `RULES` / `TITLE` / `OFFICE` headers, skips duplicate source URLs, splits
  into chunks.
- **rag.js**: embeds chunks with `nomic-embed-text` into an in-memory vector store.
- **routing.js**: triage in three layers: deterministic safety rules
  (crisis, safety, housing loss, emergencies; always high urgency, never
  overridden) → mistral classification with a JSON schema limited to the 9
  offices → keyword rules if Ollama is down.
- **llm.js**: answers from retrieved passages only. Passages below
  `RAG_MIN_SCORE` are dropped; if none remain, the model is not asked.
  Crisis messages get a fixed safety reply instead of a generated one.
- **Citation checks** (llm.js): hard failures (made-up source IDs, no
  citations, links not in the sources) trigger one corrective retry, then the
  answer is withheld. Soft warnings (low share of cited sentences, cited
  sentences that share few words with their source) mark the answer
  "partially verified".

## Scripts

| Command | Does |
|---|---|
| `npm start` / `npm run dev` | Backend (dev restarts on file changes) |
| `npm run frontend` | Dashboard dev server |
| `npm run evaluate` | Runs all synthetic scenarios through real triage, saves `data/scenario_results.json` (the dashboard metrics use it) |
| `npm run test:ingest` / `test:rag` / `test:llm` / `test:triage` | Test one stage from the command line, e.g. `npm run test:llm -- "your question"` |

## Adding documents

Put `.txt` files in `cpp_docs_extra/` (format in its README) and restart the
backend. Counseling, Dean of Students, Career Center, Disability Resources and
IT Help Desk have no documents yet.
