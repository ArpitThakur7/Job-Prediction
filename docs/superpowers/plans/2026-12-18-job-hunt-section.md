# Job Hunt section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the pasted Job Hunt guide into Fletch as its own section: data folder, tracker, IIT Bombay LaTeX CV (also used by tailoring), status page, and a `/job-hunt` skill for the browser steps.

**Architecture:** Engine library `engine/lib/job-hunt.mjs` + `engine/lib/iitb-latex.mjs`, CLI `engine/job-hunt.mjs`; Next.js page `/job-hunt` reads `status --json` through `/api/job-hunt`; project skill `.claude/skills/job-hunt/SKILL.md`.

**Tech Stack:** Node 18+ ESM, exceljs, Tectonic, Next.js 16 App Router.

**Spec:** `docs/superpowers/specs/2026-12-18-job-hunt-section-design.md`

## Global Constraints
- Data lives in `~/Job Hunt` (`JOB_HUNT_DIR` overrides). Never overwrite an existing file on `init`.
- Tracker columns, in order: #, Date found, Date applied, Portal, Company, Role, Location, Work mode, Experience required, Salary range (listed), Key skills required (top 5), JD summary (2–3 lines), Why it fits (1 line), Job link, Status, Screening answers given, Expected CTC entered, Notes, Follow-up date.
- Status values: Shortlisted, Applied, Viewed, Interview, Rejected, Offer, Withdrawn, Failed. Portals: LinkedIn, Naukri, Instahyre, Hirist, Foundit, Indeed, Company site.
- Follow-up date = Date applied + 7 days.
- LaTeX escapes: & % $ # _ { } ~ ^ \.
- No existing frontend page is modified.

## Review Focus
1. A job added twice (same link): skipped, not duplicated (test in Task 1).
2. Text with `&`, `%`, `_`, `\` in CV fields: compiles (escape test in Task 2).
3. `status --json` before `init` or with no tracker: returns `initialized:false`, no crash (Task 1).
4. Tectonic missing: tailoring falls back to the HTML render (Task 3).
5. `update` of a row to Applied without a follow-up date: follow-up is set to +7 days (Task 1).

---

### Task 1: Job Hunt folder, tracker and CLI
**Files:** Create `engine/lib/job-hunt.mjs`, `engine/job-hunt.mjs`; Test `tests/salvo/test_job_hunt.mjs`
**Produces:** `init(dir?)`, `appendLog(step, result, note)`, `addJob(job) -> {added:boolean, row:number}`, `updateJob(n, fields)`, `status() -> {initialized, summary:{total, applied, byPortal, byStatus}, rows, cv, latestReport, setupLog}`, `jobFileName(date, company, role)`, `HUNT_DIR` (overridable with env `JOB_HUNT_DIR` for tests).
- [ ] Test: init creates the tree; addJob twice with the same link → second `added:false`; updateJob(1,{Status:'Applied','Date applied':'2026-12-18'}) sets Follow-up 2026-12-25; status() counts; status() on an empty dir → initialized false.
- [ ] Implement; run `node --test tests/salvo/test_job_hunt.mjs`; commit.

### Task 2: IIT Bombay LaTeX CV
**Files:** Create `engine/lib/iitb-latex.mjs`; Test `tests/salvo/test_iitb_latex.mjs`
**Produces:** `texEscape(s)`, `toIitbTex(resume, preamble) -> string`, `templatePreamble() -> Promise<string>` (downloads the template once into `CV/resume_template.tex`), `compileTex(texPath) -> {pdfPath, pageCount}` (throws with Tectonic's log on failure), `hasTectonic()`. CLI `cv-build` (version previous PDF into versions/, generate .tex from `CV/cv.json`, compile) and `cv-feedback <request> <change>`.
- [ ] Test: escape of `R&D 40% a_b #1 $5 {x} ~ ^ \` ; sections ordered (work experience after academic for <3 years, before for 3+); `\ressubheading` called with 3 args.
- [ ] Implement; if Tectonic is installed, compile a sample and assert 1 page; commit.

### Task 3: Tailoring uses the LaTeX CV
**Files:** Modify `engine/tailor.mjs`
- [ ] `renderResumeWithPageBudget` takes the renderer; `finalizeTailoredJob` uses the LaTeX renderer when `hasTectonic()`, and writes `resume.tex` too; `buildSystemPrompt` falls back to `CV/cv.json` when `data/resume/resume.md` is missing. Run the existing tests; commit.

### Task 4: Job Hunt page
**Files:** Create `frontend/src/app/job-hunt/page.tsx`, `frontend/src/app/api/job-hunt/route.ts`, `frontend/src/app/api/job-hunt/cv/route.ts`
- [ ] Route runs `node engine/job-hunt.mjs status --json` (fixed args) and returns the JSON; the CV route streams the current PDF. The page shows setup status, Summary, tracker rows, CV link and latest report. Check in the browser; commit.

### Task 5: Skill, folder CLAUDE.md, tools, first run
**Files:** Create `.claude/skills/job-hunt/SKILL.md`, `engine/job-hunt/CLAUDE.template.md`
- [ ] Skill covers phases 1–7 on Windows with the CLI; `init` writes CLAUDE.md from the template with a marked Ground rules placeholder.
- [ ] Install Tectonic; read the LinkedIn MCP plugin and Agent Reach code and report before installing; run the setup with the user; final report table.
