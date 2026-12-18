# Job Hunt section in Fletch (design)

## Intent
The user pasted a third-party "Job Hunt setup" guide and wants all of it in Fletch, as a section of its own: a CV in the IIT Bombay LaTeX format (also used by tailoring), preferences, an Excel tracker, a search across boards, a shortlist they approve, applications submitted only for approved jobs, a report per run, and rules for future Claude sessions. The user is in India and applies to Indian roles.

## Approaches
1. **Hybrid (picked by the user):** Fletch's code does the fixed, repeatable parts (folder, tracker, CV build, job files, status page). A `/job-hunt` project skill carries the browser work that only a Claude session can do (LinkedIn read, Chrome searches on Naukri, Instahyre, Hirist and Foundit, the Indeed connector, submitting approved applications).
2. All in app code: Playwright logins and auto-submit on Naukri and LinkedIn. Rejected: account-ban risk, those sites' terms of service, and the salvo engine's own never-submit rule.

## Design
- **Data:** `engine/data/job-hunt/` (already git-ignored via `engine/data`), laid out as in the guide's Phase 0: setup guide copy, CLAUDE.md, setup_log.md, profile.md, CV/ (with versions/ and cv_feedback.md), Job Applications Tracker.xlsx, jobs/, screening_answers.md, reports/.
- **Engine CLI** `engine/job-hunt.mjs` over `engine/lib/job-hunt.mjs`: `init` (create the tree, never overwrite), `log`, `add` (tracker row as Shortlisted plus the job's .md file, skipping duplicates by link), `update` (by #), `status --json`, `cv-build`, `cv-feedback`.
- **Tracker:** the guide's 19 columns, frozen header, Status dropdown, and a Summary sheet with formulas. Built with exceljs, which the engine already uses, instead of Python/openpyxl. The file is the same.
- **CV:** `engine/lib/iitb-latex.mjs` turns the resume JSON shape the tailoring step already uses (plus `grade` on education, optional `hobbies`) into the template's sections. The preamble comes from the downloaded template, which is not committed. Tectonic compiles it. The master CV source is `CV/cv.json`, and the .tex is regenerated from it (a deviation from "edit the .tex": edits go to cv.json, so tailoring and the CV never drift). `cv-build` moves the previous PDF to versions/ first.
- **Tailoring:** when Tectonic and the template are present, `finalizeTailoredJob` renders resume.pdf through the LaTeX path with the same trim steps; otherwise it uses the existing HTML render. If `data/resume/resume.md` is missing, the master-resume prompt falls back to `CV/cv.json`.
- **Frontend:** a new `/job-hunt` page plus `/api/job-hunt` (runs `node engine/job-hunt.mjs status --json`). It shows setup status, Summary counts, tracker rows, CV and latest report. It is read-only, and no existing page is touched, because another session is redesigning those.
- **Skill:** `.claude/skills/job-hunt/SKILL.md` covers phases 1–7 adapted to Windows and to the CLI above. Approval of a batch ("all", "1–8") covers submitting those jobs; Claude submits in the user's Chrome, never types passwords, stops on captcha or "unusual activity", and keeps ~20 per board per day.
- **Ground rules:** not supplied. CLAUDE.md gets a marked placeholder until the user pastes them.

## Non-goals
Automated logins, scraping Naukri or LinkedIn from app code, and submitting applications nobody approved.
