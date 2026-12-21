# Fletch: city redesign, honest scoring, resume-based tailoring

Date: 2026-12-17. Branch: `redesign/paper-and-ink` (previous work saved as commit `7e26b39`).

## Why

Fletch finds open jobs (mostly India), scores how well the user fits each one, tracks applications and tailors a resume per job. The owner wants three things:

1. **Scores you can trust.** Today a 22-year-old fresher is read as having 4 years of experience, because degree and school dates are counted as work. The "ML" score is a fallback formula (the XGBoost model file and training data are not on this machine), and when the backend is down the engine assumes every user knows React, Node, TypeScript, Python and Next.js.
2. **Tailoring from the user's own resume.** Tailoring reads `data/resume/resume.md`, which does not exist; the resume the user uploads on the site is never used.
3. **A site that looks hand-made and 3D, not AI-generated**, built around the "city of jobs" concept the owner picked from mockups.

## Goals

- One scoring method, used on every page, based on the user's own resume, with a visible breakdown per job.
- An AI second opinion on a job when the user opens it or tailors for it.
- Experience counted from work dates only. Age, date of birth, school and degree years never count.
- Tailoring uses the resume the user uploaded or edited on the site, and never invents facts (existing truth guard stays).
- The whole site restyled in the city design; the landing page as in mockup `landing-city-v2.html`.
- Every page and feature tested in the browser and working.

## Non-goals

- No new trained ML model. The XGBoost model is removed, not replaced.
- No dark theme in this pass (one light theme). The paper/ink theme switch goes away.
- No change to the job scanners/providers, auth, Kafka or Spark beyond what removing the model requires.

## Anti-goals (would make this a failure even if it works)

- Different scores for the same job on different pages.
- A score that can't explain itself.
- The AI review or tailoring stating skills or experience the resume does not contain.
- Generic "AI template" look: ALL-CAPS eyebrow labels, middle-dot meta strings, identical rounded card grids, arrows on every button, constant decorative motion.

## Constraints

