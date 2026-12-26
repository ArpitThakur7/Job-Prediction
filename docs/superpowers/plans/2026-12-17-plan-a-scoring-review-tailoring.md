# Plan A: Fit scoring, AI review and resume-based tailoring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the missing XGBoost model with one explainable rules-based fit score (used on every page), add an on-demand AI review, count experience from work dates only, and make tailoring use the master resume the user uploads.

**Architecture:** The backend (FastAPI, Python) owns resume parsing and the fit score (`backend/services/fit_scorer.py`), reading the master resume and job files from the engine's data folder. The engine (Node "Fletch", `engine/`) owns jobs, rescoring, the AI review and tailoring; it calls the backend to score and falls back to its own rule score when the backend is down. Frontend changes are in Plan B.

**Tech Stack:** Python 3.13, FastAPI, pytest; Node ESM, `node --test`; sentence-transformers MiniLM (`ml/semantic.py`).

**Spec:** `docs/superpowers/specs/2026-12-17-city-redesign-scoring-tailoring-design.md`

## Global Constraints

- Single user: one master resume at `engine/data/resume/resume.md` (engine `ROOT` is `engine/`).
- Fit score parts and maximum points: skills 40, experience 20, role 15, meaning 15, location 5, education 5 (total 100).
- Score bands: `strong` ≥ 75, `good` 60–74, `fair` 50–59, `below` < 50.
- Out-of-domain gate: zero skill overlap and zero title relevance → score capped at 15.
- If MiniLM is unavailable, the meaning part is skipped and the other parts are rescaled from 85 to 100.
- Experience: work-section dates only; age, DOB, school and degree years never count; clamp 0–45; one decimal; current date from the clock.
- AI calls are on demand only (never during a scan) and cached by (job url, resume hash).
- AI review and tailoring may only state facts present in the master resume.
- The engine's job score field stays named `combinedScore` (0–100) so existing readers keep working; it now holds the fit score or the basic score. New field `scoreSource: "fit" | "basic"`.
- Python commands run from the repo root with `python` (not `python3`). Engine tests: `cd engine && npm test`.

## Review Focus

1. **Resume with no section headings** (plain text, one block): experience falls back to explicit statements only and returns 0 rather than counting every year in the text → test in Task 1.
2. **Job with an empty description** (title only, common in scraped feeds): fit score still computes from the title (role, required years from title seniority), never errors, and lists no missing skills → test in Task 3.
3. **No master resume yet**: `/match/score-job` returns 409 with code `RESUME_MISSING`; the engine marks jobs `scoreSource: "basic"`; tailoring and review return 409 `RESUME_MISSING`, not 500 → tests in Tasks 4, 7, 8.
4. **No `engine/config/profile.yaml`** (true on this machine today): a scan request returns 409 `PROFILE_MISSING` with a message pointing to settings, and location scoring treats preferences as empty (location part neutral, 2.5 points) → tests in Tasks 3 and 6.
5. **Resume edited twice quickly**: a second `PUT /api/resume` during a rescore restarts it with the newest resume hash; no job ends up scored against the older resume → test in Task 6.

---

### Task 1: Shared experience reader

**Files:**
- Create: `backend/services/experience.py`
- Modify: `backend/services/pdf_parser.py` (delete its `extract_experience_years`, import the new one), `backend/services/nlp_extractor.py`, `ml/feature_engineering.py` (delete its `extract_experience_years`, re-export from `backend.services.experience` so existing imports work), `backend/services/ats_scorer.py` (`_extract_years_from_date_range` callers use the new reader), `backend/routes/resume.py:132` (Kafka event)
- Test: `tests/unit/test_experience.py`

**Interfaces:**
- Produces: `extract_experience_years(text: str, today: datetime.date | None = None) -> float`

- [ ] **Step 1: Write the failing tests** in `tests/unit/test_experience.py`, with `today=date(2026, 12, 17)`:

