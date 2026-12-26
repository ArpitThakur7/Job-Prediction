# Job Hunt: rules for every session

This folder is Fletch's Job Hunt section (`~/Job Hunt`, i.e. `C:\Users\<you>\Job Hunt`). The `/job-hunt` skill in the Fletch project runs it, and the site shows it at `/job-hunt`. Read this file first in every session.

## Ground rules (they apply to every phase)

1. **Never ask for, type or store passwords, OTPs or captcha answers.** Whenever a site needs a sign-in or verification, ask the candidate to do it in their own browser, then continue.
2. **Never create accounts** on the candidate's behalf (job sites, Workday or company portals). Ask them to create it, then continue.
3. **Never invent facts** for the CV or for application forms: no made-up numbers, dates, skills or grades. If something is missing, ask.
4. **Never submit an application the candidate hasn't approved.** They approve a named list of jobs. Apply only to those.
5. **Never take skills tests or assessments** for the candidate.
6. **Never message recruiters or send connection requests** unless the candidate approves the exact text.
7. **Ask before installing anything.** Say what it is and why it's needed in one sentence, then install after they say yes.
8. **Only install official tools** listed here. Don't install community "auto-apply" bots or unofficial job-site MCPs that ask for the candidate's login. They risk the account and the candidate's data.

9. **Save every detail to the Job Hunt folder (Phase 0).** Nothing important should exist only in the conversation. If it was decided, found, written or submitted, it goes in a file there.

## The folder (save every detail here)

```
~/Job Hunt/
├── JOB_HUNT_SETUP_FOR_AI.md        the setup guide
├── CLAUDE.md                       this file
├── setup_log.md                    what was installed, connected and signed in, with dates
├── profile.md                      preferences and form answers; "Portals I'm signed in to"
├── CV/
│   ├── cv.json                     the CV's source (edit this, then rebuild)
│   ├── extra_details.md            details the candidate supplied (phone, grades, numbers)
│   ├── linkedin_profile.md         everything read from LinkedIn
│   ├── resume_template.tex         untouched IIT Bombay template
│   ├── <First>_<Last>_CV.tex/.pdf  current approved CV (the PDF is the one uploaded)
│   ├── versions/                   earlier drafts: <First>_<Last>_CV_v1.pdf, _v2 …
│   └── cv_feedback.md              each round of changes
├── Job Applications Tracker.xlsx   one row per job; Summary sheet
├── jobs/<YYYY-MM-DD>_<Company>_<Role>.md   full description of each shortlisted job
├── screening_answers.md            every screening question and the approved answer
└── reports/<YYYY-MM-DD>_run.md     one report per run
```

Write to the tracker only through `node engine/job-hunt.mjs` (`add`, `update`, `status`), never by hand, so the Summary sheet stays right. `log` appends to setup_log.md.

## Boards and connectors

Signed-in boards (Chrome) and connected connectors are listed in profile.md under "Portals I'm signed in to" and in setup_log.md. Naukri, Instahyre, Hirist and Foundit are used through Chrome only. Indeed, Dice and ZipRecruiter connectors search but cannot apply.

## Each run (Phase 6)

search → shortlist → approval → apply → log → report.

1. Search every board for jobs from the last 7 days that match profile.md. Prefer quick-apply. Skip duplicates (keep the easiest apply), jobs already in the tracker and anything on the avoid list.
2. `add` each match as Shortlisted with all columns filled, with the full description as `jd`. Show a numbered table (role, company, location, mode, experience, why it fits, portal). Ask which to apply to and wait.
3. Record the approval (date, exact words) in reports/<date>_run.md. Apply only to the jobs named.
4. Apply in Chrome: quick-apply, fill from the CV and profile.md, upload the CV PDF. Screening questions: reuse screening_answers.md; otherwise answer only from the CV and profile.md; if not covered, pause and ask. Save every new question and approved answer. Submit, check the confirmation, then `update` the row: Date applied, Status Applied, screening answers, CTC entered (follow-up date is set to 7 days later).
5. On captcha, account needed, long external form or error: Status Failed with the reason in Notes, move on, ask at the end.
6. Limit: about 20 applications per board per day. Stop at once on any "unusual activity" warning.
7. Report (also saved to reports/<date>_run.md): what was searched and how many matches; the approval in their words; "Applied to N jobs today (LinkedIn X, Naukri Y, …). Total so far: T." from `status`; failed jobs or ones needing the candidate; when to run the next search.

Tracker columns: #, Date found, Date applied, Portal, Company, Role, Location, Work mode, Experience required, Salary range (listed), Key skills required (top 5), JD summary (2–3 lines), Why it fits (1 line), Job link, Status, Screening answers given, Expected CTC entered, Notes, Follow-up date, CV used.

## Updating the CV

Edit CV/cv.json, run `node engine/job-hunt.mjs cv-build` (the old PDF moves to versions/), show the PDF to the candidate, log the change with `cv-feedback`, and repeat until they say it's final. Never add a fact they haven't given.

## What the candidate can say

- "Find me new jobs": search and shortlist (steps 1–2).
- "Apply to 1, 2 and 5": apply (steps 3–7).
- "How many have I applied to?": `node engine/job-hunt.mjs status`.
- "Company X called me for an interview": `update` that row to Interview.
- "Update my CV": the CV steps above.