- **Single user (owner's answer).** Fletch is for one person: one master resume, one set of scores, one review cache. Only a signed-in user may replace the master resume; guest uploads can be parsed and previewed but never overwrite it.

- Next.js 16 in `frontend/` has breaking changes vs. older versions: read `frontend/node_modules/next/dist/docs/` before writing Next code (per `frontend/AGENTS.md`).
- Stack stays: Next.js + Tailwind 4 + Three.js/R3F/drei (frontend), Node engine "Fletch" in `engine/` (scanning, jobs, tracker, tailoring), FastAPI backend in `backend/` (auth, resume upload/parse, analyzer, coach).
- Magic UI is set up via `frontend/components.json` (registry `@magicui`), Motion (`motion`) is installed, PixelFX lives in `frontend/src/lib/pixelfx/`.
- AI provider for review: whichever the engine already uses for tailoring (`engine/lib/claude.mjs` or `gemini.mjs`, chosen by which API key is set). Gemini free tier allows about 20 requests a day, so AI calls must be on demand and cached, never per scan.
- Accessibility: WCAG 2.1 AA, reduced motion respected, keyboard reachable 3D content (via the list beside it).

## Approaches considered (scoring)

| | How | Trade-off |
|---|---|---|
| A. Rules only | One explainable 0–100 scorer for every job | Free, instant, consistent; only matches words, misses meaning |
| B. AI judge only | LLM scores every job | Best understanding; slow, API cost per job per scan, free tier runs out |
| **C. Rules + AI review (chosen)** | Rules rank every job; AI reviews one job on demand (open or tailor), cached | Understanding where it matters, near-zero cost; two numbers to present clearly |

Picked by the owner: **C**.

Redesign direction: eleven directions were mocked; the owner picked the **growing city** (live 3D isometric city, towers = jobs, height = score). Mockups: `.superpowers/brainstorm/491-1797515466/content/landing-city-v2.html` (final), earlier versions alongside it.

## Design

### 1. Experience reader (Python)

- One function, `backend/services/experience.py: extract_experience_years(text) -> float`, replacing the two diverging copies in `backend/services/pdf_parser.py` and `ml/feature_engineering.py` (both call sites and `nlp_extractor.py` import the new one).
- Rules, in order:
  1. Explicit statements ("3+ years of experience", "experience: 2 years") win.
  2. Otherwise sum date ranges **only inside work sections** (headings like Experience, Work Experience, Employment, Internships, Professional Experience) — never Education, Academic, Qualifications, Personal Details.
  3. Ranges support years, month-year ("Jun 2024 – Aug 2024", "06/2024 - present"), and present/current/now; overlapping ranges are merged before summing; months count (6 months = 0.5).
  4. Age, DOB, "aged 21", "22 yrs" in personal details never count.
  5. Result clamped 0–45, rounded to one decimal.
- "Current date" comes from the clock, not a hard-coded 2026.
- Unit tests with the cases already found: fresher age 22 + B.Tech 2019–2023 → 0; "10th 2015–16, 12th 2016–18, B.Tech 2018–22, TCS 2022–present" → years since 2022 only; "3+ years of experience… Age: 27" → 3; internship Jun–Aug 2024 → 0.2; DOB line → ignored.
- Also fix `backend/routes/resume.py`: Kafka event sends `len(structured.experience)` as years; send the real years.

### 2. Fit score (rules), one implementation

- Lives in the backend: `backend/services/fit_scorer.py: score_fit(resume_text, job) -> {score, parts, missing_skills, matched_skills}`. Resume parsing (skills, experience, education, location) is cached by resume text hash.
- Parts and weights (sum 100): skills 40 (must-have skills from the job text count double vs. nice-to-have; whole-word matching with aliases via `ml/skills.py`), experience fit 20 (resume years vs. required years from the job text, else from title seniority via `estimate_min_experience_from_title`), role and seniority fit 15 (title relevance; a fresher vs. a senior/lead role caps this part), meaning similarity 15 (`ml/semantic.py` MiniLM, TF-IDF fallback is removed with the model files, so MiniLM only; if MiniLM can't load, this part is skipped and the score is rescaled over the remaining 85), location 5 (matches `config/profile.yaml` preferences; remote counts as match), education 5.
- Out-of-domain gate stays: zero skill overlap and zero title relevance caps at 15.
- API: existing `POST /match/score-job` returns the new shape (keeps the URL so the engine call site stays). Backend analyzer/matcher pages use `score_fit` too.
- Engine (`engine/lib/scoring.mjs`): the job's score = backend fit score, sending the master resume text (see §4). If the backend is unreachable, use the engine's existing rule score (`filter.mjs` 0–5 scaled) and mark the job `scoreSource: "basic"` so the UI can say "basic score, backend offline". Delete `heuristicMlScore` and its hard-coded skills, and the 60/40 blend. `frontend/src/lib/jobScore.ts` reads the single score.
- Score bands (shared everywhere, also the city colours): Strong 75+, Good 60–74, Fair 50–59, Below 50.
- **Rescoring (builder's call, settled):** each saved job stores the resume hash it was scored against. When the master resume changes (`PUT /api/resume`), the engine rescores every saved job in the background (batched calls to the backend) and updates the stored score in `engine/data/pipeline*.json` and the tracker sheet. Jobs with `scoreSource: "basic"` are rescored the same way the next time the backend is reachable (checked on engine health poll). While a rescore runs, the UI shows "Updating scores for your new resume".
- **Other match numbers (builder's call, settled):** every "match" number on every page is `score_fit` against the master resume, including Resume studio's "Overall Match" and Resume check (`/analyzer`); `/analyzer`'s hard-coded 78–83% calibration goes. `ats_scorer.py` stays only as a separately labelled **resume quality** score (formatting and keywords, not fit to a job), with its own experience maths replaced by the shared reader and its model blend removed. The backend reads jobs from `engine/data/pipeline*.json` (it currently looks in the repo-root `data/`, which is empty).
- MiniLM was verified to load on this machine (Power BI dashboards vs. "data visualisation" = 0.52 similarity).

### 3. AI review (on demand)

- Engine endpoint `POST /api/jobs/:url/review` → `{score, fits[], gaps[], verdict, reviewedAt}`; verdict is one of Apply / Maybe / Skip. Prompt: resume text + job text; must only cite facts present in the resume (reuse the truth-guard approach in `engine/lib/truth-guard.mjs`).
- Cached on disk under `data/generated/reviews/` keyed by (job url, resume text hash): a resume edit invalidates it.
- Triggered when the user opens a job's detail page (if no cached review, show a "Get AI review" button rather than auto-calling, to respect free-tier limits) and automatically as part of tailoring: the tailoring prompt also returns the review, saved to the same cache, so tailoring costs no extra call.
- UI shows the rule score as the main number and the AI review as a labelled second opinion with its reasons; if they differ by 20+ points, say so plainly.

### 4. One resume source; tailoring from it

- The master resume is the engine's `data/resume/resume.md` (already editable in Resume studio via `GET/PUT /api/resume`).
- Uploading a PDF on the site (backend parse) offers "Use as my resume": the parsed text is converted to Markdown (contact, summary, experience, projects, education, skills sections) and written through the engine's `PUT /api/resume`. If no master resume exists yet, it is written without asking. The user can edit it in Resume studio afterwards.
- Tailoring (`engine/tailor.mjs`) keeps reading `resume.md`; when it's missing it returns a clear error that the UI turns into "Upload your resume first" with a link, not a 500.
- `config/portfolio.yaml` stays optional: if missing, tailoring proceeds with an empty project list.

### 5. Remove the ML model

- Delete: model loading in `backend/services/matcher.py` (`_get_xgb_scorer`, `ml.predict` usage), `ml/predict.py`, `ml/train.py`, `ml/tune*.py`, `ml/evaluate.py`, `ml/compare_*.py`, `ml/explain.py`, `ml/registry.py`, `ml/retrain_with_feedback.py`, `ml/plot_learning_curve.py`, `ml/eda.py`, `ml/plots/`, `ml/model/`, `scripts/prepare_dataset.py`, the `xgboost` requirement, and tests that only cover these.
- Keep and reuse: `ml/skills.py`, `ml/semantic.py`, `ml/text_utils.py`, the parts of `ml/feature_engineering.py` the fit scorer uses (education, title seniority).
- Feedback (save/hide/apply) keeps being recorded; it just doesn't train anything now.
- README: replace "The prediction model" section with how the fit score and AI review work.

### 6. Visual design (whole site)

- Palette: plan paper `#E9F1F7` (page), ink `#13263A` (text), muted `#46607A`, rule `#C9D6E2`; score bands: strong `#4C7DFF` (text use `#2F5BE0` for contrast), good `#6FD3A6`, fair `#FFB547`, below `#B7C6D6`. No other accent colours.
- Type: Big Shoulders Display (headings, scores; from Chicago civic signage) and Public Sans (body, UI). Load with `next/font/google`.
- Components: rounded white panels only where content is a distinct object; directories and lists use rules, not card grids. No ALL-CAPS eyebrows, no middle-dot meta strings, no arrows appended to buttons.
- Motion: Motion (`motion/react`) for page and panel transitions and list enter/exit; button press scale 0.97; durations ≤ 300 ms except modals/drawers; hover effects gated by `(hover:hover) and (pointer:fine)`; `prefers-reduced-motion` removes movement.
- PixelFX: only reward moments — a burst when a job scores 75+ for the first time in the feed, and when a tracker card moves to Applied (the tracker already has PixelFX wired; restyle it to the palette).
- Magic UI: Marquee for the "Just scanned" strip, Number Ticker for score reveals; others only if they fit the rules above.
- 3D: the city (Three.js via R3F) on the landing page, loaded lazily with a static poster first; renders only while moving and while on screen. A small city preview on the home dashboard. Existing 3D pieces that don't fit (topology background, constellation, score orb) are removed or restyled to the city palette if a page still needs them.
- Navigation: keep the current groups and routes (`frontend/src/components/LayoutShell.tsx`), restyled.

### 7. Landing page

**Routing (owner's answer):** `/` shows the city landing page to signed-out visitors, full width with its own top bar and outside the sidebar shell (`LayoutShell.tsx` skips its chrome for this case). Signed in, `/` shows the dashboard inside the sidebar shell, with a smaller live city of the user's real jobs at the top (same city component, compact size). No new routes.

As `landing-city-v2.html`: nav; hero "Walk the city of jobs" with live city, map key and "Tallest towers today" list (real top jobs; each item focuses its tower); "Just scanned" strip (real jobs, pausable); three-stop route (Upload, Scan and score, Tailor and apply); "Where to go next" directory; closing panel; footer. Copy as in the mockup. When the user has no resume or no scanned jobs yet, the city shows a demo city clearly labelled as an example, and the list is replaced by "Upload your resume to build your city".

### 8. Pages to restyle and test

`/`, `/jobs`, `/jobs/[id]`, `/jobs/detail`, `/applications`, `/resume`, `/analyzer`, `/parser`, `/coach`, `/account`, `/settings`, `/settings/fletch`, `/job-board`. Each gets: restyle, the skill passes below, and a browser test of its main actions with the engine and backend running.

### 9. Quality passes per page

unslop (copy), frontend-design, emil-design-eng, design:accessibility-review, animation-performance, break-ui (worst-case data), fix-layout-shift.

## Order

1. Experience reader + fit scorer + model removal (backend, engine scoring).
2. AI review + one resume source + tailoring fix (engine, frontend upload flow).
3. Design tokens, fonts, shell/nav, landing page.
4. Remaining pages restyled.
5. Browser test of every page and action; fix what breaks.

Steps 1 and 2 touch backend/engine; 3 and 4 touch the frontend; they can run in parallel sessions once §2's API shape (score response, review response) is fixed.

## Left to the builder

- Exact Markdown layout of the converted resume, as long as tailoring parses it.
- How title relevance is computed, within the 15-point part.
- Component structure in the frontend, file names beyond those named here.
- Which existing 3D components to delete vs. restyle.
