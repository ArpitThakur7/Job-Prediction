---
name: job-hunt
description: Run Fletch's Job Hunt section for the candidate (setup, IIT Bombay CV, preferences, search LinkedIn/Naukri/Instahyre/Hirist/Foundit/Indeed, shortlist, fill in approved applications for the candidate to send, tracker, reports). Use for "find me new jobs", "apply to 1, 2 and 5", "how many have I applied to?", "update my CV", or setting up the job hunt.
---

# Job Hunt

The folder is `~/Job Hunt` (`C:\Users\<you>\Job Hunt`, outside the repo; `JOB_HUNT_DIR` overrides it). **First read its `CLAUDE.md`: its Ground rules bind every step.** If the folder doesn't exist, run `node engine/job-hunt.mjs init` and log Phase 0. `node engine/job-hunt.mjs` with no arguments lists commands. Log each setup step with `node engine/job-hunt.mjs log "<step>" "<✅|❌|⚠️>" "<note>"`.

This is Windows 11: `~` is `C:\Users\<user>`, use `python` (not `python3`), no Homebrew.

## Setup (once, in order; mark a step skipped only if the candidate says so)

1. **Tools.** Chrome; Claude in Chrome (check with the `mcp__claude-in-chrome__*` tab list); uv (`winget install astral-sh.uv`); Tectonic (official GitHub release zip, `tectonic --version`); LinkedIn MCP plugin (`claude plugin marketplace add stickerdaniel/linkedin-mcp-server`, then `claude plugin install linkedin-mcp-server@linkedin-mcp-server`, then restart the app); optional Agent Reach (GitHub release only, never the PyPI package). Ground rule 7: say what each is in one sentence and install only after a yes; read third-party code first and tell the candidate what it does.
2. **Connectors.** Indeed (and Dice, ZipRecruiter for US roles) via the connector registry tools or claude.ai → Settings → Connectors. Test with one `search_jobs` call.
3. **Sign-ins.** Open LinkedIn, Naukri, Instahyre, Hirist, Foundit, Indeed login pages in Chrome tabs; the candidate signs in; reload to check. Record a ✅/❌/⚠️ table in setup_log.md and in profile.md under "Portals I'm signed in to".
4. **CV.** Sources: the candidate's resume PDF, then LinkedIn (`get_my_profile`, or Chrome `linkedin.com/in/me/` details pages) saved to `CV/linkedin_profile.md`. Ask in one message for what's missing (phone, grades, school marks, numbers per role); save answers to `CV/extra_details.md`. Write `CV/cv.json` in the tailoring resume shape (`identity`, `education[{dates, degree, school, grade}]`, `experience[{company, role, dates, bullets}]`, `projects[{name, dates, bullets}]`, `skills{Languages, Frameworks & Tools, Cloud & Platforms, Domains}`, `extracurricular`, `certifications`, optional `hobbies`, `yearsOfExperience`). Run `cv-build`, show the PDF, go section by section, `cv-feedback` each round, repeat until final. When final, also write the CV as markdown to `engine/data/resume/resume.md` (Fletch's master resume for fit scores and tailoring) and fill `identity` in `engine/config/profile.yaml`.
5. **Preferences.** One message: 2–4 target roles and seniority, cities and work mode, notice period and buy-out, current and expected CTC, relocation, companies/roles to avoid, work authorisation abroad. Save to profile.md.

## Each run

**The candidate makes the last click.** This overrides step 4 of "Each run" in the folder's CLAUDE.md: never press the button that sends an application.

Follow "Each run" in the folder's CLAUDE.md with that change: search → `add` (Shortlisted, full `jd`) → numbered table → wait for approval → record it in `reports/<date>_run.md` → for the named jobs only, open each in its own Chrome tab, fill the form, attach the CV and stop at the last button. Where one click sends the whole application (Naukri "Apply", LinkedIn "Easy Apply" with nothing to fill), stop on the job page. Leave the tabs open, list them by number, and say what to check in each. When the candidate says which ones they sent, `update` those rows to Applied and report with `status` totals. An approval such as "all" or "1–8" covers exactly those rows. Stop on captcha, sign-in, account creation, assessments or "unusual activity", and hand those to the candidate. About 20 applications per board per day.

Optionally offer a weekday-morning scheduled search that only shortlists and never applies.