```python
def test_fresher_degree_years_do_not_count():
    t = "Name: Rahul\nAge: 22\nEducation\nB.Tech CSE 2019 - 2023\nSkills\nPython"
    assert extract_experience_years(t, today=D) == 0.0

def test_school_and_college_ignored_job_counted():
    t = "Education\n10th 2015-2016\n12th 2016-2018\nB.Tech 2018-2022\nExperience\nTCS, Engineer, Jul 2022 - Present"
    assert extract_experience_years(t, today=D) == 4.5  # Jul 2022..Dec 2026 inclusive = 54 months

def test_explicit_statement_wins_and_age_ignored():
    assert extract_experience_years("Software Engineer with 3+ years of experience in React. Age: 27", today=D) == 3.0

def test_internship_months():
    t = "Internships\nData Intern, Jun 2024 - Aug 2024"
    assert extract_experience_years(t, today=D) == 0.3  # 3 months = 0.25, rounded half-up

def test_overlapping_jobs_merged():
    t = "Work Experience\nA Corp Jan 2021 - Dec 2022\nB Corp (part-time) Jan 2022 - Dec 2023"
    assert extract_experience_years(t, today=D) == 3.0

def test_dob_and_aged_ignored():
    t = "Personal Details\nDOB: 14/03/2001\naged 21 years\n22 yrs"
    assert extract_experience_years(t, today=D) == 0.0

def test_no_headings_uses_explicit_only():
    assert extract_experience_years("Rahul 2019 2023 python developer 2020-2024", today=D) == 0.0
```

- [ ] **Step 2: Run** `python -m pytest tests/unit/test_experience.py -v` → FAIL (module not found).

- [ ] **Step 3: Implement** `extract_experience_years` in `backend/services/experience.py`:
  1. Strip age/DOB phrases (`age`, `aged`, `dob`, `date of birth`, `born`, `N years old`, `N yrs` on a personal-details line).
  2. Explicit statement regex (`N(+) years (of) (work|professional|relevant) experience`, `experience: N years`) → return max match within 0–45.
  3. Split text into sections by heading lines; work headings: `experience`, `work experience`, `professional experience`, `employment`, `employment history`, `internships`, `internship`, `work history`. Only ranges inside work sections count.
  4. Parse ranges: `YYYY`, `Mon YYYY`, `Month YYYY`, `MM/YYYY`; end may be `present|current|now|till date`. Year-only start = January, year-only end = December; present = the current month. Convert to month intervals counting both the start and end month, merge overlaps, sum months, divide by 12, round half-up to 1 decimal (`Decimal.quantize(..., ROUND_HALF_UP)`), clamp 0–45.
  5. No work section and no explicit statement → 0.0.

- [ ] **Step 4: Run** the tests → PASS. Then point the old call sites at it and run `python -m pytest tests/unit -q` → existing tests pass (update any assertion that encoded the old bug, e.g. degree years counted, and say so in the commit message).

- [ ] **Step 5: Fix the Kafka event** in `backend/routes/resume.py`: `experience_years=extract_experience_years(extracted["raw_text"])` instead of `len(structured.experience)`.

- [ ] **Step 6: Commit** `fix(backend): count experience from work dates only, never age or degree years`.

---

### Task 2: Backend reads the engine's data folder

**Files:**
- Modify: `backend/config.py` (`Settings`), `backend/services/matcher.py` (`_master_resume`, live pipeline loader ~L298), `backend/routes/dashboard.py` (~L25)
- Test: `tests/unit/test_engine_paths.py`

**Interfaces:**
- Produces: `Settings.engine_dir: Path` (env `ENGINE_DIR`, default `<repo>/engine`); `engine_data_dir() -> Path` = `engine_dir / "data"`; `master_resume_path() -> Path` = `engine_data_dir() / "resume" / "resume.md"`; `engine_profile_path() -> Path` = `engine_dir / "config" / "profile.yaml"` (all in `backend/config.py`).

- [ ] **Step 1: Failing test:** with `ENGINE_DIR` set to a tmp dir containing `data/pipeline.json` (`{"jobs":[{"url":"u1","title":"Data Analyst","company":"Z"}]}`) and `data/resume/resume.md`, assert the matcher's live-job loader returns one job with url `u1`, and `_master_resume()` is not None.
- [ ] **Step 2: Run** `python -m pytest tests/unit/test_engine_paths.py -v` → FAIL (loader reads repo-root `data/`).
- [ ] **Step 3: Implement** the four helpers and replace every hard-coded `root / "data" / ...` for pipeline and resume with them (grep `"pipeline.json"` and `"resume.md"` under `backend/`).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `fix(backend): read jobs and master resume from engine/data`.

