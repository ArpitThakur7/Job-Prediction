# Job portals: worldwide and remote

Research from 2026-12-18. "In Fletch" means `engine/providers/` already has it.
Nothing here was probed live; run `node verify-boards.mjs` after adding entries.

## 1. Company career portals (ATS job boards)

Most companies host their jobs on one of these systems. Each has a public,
no-login JSON feed per company, so one provider covers thousands of employers.

| ATS | Public feed | In Fletch |
|---|---|---|
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{slug}/jobs` | yes |
| Lever | `api.lever.co/v0/postings/{slug}?mode=json` | yes |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{slug}` | yes |
| SmartRecruiters | `api.smartrecruiters.com/v1/companies/{id}/postings` (paged: `limit`, `offset`) | yes |
| Recruitee | `{slug}.recruitee.com/api/offers` | yes |
| Workable | `apply.workable.com/api/v1/widget/accounts/{slug}?details=true` | yes |
| Workday | `{tenant}.wd{N}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` (POST) | yes |

Workable is read through its public widget API (`apply.workable.com/api/v1/widget/accounts/{slug}`), tested live.
Workday matters most for big enterprises (banks, Fortune 500); the others cover startups and tech.

### Big employers with their own career sites (not on a shared ATS feed)

Google `careers.google.com` · Microsoft `careers.microsoft.com` · Amazon `amazon.jobs` ·
Apple `jobs.apple.com` · Meta `metacareers.com` · TCS `ibegin.tcs.com` · Infosys `career.infosys.com` ·
SAP `jobs.sap.com` · Siemens `jobs.siemens.com` · Atlassian `atlassian.com/company/careers`

These need one scraper each; only worth it for a few target companies.

## 2. Aggregator APIs (many companies, many countries)

| Source | Coverage | Access | In Fletch |
|---|---|---|---|
| Adzuna | ~20 countries | free key; 250 req/day, 2,500/month | yes |
| Jooble | 60+ countries | free key, POST; apply links route through Jooble | yes |
| Arbeitnow | Europe + remote, new UK site | no key, 300 jobs/page, hourly; link back | yes |
| Himalayas | remote, worldwide filter | no key (free key raises limits); link back, keep apply links | yes |
| Jobicy | remote only | no key; API / RSS | yes |
| Unstop | India internships | public API | yes |
| Simplify (GitHub lists) | US internships / new grad | GitHub JSON | yes |
| HN Who Is Hiring | global tech, monthly | Algolia API | yes |

## 3. Remote job boards

| Board | Feed | In Fletch |
|---|---|---|
| RemoteOK | JSON API | yes |
| Remotive | JSON API (country filters: UK, CA, DE, FR) | yes |
| We Work Remotely | RSS, all + per category, ~90 newest; attribute links | yes |
| Himalayas, Jobicy, Arbeitnow | see section 2 | yes |
| Working Nomads | small JSON list; redistribution terms unclear | no |
| Wellfound (startups, equity info) | no public API | no |
| Arc.dev (developers) | no public API | no |
| Remote.co, FlexJobs (paid), NoDesk, Jobspresso | no known feed | no |

## 4. Big national portals (browse by hand; no free API, scraping is against their terms)

| Region | Portals |
|---|---|
| Global | LinkedIn, Indeed, Glassdoor |
| India / Middle East | Naukri (largest), Foundit, Instahyre, Bayt |
| UK | Reed, Totaljobs, CV-Library |
| Germany / DACH | StepStone, XING |
| Australia / NZ | SEEK |
| SE Asia | JobsDB (now SEEK), JobStreet |
| Japan | Indeed Japan, Rikunabi (Recruit) |
| South Korea | Saramin, JobKorea |
| Canada | Job Bank (government) |

## Status in Fletch (2026-12-18)

All the API sources above are now providers in `engine/providers/`, listed in
`engine/config/boards.yaml`. Notes:
- Adzuna and Jooble need free keys in `engine/.env`; their boards.yaml entries are commented out until then.
- Workday: many tenants (NVIDIA, Intel, Cisco, PayPal...) put a Cloudflare bot check in front of scripted
  requests. Fletch skips those with "site bot check" instead of retrying; check those sites by hand.
- SmartRecruiters and Workday lists carry no job text, so those jobs are scored on title and location only.
- National portals (section 4), Wellfound, Arc.dev and big-company custom career sites have no public feed and are not scanned.

## Sources

- https://dev.to/chaazee/comparing-the-job-posting-apis-of-greenhouse-lever-ashby-smartrecruiters-and-recruitee-2026-4b60
- https://dev.to/scrapemint/every-major-ats-has-a-public-json-api-for-job-openings-nobody-uses-them-f9j
- https://developers.smartrecruiters.com/reference/v1listpostings.md
- https://jobspipe.dev/blog/free-job-api
- https://jobspipe.dev/blog/jooble-api
- https://himalayas.app/api.md
- https://www.arbeitnow.com/blog/job-board-api
- https://weworkremotely.com/remote-job-rss-feed
- https://dev.to/scrapemint/four-remote-job-boards-have-free-public-apis-here-is-one-schema-for-all-of-them-j1f
- https://tech.co/news/best-online-remote-job-websites
- https://www.ryrob.com/remote-jobs-web
- https://cdo.som.yale.edu/blog/2026/01/12/what-are-the-worlds-top-50-job-boards/
- https://equip.co/resources/job-portals-for-recruiters-ranked-and-categorized-by-regions-worldwide/
- https://www.idibu.com/network/jobsdb
