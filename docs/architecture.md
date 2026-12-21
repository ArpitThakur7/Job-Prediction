# 🏗️ System Architecture: Fletch & Job Prediction 3D Platform

This document describes the high-level architecture of the integrated platform, detailing the local companion runtime model, data flow, scoring pipeline, and security boundaries.

---

## 1. High-Level Architecture Overview

The platform unites a rule-based candidate matching API (Python FastAPI, MongoDB, Redis; no ML model) with **Fletch** (Zero-Auth Job Discovery, Fit-Scoring, Truth-Bounded Resume Tailoring & Form Pre-filler) and a Next.js 16 3D WebGL user interface.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Next.js 16 Frontend                             │
│                     (React 19 • Three.js WebGL)                        │
│                                                                        │
│   /jobs              /jobs/[id]           /applications     /resume    │
│  (3D Feed)         (Fit Breakdown)       (Excel Tracker)   (Truth Bank)│
└──────────────┬───────────────────────────────────┬─────────────────────┘
               │ HTTP / SSE                        │ HTTP / REST
               ▼                                   ▼
┌──────────────────────────────┐    ┌────────────────────────────────────┐
│      Fletch Engine (Node)     │    │      FastAPI Backend (Python)      │
│         Port 4173            │    │             Port 8000              │
│                              │    │                                    │
│ • Zero-Auth Discovery Engine │    │ • Rule-based Fit Score (0–100)     │
│ • Deterministic Filter/Score │    │ • Resume Parsing & Quality Check   │
│ • Truth-Bounded Tailoring    │    │ • MongoDB 7 / Redis Cache          │
│ • Playwright Form Pre-filler │    │ • Auth & Accounts                  │
│ • Canonical ExcelJS Store    │    │ • Kafka Event Stream (optional)    │
└──────────────┬───────────────┘    └────────────────────────────────────┘
               │
               ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Local File System (Privacy Boundary)                 │
│                                                                        │
│  data/applications.xlsx   data/resume/resume.md   config/profile.yaml  │
│  (Primary Tracker)        (Master Truth Source)   (Search Criteria)    │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Key Subsystems

### 2.1 Zero-Auth Discovery Engine (`engine/providers/`)
Consumes only unauthenticated public ATS endpoints (no login credentials, no bot-detection risk):
- **Greenhouse API**: `https://boards-api.greenhouse.io/v1/boards/{company}/jobs?content=true`
- **Lever API**: `https://api.lever.co/v0/postings/{company}?mode=json`
- **Ashby API**: `https://api.ashbyhq.com/posting-api/job-board/{company}`
- **Aggregators**: RemoteOK, Remotive, Hacker News "Who is Hiring", Unstop (`/api/public/*` only).
- **Provider Contract**: Every provider is an independent file exporting `{ id, detect, fetch }`.

### 2.2 Scoring (`engine/lib/scoring.mjs`, `backend/services/fit_scorer.py`)
1. **Fit score (0–100)**: the backend scores each job against the master resume with rules only (no ML model): skills 45, experience 25, role 20, location 5, education 5, each part shown.
2. **Basic score**: while the backend is offline the engine shows its own rule score (`engine/lib/filter.mjs`) and marks it as basic; those jobs are rescored when the backend is back.
3. **AI review** (on demand): Claude or Gemini gives a second opinion, cached per resume.

### 2.3 Truth-Bounded Tailoring & Security (`engine/lib/truth-guard.mjs`)
- Inputs are restricted to `data/resume/resume.md` and `config/portfolio.yaml`.
- The job description is wrapped in security boundaries (`<UNTRUSTED_JOB_DESCRIPTION>`) to prevent prompt injection.
- Post-generation verification strips or flags any hallucinated employer, date, skill, or metric before rendering.
- Renders an ATS-parseable single-column PDF in the IIT Bombay resume format using Playwright.
- Supports automated API mode (Claude / Gemini) and zero-cost Manual mode (prompt copy/paste).

### 2.4 Assisted Form Pre-filler & The Golden Rule (`engine/lib/ats/`)
- Playwright opens a visible browser window, attaches the tailored resume PDF, pre-fills factual contact info and `.env` work authorization answers.
- **The Golden Rule**: The system **NEVER** clicks submit. Custom screening questions and final submission belong to the candidate.
- Automated tests enforce that no submit button selectors exist in filler code.

### 2.5 Storage Layer (`engine/lib/store/xlsx-store.mjs`)
- `data/applications.xlsx` is the canonical single source of truth.
- **Non-destructive re-scan**: Preserves user-owned columns (`status`, `appliedOn`, `notes`) across scans.
- Sanitizes cell content against formula injection.
- Tracks daily metrics in the `Daily Log` sheet for funnel analytics.