---

### Task 3: Fit scorer

**Files:**
- Create: `backend/services/fit_scorer.py`
- Test: `tests/unit/test_fit_scorer.py`

**Interfaces:**
- Consumes: `extract_experience_years` (Task 1); `engine_profile_path` (Task 2); `ml.skills.extract_skills(text) -> list[str]`, `ml.skills.canonical_skill_set(skills) -> set[str]`; `ml.semantic.minilm_similarity(a, b) -> float | None`; `ml.feature_engineering.estimate_min_experience_from_title(title) -> float`, `extract_education(text) -> str`.
- Produces:
  - `score_fit(resume_text: str, job: dict, location_prefs: list[str] | None = None) -> dict` returning `{"score": int, "band": "strong"|"good"|"fair"|"below", "parts": {name: {"points": float, "max": int}}, "matched_skills": list[str], "missing_skills": list[str], "resume_years": float, "required_years": float, "meaning_skipped": bool}`, where part names are `skills, experience, role, meaning, location, education`. `job` keys: `title`, `description`, `company`, `location`, `required_skills` (all optional except `title`).
  - `band_for(score: int) -> str`
  - `load_location_prefs() -> list[str]` (reads `location.allow` from `engine_profile_path()`; missing file → `[]`).
  - `resume_hash(text: str) -> str` (sha256 hex, first 16 chars).

