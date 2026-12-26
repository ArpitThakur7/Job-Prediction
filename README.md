<div align="center">

# 🏹 Fletch

**Every job scored against your resume. Every application made for its target.**

Fletch scans public job boards around the world, ranks each posting by how well it fits your resume,
and writes a resume tailored to that one job, using only facts from your own master resume.

[![CI](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/ci.yml/badge.svg)](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/ci.yml)
[![CodeQL](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/codeql.yml/badge.svg)](https://github.com/ArpitThakur7/Job-Prediction/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-GitHub_Pages-2ea44f)](https://arpitthakur7.github.io/Job-Prediction/)

[Live demo](https://arpitthakur7.github.io/Job-Prediction/) · [Screenshots](#screenshots) · [Quickstart](#quickstart) · [Job sources](#job-sources) · [Filters](#filters) · [How scoring works](#how-scoring-works) · [Security](SECURITY.md)

<sub>Formerly <em>Job Prediction</em>. Its job engine started from <a href="https://github.com/adityamittal-dot/salvo-oss">salvo-oss</a> by Aditya Mittal (MIT).</sub>

<img src="docs/screenshots/demo.gif" width="900" alt="Fletch: the home page turns scored jobs into a city of towers; the job feed lists 13,650 jobs by fit; filters narrow them; a job opens with its score broken down" />

</div>

## What it does

- **Scans first, asks nothing.** Press **Scan job boards** and the scan starts. There's no preferences form:
  every posting from the last 21 days is kept (about 13,000 in a full scan), and you narrow them down afterwards.
- **Finds jobs worldwide without logins.** 18 sources: company job systems (Greenhouse, Lever, Ashby,
  SmartRecruiters, Recruitee, Workable, Workday), remote boards (We Work Remotely, Himalayas, Jobicy,
  RemoteOK, Remotive), Europe (Arbeitnow), India (Unstop), Hacker News "Who's hiring", SimplifyJobs, and
  optionally Adzuna and Jooble. See [Job sources](#job-sources).
- **Filters after the scan.** Search, location, minimum fit, date posted, work mode, job type, level,
  topic, company, words to hide, and job board. The engine does the filtering, so 13,000 jobs stay fast.
- **Scores every posting against your resume.** One 0–100 fit score with a visible breakdown (skills,
  experience, role, location, education), plus an AI review of a job when you ask for one.
- **Tailors a resume per job, without inventing anything.** An LLM rewrites your resume for one posting in
  the IIT Bombay format. A truth guard then removes any employer, project, skill or number that isn't in your
  master resume or project bank, *before* the PDF is made. The cover letter gets the same check.
- **Prepares applications, never sends them.** It opens Greenhouse, Lever and Ashby forms in browser tabs with
  your resume attached and the questions answered. You check each one and click Submit. See [Applying](#applying).
- **Tracks your applications.** Strong and good matches from each scan go to the tracker; statuses and notes
  live in `applications.xlsx`, and new scans merge in without overwriting what you wrote.
- **Keeps your data on your machine.** Everything runs locally. The engine only answers your own frontend.

## Screenshots

![Fletch home: every scanned job is a tower, the taller the better the fit, with today's tallest listed](docs/screenshots/01_home.png)

| Job feed | Filters |
|---|---|
| ![Job feed: 13,650 jobs sorted by fit score](docs/screenshots/02_job_feed.png) | ![Filters for date posted, work mode, job type, level, topic, company and hidden words, shown as removable chips](docs/screenshots/03_filters.png) |
| **A job with its score broken down** | **Resume check** |
| ![Job details: fit score 100 split into skills, experience, role, location and education](docs/screenshots/04_job_preview.png) | ![Resume check: upload a PDF or try a sample profile](docs/screenshots/05_resume_check.png) |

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
cp engine/config/portfolio.example.yaml engine/config/portfolio.yaml   # your project bank
cp data/resume/resume.example.md data/resume/resume.md                 # your master resume
mkdir -p engine/data/resume && cp data/resume/resume.md engine/data/resume/resume.md
# Optional: preferred locations for the location part of the score
cp engine/config/profile.example.yaml engine/config/profile.yaml

# 2. Install
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
npm --prefix engine install
npm --prefix frontend install
```

> [!IMPORTANT]
> **Replace the example resume with your own.** Scoring and tailoring read `engine/data/resume/resume.md`.

Then start the three parts. On Windows, `run.bat` does all of this, and `stop.bat` stops it.

```bash
uvicorn backend.main:app --port 8000      # backend API      → http://127.0.0.1:8000/docs
npm --prefix engine start                 # Fletch engine     → http://127.0.0.1:4173
npm --prefix frontend run dev             # Fletch           → http://localhost:3000
```

Open the app and press **Scan job boards**. A full scan takes about five minutes, then the feed fills with scored jobs.

**Docker:** `docker compose up --build` starts the API, frontend, MongoDB, Redis and Kafka.
Personal files in `data/` are excluded from the image.

## Job sources

Every source is a file in `engine/providers/` and every board is an entry in
[`engine/config/boards.yaml`](engine/config/boards.yaml): 11 job boards and 149 company career sites today.

| Kind | Sources | Key needed |
|---|---|---|
| Company job systems | Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Workable, Workday | No |
| Remote boards | We Work Remotely, Himalayas, Jobicy, RemoteOK, Remotive | No |
| Regional | Arbeitnow (Europe), Unstop (India internships) | No |
| Community lists | Hacker News "Who's hiring", SimplifyJobs internships and new grad | No |
| Worldwide search | Adzuna (~20 countries), Jooble (60+ countries) | Free key in `engine/.env` |

To add a company, put its careers page link in `boards.yaml`; Fletch works out which job system it uses.
`npm --prefix engine run verify` checks every entry and lists the dead ones.
Many Workday sites put a bot check in front of scripted requests; Fletch skips those instead of getting
around the check. [docs/job-portals.md](docs/job-portals.md) lists the sources considered, and
[docs/ADDING_A_PROVIDER.md](docs/ADDING_A_PROVIDER.md) shows how to add one.

## Filters

A scan keeps everything, so the job feed is where you narrow it down:

| Filter | What it matches |
|---|---|
| Search | Title, company, location and job text |
| Location | Whole words in the location (India never matches Indianapolis), with quick picks; "United States" and "United Kingdom" also match US and UK |
| Minimum fit | Fit score, with a histogram of how many jobs sit at each score |
| Date posted | Past 24 hours, 3 days, week or 2 weeks |
| Work mode | Remote, hybrid or on-site |
| Job type | Full-time, internship, contract or part-time |
| Level | Early career or senior |
| Topic | Python and AI, frontend, backend, data, cloud and DevOps |
| Company | Part of the company name |
| Hide titles with | Comma-separated words, such as `sales, manager` |
| Job board | Which source a job came from, with counts |

Saved jobs have their own view, and jobs you dismiss stay hidden. Work mode and job type are read from the
title and location, since few boards send them as fields.

## How it works

```mermaid
flowchart LR
    you([You]) --> web["<b>Fletch web app</b><br/>Next.js 16 · React 19<br/>:3000"]
    web -- "scan · filter · tailor · track" --> fletch
    web -- "resume check · accounts" --> api
    subgraph fletch ["Fletch engine · Node · :4173"]
        boards["18 providers<br/>160 boards"] --> feed[("pipeline.json<br/>every fresh job")]
        feed --> search["Job search<br/>filters · sort · pages"]
        review["AI review<br/>(on demand, cached)"]
        tailor["Tailoring"] --> guard["Truth guard<br/>(before render)"]
        xlsx[("applications.xlsx")]
    end
    subgraph api ["Backend · FastAPI · :8000"]
        score["POST /match/score-jobs<br/>rule-based fit score"]
    end
    boards -- "job text" --> score
    score -- "fit score + parts" --> feed
    api --- db[("MongoDB · Redis")]
```

| Folder | What's in it |
|---|---|
| `frontend/` | The web app: home, job feed and filters, resume studio, resume check, tracker |
| `engine/` | Fletch: job sources, job search, scoring, tailoring, truth guard, tracker |
| `backend/` | API: fit score, resume parsing, resume quality (ATS) check, auth |
| `ml/` | Rule-based helpers: skill matching, education and seniority (no ML model) |
| `scripts/` | Data ingestion and database seeding |
| `tests/` | Python tests (`tests/unit`, `tests/integration`) and engine tests (`tests/fletch`) |
| `docs/` | Architecture, decisions, job sources, how to add a job board, archived history |

## How scoring works

Every job gets one fit score from 0 to 100, computed by rules (no ML model) in the backend (`backend/services/fit_scorer.py`)
against your master resume (`engine/data/resume/resume.md`). The same number is used on every page, and
each part is shown so the score can explain itself.

| Part | Points | How |
|---|---|---|
| Skills | 45 | Job skills found in your resume (whole-word, with aliases). Must-have skills count double; skills under a "nice to have" heading count once |
| Experience | 25 | Your years vs the years the job asks for (or its title's seniority). A shortfall of 4+ years scores 0 |
| Role | 20 | How much of the job title your resume covers. A fresher applying to a senior or lead role gets at most 4 |
| Location | 5 | Remote, or a match with `location.allow` in `engine/config/profile.yaml` |
| Education | 5 | Your degree level vs the one the job names |

Zero matching skills and zero title relevance caps a job at 15. Bands: strong 75+, good 60–74, fair 50–59,
below 50. Years of experience come only from dates in your work sections: age, date of birth, school and
degree years never count. When the backend is offline the engine shows a basic rule score and marks it
as basic; those jobs are rescored when the backend is back, and all jobs are rescored when your resume changes.

**AI review.** When you open a job you can ask for a second opinion: the AI (Claude or Gemini, whichever key
you set) returns a score, what fits, what's missing and a verdict (Apply, Maybe, Skip). It may only cite facts
from your resume. Reviews are cached per job and resume, and tailoring returns one too, so it costs no extra call.

The resume check's ATS number is a separate **resume quality** score (formatting and keywords), not fit to a job.

## Applying

1. Start Fletch with `run.bat`, open the job feed and click **Auto-apply**. Set the lowest score, where you can
   work, and whether you want a new resume for each job or your own PDF as it is.
2. Click **Prepare**. Fletch reads each full post again, drops closed ones and ones that ask for experience, and
   scores the rest on the whole text.
3. If "Claude Code or Antigravity" writes for you, double-click `apply.bat` (Claude Code), or open this folder in
   Antigravity or another coding agent and type `prepare my applications`. The rules it follows are in `AGENTS.md`.
   With an AI key in `engine/.env`, or with your own PDF, skip this step.
4. Answer what only you can: every multiple-choice question, and written ones about visa, pay, notice period and
   the like. Drafts show as suggestions. Answers about you are saved in `engine/config/answers.yaml` and reused only
   for the same question.
5. Each form opens filled in its own tab. Read the answers, finish what's left, and click Submit yourself.

For Naukri, LinkedIn, Indeed, Instahyre and Hirist, use the `/job-hunt` skill in a Claude Code session with Claude in
Chrome. It shortlists jobs, and for the ones you approve it fills the application in your own browser and stops at
the last button. The **Job Hunt** page shows its tracker.

## Roadmap

- [x] One explainable fit score in the job feed, plus an on-demand AI review
- [x] Truth guard before rendering, covering the summary, skills and cover letter
- [x] Tailored resumes in the IIT Bombay format
- [x] 18 job sources across company job systems, remote boards and worldwide search
- [x] Applications prepared by Claude Code, Antigravity or an AI key, with the last click left to you
- [x] Scan first, filter after: no preferences form, filters that run in the engine
- [x] Security baseline: local-only engine, rate-limited auth, secret scanning, CodeQL
- [ ] Tailoring v2: map each job requirement to evidence in your resume and review changes bullet by bullet
- [ ] Run the AI locally (Ollama) so your resume never leaves your machine
- [ ] Demo mode with sample data, no API keys needed
- [ ] New design for the tracker, resume check and job post reader

Ideas and bug reports are welcome in [issues](https://github.com/ArpitThakur7/Job-Prediction/issues).

## Development

```bash
python -m pytest tests                # Python: API, fit score, security
node --test tests/fletch/*.mjs         # engine: sources, job search, scoring, truth guard, API
cd frontend && npx tsc --noEmit && cd ..   # frontend type check
pre-commit install                    # ruff, mypy, gitleaks secret scanning on every commit
```

CI runs all of the above plus CodeQL, `pip-audit`, `npm audit` and gitleaks. Read
[CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and [SECURITY.md](SECURITY.md) to report a
vulnerability privately.

## License

MIT. See [LICENSE](LICENSE).

<div align="center"><sub>Built by <strong>Arpit Thakur</strong></sub></div>
