# Interview Helper

A local web app for round 1 technical interviews (Data Science, GenAI, Full-Stack AI). Upload a **JD** and a **candidate CV** (PDF), and an LLM writes 12–15 questions that test fundamentals. Each question comes with what to listen for, red flags, follow-up probes and a short explainer for you. During the interview you rate each question 1–5, take notes, skip freely, and get a summary at the end.

Everything runs and is stored on your machine (`data/`, git-ignored).

## Setup (one time)

Requires **Python 3.10+** and **Node.js 18+**.

1. Put your API keys in `.env` (created from `.env.example` on first start):
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   GROQ_API_KEY=gsk_...        # optional, used only if Claude fails
   ```
   - Anthropic key: https://console.anthropic.com → API Keys
   - Groq key (free): https://console.groq.com → API Keys
2. Double-click **`start.bat`** (or run `python run.py` from the venv). The first run creates `.venv`, installs dependencies, builds the frontend, and opens http://127.0.0.1:8000.

Manual setup, if you prefer:
```bash
python -m venv .venv
.venv\Scripts\pip install -r backend\requirements.txt
cd frontend && npm install && npm run build && cd ..
.venv\Scripts\python run.py
```

## Daily use

1. **JD Library**: upload each JD once and give it a title.
2. **+ Add new candidate**: enter a name you'll remember (e.g. `Ashish_15Dec`), drop in the CV, pick the JD, then **Generate questions** (30–120 s). The questions are saved, so a candidate is never generated twice; uploading the same CV + JD again offers the existing set.
3. **Before the interview**: open the candidate to read the questions and answers (Prep view).
4. **During the interview**: click **Start interview**.
   - Keys: `1`–`5` rate · `S` skip · `←`/`→` move between questions · `N` jump to the note box · `Esc` leave the note box
   - ★ marks must-ask questions, which fit in about 20 minutes.
   - Everything saves automatically.
5. **Finish interview**: add a verdict and overall note, then view the summary. The average counts **rated questions only**; skipped and unasked ones are left out.

## Configuration: `config.yaml`

| Setting | Default | Notes |
|---|---|---|
| `llm.primary.model` | `claude-haiku-5-5` | Change to `claude-sonnet-5-5` or `claude-opus-5-5` if quality is lacking |
| `llm.primary.effort` | `medium` | `low` / `medium` / `high` |
| `llm.fallback.model` | `openai/gpt-oss-120b` | Any Groq chat model that supports JSON mode |
| `llm.fallback.enabled` | `true` | Groq is used only when Claude errors, refuses, truncates or returns bad output |
| `generation.*` | 12–15 questions, 60% from the CV | |
| `pricing.<model>` | Anthropic list prices; Groq $0 | USD per 1M tokens, used for cost estimates. Update when prices change |

Restart the app after editing. The header shows the active models; a green dot means the key is set.

## LLM usage and cost log

Every LLM call, successful or failed, is added to `data/llm_calls.jsonl`, one JSON line per call. Each line records the time, candidate, provider, model, primary or fallback, input and output tokens, how long it took, estimated cost, and the error if any. The **LLM Usage** page shows totals, a per-model breakdown and recent calls. Each question set also shows its tokens and cost in the Prep view.

Costs are estimates (tokens × the prices in `config.yaml`). Check the Anthropic Console for exact billing. A model with no price in `config.yaml` is logged with cost "unknown".

## Development

```bash
# backend with auto-reload (port 8000)
cd backend && ..\.venv\Scripts\python -m uvicorn app.main:create_app --factory --reload
# frontend dev server with hot reload (port 5173, proxies /api to 8000)
cd frontend && npm run dev
# tests
cd backend && ..\.venv\Scripts\python -m pytest -q
```

- The question prompt is in `backend/app/prompts/question_gen.py`. Bump `PROMPT_VERSION` when you change it.
- See `plan.md` for the design.

## Limitations (v1)

- PDF only, and text-based: scanned PDFs are rejected because there's no OCR.
- Questions can't be edited or regenerated individually, and reports can't be exported (yet).