- [ ] **Step 1: Failing tests** (monkeypatch `ml.semantic.minilm_similarity` to return fixed values so tests don't load the model):

```python
def test_parts_and_weights_sum_to_100():
    r = score_fit(RESUME_DA, JOB_DA, ["india", "remote"])
    assert {k: v["max"] for k, v in r["parts"].items()} == {"skills":40,"experience":20,"role":15,"meaning":15,"location":5,"education":5}
    assert 0 <= r["score"] <= 100 and r["band"] == band_for(r["score"])

def test_must_have_skills_weigh_double():
    # JD: "Requirements: SQL, Python. Nice to have: Tableau". Resume has SQL+Python only vs Tableau only.
    assert score_fit(RES_SQL_PY, JOB_REQ_NICE)["parts"]["skills"]["points"] > score_fit(RES_TABLEAU, JOB_REQ_NICE)["parts"]["skills"]["points"]

def test_out_of_domain_capped():
    assert score_fit(RESUME_DA, {"title": "Shift Manager", "description": "Run the store, cashier duties"})["score"] <= 15

def test_fresher_vs_senior_role_penalised():
    assert score_fit(RESUME_FRESHER, {"title": "Senior Data Engineer", "description": "6+ years"})["parts"]["experience"]["points"] <= 4

def test_meaning_skipped_rescales(monkeypatch):  # minilm returns None
    r = score_fit(RESUME_DA, JOB_DA)
    assert r["meaning_skipped"] is True and r["parts"]["meaning"]["points"] == 0

def test_title_only_job_works():
    r = score_fit(RESUME_DA, {"title": "Data Analyst"})
    assert r["missing_skills"] == [] and r["score"] > 0

def test_no_profile_location_neutral(tmp_path, monkeypatch):  # ENGINE_DIR without config/profile.yaml
    assert load_location_prefs() == []
    assert score_fit(RESUME_DA, JOB_DA, [])["parts"]["location"]["points"] == 2.5

def test_bands():
    assert [band_for(s) for s in (75, 74, 60, 59, 50, 49)] == ["strong","good","good","fair","fair","below"]
```

- [ ] **Step 2: Run** `python -m pytest tests/unit/test_fit_scorer.py -v` → FAIL.
- [ ] **Step 3: Implement.** Approach per part:
  - **skills (40):** job skills = `required_skills` ∪ `extract_skills(description)`. Split description at headings matching `nice to have|preferred|bonus|good to have|plus` → skills after that heading are nice-to-have (weight 1), the rest must-have (weight 2). Points = 40 × matched weight / total weight. No job skills → 20 (neutral).
  - **experience (20):** required = max explicit "N+ years" in description, else `estimate_min_experience_from_title(title)`. gap = required − resume_years; gap ≤ 0 → 20; else 20 × max(0, 1 − gap/4) (a 4+ year shortfall scores 0).
  - **role (15):** 15 × (share of title words, minus stop words, found in the resume's job titles/summary), floored at 0; fresher (resume_years < 1.5) applying to a title containing `senior|lead|principal|staff|architect|head|director|manager` → cap 4.
  - **meaning (15):** 15 × clamp((sim − 0.2) / 0.5, 0, 1); `None` → skipped and rescale the other parts to total 100.
  - **location (5):** remote job or any pref substring in job location → 5; prefs empty or job location empty → 2.5; else 0.
  - **education (5):** 5 if job text names no degree or resume level ≥ named level, 2.5 if one level below, else 0.
  - **gate:** zero matched skills and role points 0 → min(score, 15).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(backend): explainable fit score (skills, experience, role, meaning, location, education)`.

---

### Task 4: Score endpoints use the fit scorer

**Files:**
- Modify: `backend/routes/match.py` (`post_score_job`; add batch route), `backend/services/matcher.py` (`score_job_for_master_resume`, `match_resume_to_jobs` / analyzer path)
- Test: `tests/unit/test_match_routes.py`

**Interfaces:**
- Consumes: `score_fit`, `load_location_prefs`, `resume_hash` (Task 3); `master_resume_path` (Task 2).
- Produces:
  - `POST /match/score-job` body as today (`title, description, company, location, required_skills`) → `200 {"success": true, "data": <score_fit result> + {"resume_hash": str}}`; no master resume → `409 {"detail": {"code": "RESUME_MISSING", "message": "Upload your resume first"}}`.
  - `POST /match/score-jobs` body `{"jobs": [<same job shape + "url": str>]}` (max 500) → `{"success": true, "resume_hash": str, "data": [{"url": str, ...score_fit result}]}`; same 409.
  - Analyzer/matcher endpoints that return a match number use `score_fit` against the master resume and expose it as `fit_score` (0–100) with `parts`.

- [ ] **Step 1: Failing tests** with FastAPI `TestClient` and `ENGINE_DIR` pointing at a tmp engine dir: single route returns `data.score` int and `data.resume_hash` of 16 chars; batch route returns results in request order with urls; no resume → 409 with `code == "RESUME_MISSING"`; 501 jobs → 422.
- [ ] **Step 2: Run** `python -m pytest tests/unit/test_match_routes.py -v` → FAIL.
- [ ] **Step 3: Implement** routes; in `matcher.py` make `score_job_for_master_resume` return `score_fit(...)` and route every other match-number producer through it (grep `match_probability` under `backend/` and `frontend/src` — frontend readers are Plan B's, list them in the commit message).
- [ ] **Step 4: Run** → PASS, then `python -m pytest tests/unit -q`.
- [ ] **Step 5: Commit** `feat(backend): score-job and batch score-jobs return the fit score`.

---

### Task 5: Remove the XGBoost model; ATS becomes "resume quality"

**Files:**
- Delete: `ml/predict.py`, `ml/train.py`, `ml/tune.py`, `ml/tune_threshold.py` (if present), `ml/evaluate.py`, `ml/compare_models.py`, `ml/compare_versions.py`, `ml/explain.py`, `ml/registry.py`, `ml/retrain_with_feedback.py`, `ml/plot_learning_curve.py`, `ml/eda.py`, `ml/plots/`, `ml/model/`, `scripts/prepare_dataset.py`, `tests/unit/test_ml_pipeline.py`, `tests/unit/test_feedback_and_registry.py` (keep any feedback-recording tests by moving them to `tests/unit/test_feedback.py`)
- Modify: `backend/services/matcher.py` (delete `_get_xgb_scorer`, `_predict_pair_score`, registry import at ~L75 → semantic backend is always MiniLM), `backend/services/ats_scorer.py` (remove model blend; rename the returned composite key to `quality_score`, label "Resume quality"), `requirements.txt` (remove `xgboost`), `README.md` ("The prediction model" section → "How scoring works": fit score parts table + AI review), `Makefile` targets that train/evaluate
- Test: `tests/unit/test_ats_scorer.py` (update), whole suite

**Interfaces:**
- Produces: `ats_scorer` result has `quality_score: int` (0–100) and no model fields.

- [ ] **Step 1:** `grep -rn "ml\.predict\|ml\.registry\|xgb\|xgboost\|match_probability" backend ml scripts tests engine Makefile` and list every hit before deleting.
- [ ] **Step 2:** Delete/modify per the list above.
- [ ] **Step 3: Run** `python -m pytest tests -q` → all pass; `python -c "import backend.main"` → no ImportError.
- [ ] **Step 4: Commit** `refactor: remove the XGBoost model; ATS score becomes resume quality`.

---

### Task 6: Engine scoring, rescoring and missing-config errors

**Files:**
- Modify: `engine/lib/scoring.mjs` (rewrite), `engine/server.mjs` (scan scoring ~L190, `handleResume` ~L465, scan start, health), `engine/config/scoring.yaml` (drop `weights`, keep `thresholds`), `engine/lib/store/*` if `mergeScannedJobs` needs the new fields
- Test: `tests/fletch/test_scoring.mjs` (rewrite), `tests/fletch/test_server_api.mjs` (add cases)

**Interfaces:**
- Consumes: backend `POST /match/score-jobs` (Task 4).
- Produces:
  - `scoreJobs(jobs: Job[], profile, { apiBaseUrl }) -> Promise<{ jobs: Job[], resumeHash: string | null }>` — each job gains `combinedScore` (0–100), `scoreSource: "fit" | "basic"`, `scoreParts`, `matchedSkills`, `missingSkills`, `resumeHash`, `verdict` (from `scoring.yaml` thresholds). Backend unreachable or 409 → basic score = `scoreDeterministic(job, profile).relevanceScore`, `scoreSource: "basic"`, no parts.
  - `rescoreSavedJobs({ reason }) -> Promise<void>` updates `data/pipeline.json`, `data/pipeline-india.json` and the tracker store; only one run at a time; a new call while running cancels and restarts with the latest resume.
  - `GET /api/rescore/status` → `{ running: boolean, done: number, total: number, resumeHash: string | null }`.
  - `PUT /api/resume` saves then starts `rescoreSavedJobs({ reason: "resume" })`, responds immediately `{ ok: true, rescoring: true }`.
  - Health poll: if any saved job has `scoreSource: "basic"` and the backend answers, start `rescoreSavedJobs({ reason: "backend-back" })`.
  - Scan with no `config/profile.yaml` → `409 { error: "Set up your job preferences in Settings first", code: "PROFILE_MISSING" }`.
- Deleted: `heuristicMlScore`, `fetchMlPrediction`, `fetchMlPredictionScore`, `scoreJobCombined`.

- [ ] **Step 1: Failing tests** (mock `fetch`): backend OK → `scoreSource "fit"`, `combinedScore` = backend score; backend down → `"basic"` with `combinedScore` = scaled rule score and no hard-coded skills anywhere in `scoring.mjs` (assert the file text does not contain `'react', 'node'`); two `rescoreSavedJobs` calls back-to-back → final stored `resumeHash` is the second resume's; scan with no profile → 409 `PROFILE_MISSING`.
- [ ] **Step 2: Run** `cd engine && npm test` → new tests FAIL.
- [ ] **Step 3: Implement** (batch 100 jobs per backend call; write files atomically: write temp then rename).
- [ ] **Step 4: Run** `cd engine && npm test` → PASS.
- [ ] **Step 5: Commit** `feat(engine): one fit score from the backend, basic fallback, rescoring on resume change`.

---

### Task 7: AI review endpoint and cache

**Files:**
- Create: `engine/lib/review.mjs`, `engine/modes/review-fit.md` (prompt)
- Modify: `engine/server.mjs` (route), `engine/tailor.mjs` (select provider shared via `selectProvider` export)
- Test: `tests/fletch/test_review.mjs`

**Interfaces:**
- Consumes: `selectProvider()` and `provider.generateWithRetry(systemPrompt, untrustedData)`, `extractJson` (existing); `loadTrustedFactBank()` from `engine/lib/truth-guard.mjs`.
- Produces:
  - `reviewJob(job) -> Promise<Review>` where `Review = { score: number (0–100), verdict: "Apply" | "Maybe" | "Skip", fits: string[] (≤5), gaps: string[] (≤5), reviewedAt: string (ISO), resumeHash: string, cached: boolean }`.
  - `getCachedReview(jobUrl, resumeHash) -> Review | null`, `saveReview(jobUrl, review)`; cache files `data/generated/reviews/<sha256(url)[:16]>-<resumeHash>.json`.
  - `GET /api/jobs/:url/review` → cached review or `404 { code: "NO_REVIEW" }` (never calls the AI).
  - `POST /api/jobs/:url/review` → runs or returns cached; no resume → `409 { code: "RESUME_MISSING" }`; no API key → `409 { code: "NO_AI_KEY", error: "Add an Anthropic or Gemini key in Settings" }`.
- Prompt rules (`review-fit.md`): use only facts in the resume; each `fits` item names a resume fact and the job requirement it meets; each `gaps` item names a job requirement the resume lacks; JSON only.

- [ ] **Step 1: Failing tests** (stub provider returning fixed JSON): POST returns review with `cached:false`, second POST `cached:true` without calling the provider; changing the resume text yields a new cache key; a `fits` item containing a skill absent from the resume fact bank is dropped; no resume → 409 `RESUME_MISSING`; no key → 409 `NO_AI_KEY`.
- [ ] **Step 2: Run** `cd engine && npm test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): on-demand AI fit review with per-resume cache`.

---

### Task 8: Tailoring from the master resume, review included

**Files:**
- Modify: `engine/tailor.mjs` (missing resume → typed error; `portfolio.yaml` optional; output includes `review`), `engine/modes/tailor-resume.md` (add the `review` object to the required JSON), `engine/server.mjs` (tailor route maps errors to 409)
- Create: `backend/services/resume_markdown.py`; route `GET /api/resume/{resume_id}/markdown` in `backend/routes/resume.py`
- Test: `tests/fletch/test_tailor.mjs`, `tests/unit/test_resume_markdown.py`

**Interfaces:**
- Consumes: `saveReview` (Task 7); backend structured resume (`StructuredResumeSchema`).
- Produces:
  - Tailor route: no `data/resume/resume.md` → `409 { code: "RESUME_MISSING", error: "Upload your resume first" }`; success response `meta` gains `review` (same shape as Task 7's `Review`), also saved to the review cache.
  - `structured_to_markdown(structured: StructuredResumeSchema) -> str` with sections in this order, each as `## ` heading: Summary, Experience, Projects, Education, Skills, Certifications (omit empty ones); contact on the first lines under `# <name>`.
  - `GET /api/resume/{resume_id}/markdown` → `{ "markdown": str }`; requires a signed-in user who owns the resume (401/403 otherwise; guest uploads → 403).

- [ ] **Step 1: Failing tests:** tailoring with no resume → 409 `RESUME_MISSING`; with no `config/portfolio.yaml` → succeeds with empty projects (stub provider); response `meta.review.verdict` present and cache file written. Python: markdown has headings in order, omits empty sections, contains every experience title and date from the fixture; route returns 403 for a guest-owned resume.
- [ ] **Step 2: Run** `cd engine && npm test` and `python -m pytest tests/unit/test_resume_markdown.py -v` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both → PASS; then full `python -m pytest tests -q` and `cd engine && npm test`.
- [ ] **Step 5: Commit** `feat: tailoring reads the uploaded master resume and returns a fit review`.

---

## API contract for Plan B (frontend)

| Call | Response used by the UI |
|---|---|
| Engine jobs list / job | `combinedScore`, `scoreSource`, `scoreParts`, `matchedSkills`, `missingSkills`, `verdict` |
| `GET /api/rescore/status` | `running`, `done`, `total` |
| `GET` / `POST /api/jobs/:url/review` | `Review` or `404 NO_REVIEW` / `409 RESUME_MISSING` / `409 NO_AI_KEY` |
| `POST /api/jobs/:url/tailor` | `meta.review`, `409 RESUME_MISSING` |
| `PUT /api/resume` | `{ ok, rescoring }` |
| Scan start | `409 PROFILE_MISSING` |
| Backend `GET /api/resume/{id}/markdown` | `markdown` |
| Backend analyzer/matcher | `fit_score`, `parts`; ATS: `quality_score` |
