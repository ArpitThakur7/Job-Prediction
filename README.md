<div align="center">

# 🏹 Fletch

**Every job scored against your resume. Every application made for its target.**

Fletch scans public job boards, ranks each posting by how well it fits you, and writes a resume
tailored to that one job, using only facts from your own master resume.

[![CI](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/ci.yml/badge.svg)](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/ci.yml)
[![CodeQL](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/codeql.yml/badge.svg)](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-GitHub_Pages-2ea44f)](https://arpitthakur7.github.io/Job-Prediction/)

[Live demo](https://arpitthakur7.github.io/Job-Prediction/) · [Screenshots](#screenshots) · [Quickstart](#quickstart) · [How it works](#how-it-works) · [How scoring works](#how-scoring-works) · [Security](SECURITY.md)

<sub>Formerly <em>Job Prediction</em>. <strong>Fletch</strong> is the app; <strong>Salvo</strong> is its engine that scans job boards.</sub>

<img src="docs/screenshots/demo.gif" width="900" alt="Fletch demo: the 3D home shows scored jobs around your resume; the feed is filtered by skill, fit and remote; a job opens with both scores and why it matched" />

</div>

## What it does

- **Finds jobs without logins.** The Salvo engine reads public listings from Greenhouse, Lever, Ashby,
  RemoteOK, Remotive, Unstop, Hacker News "Who's hiring" and SimplifyJobs, across 147 configured company boards.
- **Scores every posting against your resume.** One 0–100 fit score with a visible breakdown (skills,
  experience, role, meaning, location, education), plus an AI review of a job when you ask for one.
- **Tailors a resume per job, without inventing anything.** An LLM rewrites your resume for one posting.
  A truth guard then removes any employer, project, skill or number that isn't in your master resume or
  project bank, *before* the PDF is made. The cover letter gets the same check.
- **Helps you apply, never applies for you.** It can open an application form and pre-fill your details,
  but it never clicks Submit.
- **Tracks everything in one spreadsheet.** `applications.xlsx` holds statuses and notes; new scans merge in
  without overwriting what you wrote.
- **Remembers your choices.** Saving, hiding ("Not for me") and applying are recorded with each job.
- **Keeps your data on your machine.** Everything runs locally. The engine only answers your own frontend.

## Screenshots

![Fletch home: real scored jobs arranged around your resume in 3D](docs/screenshots/01_home.png)

| Job feed | Filters with fit distribution |
|---|---|
| ![Job feed with fit-scored cards](docs/screenshots/02_job_feed.png) | ![Search, fit slider with histogram, remote toggle and active filter chips](docs/screenshots/03_filters.png) |
| **Job preview: why it matched and both scores** | **Dark theme (one of six)** |
| ![Preview drawer with rule score, model score and description](docs/screenshots/04_job_preview.png) | ![Job feed in the Aurora dark theme](docs/screenshots/05_dark_theme.png) |

<p align="center">
  <img src="docs/screenshots/06_mobile_home.png" width="260" alt="Home page on a phone" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/07_mobile_filters.png" width="260" alt="Filter sheet on a phone" />
</p>

<sub>Regenerate these with the stack running: <code>node engine/capture_screenshots.mjs</code></sub>

## Quickstart

You need **Python 3.11+**, **Node.js 18+** and **MongoDB** (local or Atlas).

```bash
git clone https://github.com/ArpitThakur7/Job-Prediction.git fletch
cd fletch

# 1. Your settings and facts (all git-ignored)
cp .env.example .env                                         # add an LLM key (Groq, Gemini, OpenAI or Anthropic)
cp engine/config/profile.example.yaml engine/config/profile.yaml       # target titles, locations
cp engine/config/portfolio.example.yaml engine/config/portfolio.yaml   # your project bank
cp data/resume/resume.example.md data/resume/resume.md                 # your master resume
mkdir -p engine/data/resume && cp data/resume/resume.md engine/data/resume/resume.md

# 2. Install
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
npm --prefix engine install
npm --prefix frontend install
```

> [!IMPORTANT]
> **Replace the example resume with your own.** Scoring and tailoring read `data/resume/resume.md`
> (prediction API) and `engine/data/resume/resume.md` (Salvo engine); keep the two identical.

Then start the three parts. On Windows, `run.bat` does all of this, and `stop.bat` stops it.

```bash
uvicorn backend.main:app --port 8000      # prediction API   → http://127.0.0.1:8000/docs
npm --prefix engine start                 # Salvo engine     → http://127.0.0.1:4173
npm --prefix frontend run dev             # Fletch           → http://localhost:3000
```

Open the app, press **Scan boards**, and your feed fills with scored jobs.

**Docker:** `docker compose up --build` starts the API, frontend, MongoDB, Redis, Kafka and Spark.
Personal files in `data/` are excluded from the image.

## How it works

```mermaid
flowchart LR
    you([You]) --> web["<b>Fletch web app</b><br/>Next.js 16 · React 19<br/>:3000"]
    web -- "scan · tailor · track" --> salvo
    web -- "resume check · coach · accounts" --> api
    subgraph salvo ["Salvo engine · Node · :4173"]
        boards["8 providers<br/>147 company boards"] --> rules["Basic score<br/>(backend offline)"]
        review["AI review<br/>(on demand, cached)"]
        tailor["Tailoring"] --> guard["Truth guard<br/>(before render)"]
        xlsx[("applications.xlsx")]
    end
    subgraph api ["Backend · FastAPI · :8000"]
        score["POST /match/score-jobs<br/>fit score + MiniLM"]
        fb["POST /feedback"]
    end
    boards -- "job text" --> score
    score -- "fit score + parts" --> boards
    api --- db[("MongoDB · Redis<br/>Pinecone optional")]
```

| Folder | What's in it |
|---|---|
| `frontend/` | The web app: job feed, filters, 3D home, resume studio, tracker |
| `engine/` | Salvo: board providers, scoring, tailoring, truth guard, tracker |
| `backend/` | API: fit score, resume parsing, resume quality (ATS) check, auth, feedback |
| `ml/` | Skill matching, MiniLM similarity, education and seniority helpers |
| `scripts/` | Data ingestion and database seeding |
| `tests/` | Python tests (`tests/unit`, `tests/integration`) and engine tests (`tests/salvo`) |
| `docs/` | Architecture, decisions, how to add a job board, archived history |

Adding a job board is the easiest first contribution. See [docs/ADDING_A_PROVIDER.md](docs/ADDING_A_PROVIDER.md).

## How scoring works

Every job gets one fit score from 0 to 100, computed by the backend (`backend/services/fit_scorer.py`)
against your master resume (`engine/data/resume/resume.md`). The same number is used on every page, and
each part is shown so the score can explain itself.

| Part | Points | How |
|---|---|---|
| Skills | 40 | Job skills found in your resume (whole-word, with aliases). Must-have skills count double; skills under a "nice to have" heading count once |
| Experience | 20 | Your years vs the years the job asks for (or its title's seniority). A shortfall of 4+ years scores 0 |
| Role | 15 | How much of the job title your resume covers. A fresher applying to a senior or lead role gets at most 4 |
| Meaning | 15 | MiniLM similarity of the two texts. If the model can't load, this part is skipped and the rest is rescaled to 100 |
| Location | 5 | Remote, or a match with `location.allow` in `engine/config/profile.yaml` |
| Education | 5 | Your degree level vs the one the job names |

Zero matching skills and zero title relevance caps a job at 15. Bands: strong 75+, good 60–74, fair 50–59,
below 50. Years of experience come only from dates in your work sections: age, date of birth, school and
degree years never count. When the backend is offline the engine shows its basic rule score and marks it
as basic; those jobs are rescored when the backend is back, and all jobs are rescored when your resume changes.

**AI review.** When you open a job you can ask for a second opinion: the AI (Claude or Gemini, whichever key
you set) returns a score, what fits, what's missing and a verdict (Apply, Maybe, Skip). It may only cite facts
from your resume. Reviews are cached per job and resume, and tailoring returns one too, so it costs no extra call.

The resume check's ATS number is a separate **resume quality** score (formatting and keywords), not fit to a job.

## Roadmap

- [x] Glass redesign of the home page and job feed, with fit filters
- [x] Truth guard before rendering, covering the summary, skills and cover letter
- [x] One explainable fit score in the job feed, plus an on-demand AI review
- [x] Security baseline: local-only engine, rate-limited auth, secret scanning, CodeQL
- [ ] Tailoring v2: map each job requirement to evidence in your resume and review changes bullet by bullet
- [ ] Run the AI locally (Ollama) so your resume never leaves your machine
- [ ] Demo mode with sample data, no API keys needed
- [ ] New design for the tracker, resume studio and resume check

Ideas and bug reports are welcome in [issues](https://github.com/ArpitThakur7/Job-Prediction/issues).

## Development

```bash
python -m pytest tests                # Python: API, fit score, security
node --test tests/salvo/*.mjs         # engine: scoring, truth guard, request guard, API
cd frontend && npx tsc --noEmit && cd ..   # frontend type check
pre-commit install                    # ruff, mypy, gitleaks secret scanning on every commit
```

CI runs all of the above plus CodeQL, `pip-audit`, `npm audit` and gitleaks. Read
[CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and [SECURITY.md](SECURITY.md) to report a
vulnerability privately.

## License

MIT. See [LICENSE](LICENSE).

<div align="center"><sub>Built by <strong>Arpit Thakur</strong></sub></div>
