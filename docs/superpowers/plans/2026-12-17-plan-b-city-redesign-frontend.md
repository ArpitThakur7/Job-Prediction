# Plan B: City redesign and frontend wiring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the whole frontend in the "city of jobs" design, build the city landing page and dashboard, show the new fit score, AI review and resume-based tailoring from Plan A, and leave every page working.

**Architecture:** Next.js 16 app in `frontend/`. Design tokens live in `src/app/globals.css` (Tailwind 4 `@theme`). One city component (`src/components/city/JobCity.tsx`, React Three Fiber) serves the landing hero and the dashboard. Score display goes through `src/lib/jobScore.ts`. API calls go through `src/lib/fletchClient.ts` (engine) and the existing backend fetches.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, three + @react-three/fiber + drei, `motion`, Magic UI (shadcn registry `@magicui`), PixelFX (`src/lib/pixelfx/`).

**Spec:** `docs/superpowers/specs/2026-12-17-city-redesign-scoring-tailoring-design.md` · **Mockup:** `.superpowers/brainstorm/491-1797515466/content/landing-city-v2.html` · **API contract:** end of `docs/superpowers/plans/2026-12-17-plan-a-scoring-review-tailoring.md`

## Global Constraints

- Read `frontend/node_modules/next/dist/docs/` before writing Next.js code (`frontend/AGENTS.md`).
- Palette, exactly: page `#E9F1F7`, ink `#13263A`, muted `#46607A`, rule `#C9D6E2`, panel `#FFFFFF`; bands strong `#4C7DFF` (as text `#2F5BE0`), good `#6FD3A6`, fair `#FFB547`, below `#B7C6D6`. No other accent colours.
- Fonts: Big Shoulders Display (700/800/900; headings, scores) and Public Sans (400/500/600; everything else), via `next/font/google`.
- Bands: strong ≥ 75 "Strong", good 60–74 "Good", fair 50–59 "Fair", below < 50 "Below 50".
- Banned: ALL-CAPS eyebrow labels, middle-dot (`·`) meta strings, `→` appended to button text, identical rounded card grids, hover tilt on cards, constant decorative motion.
- Motion: `motion/react`; UI durations ≤ 300 ms (modals/drawers ≤ 500 ms); custom ease-out `cubic-bezier(.23,1,.32,1)`; pressables `scale(0.97)` on active; hover effects only under `@media (hover:hover) and (pointer:fine)`; `prefers-reduced-motion` removes movement.
- PixelFX only for: first time a job scores ≥ 75 in the feed; a tracker card moved to Applied.
- Accessibility: WCAG 2.1 AA contrast, visible `:focus-visible` rings (3px ink), everything in the 3D city reachable as links outside the canvas, 44 px touch targets.
- Single light theme: the paper/ink switch and dark variants are removed.
- Copy: sentence case, plain verbs, buttons say what happens ("Upload resume", "Get AI review").
- No frontend test runner exists; per-task checks are `npx tsc --noEmit`, `npx eslint <changed files>`, and a browser check through the preview tools with the servers from Task 1's `launch.json`.

## Review Focus

1. **Very long company or role names** (e.g. 80-character titles): city hover tag, tallest-towers list, job rows and tracker cards truncate with ellipsis and keep the full text in `title`/accessible name; nothing overflows → break-ui check in Tasks 4, 6, 7.
2. **Zero jobs or no resume**: landing shows the labelled demo city and "Upload your resume to build your city"; dashboard shows an empty city ground with one call to action; job feed shows an empty state that starts a scan → checks in Tasks 4, 5, 6.
3. **Hundreds of jobs**: the city shows the top 36 by score only; the feed list stays scrollable without frame drops → check in Tasks 3 and 6.
4. **Engine or backend offline**: `FletchConnectionGuard` message in the new style; jobs with `scoreSource: "basic"` show "Basic score, backend offline"; AI review shows the `NO_AI_KEY`/`RESUME_MISSING` message with a link → checks in Tasks 6 and 7.
5. **Reduced motion and phone width (375 px)**: city renders a still frame, marquee is static and wraps, layout has no horizontal scroll → check in every page task via `resize_window` mobile + emulated reduced motion.

---

### Task 1: Tokens, fonts, single theme, dev launch config

**Files:**
- Modify: `src/app/globals.css` (replace paper/ink tokens with the palette; keep variable names other files use only if renamed in the same commit), `src/app/layout.tsx` (fonts), `src/context/AppContext.tsx` (remove `theme` state), `src/lib/jobScore.ts`
- Delete: `src/components/3d/ThemeSwitcher.tsx`
- Create: `E:\Projects\JOB_PREDICTION\.claude\launch.json` with three configs: `frontend` (`npm run dev` in `frontend`, port 3000), `engine` (`npm start` in `engine`, its port from `engine/server.mjs`), `backend` (`python -m uvicorn backend.main:app --port 8000` from repo root)

**Interfaces:**
- Produces (`src/lib/jobScore.ts`): `jobScore(job: FletchJob): number` (reads `combinedScore`, else `score/5*100`); `type Band = "strong" | "good" | "fair" | "below"`; `bandFor(score: number): Band`; `bandLabel(b: Band): string`; `bandColor(b: Band): string` (CSS var); `bandHex(b: Band): string` (for WebGL); `bandTextColor(b: Band): string` (strong → `#2F5BE0`, others ink). Remove `fitColor`, `fitHex`, `fitLabel` and update their callers.
- Produces (CSS vars): `--page --ink --muted --rule --panel --band-strong --band-strong-text --band-good --band-fair --band-below --ease-out`; Tailwind theme colours `page, ink, muted, rule, panel, strong, good, fair, below`; font families `display`, `sans`.

- [ ] **Step 1:** Grep callers of `fitColor|fitHex|fitLabel|theme|ThemeSwitcher|--paper|--signal|--fit-` and list them.
- [ ] **Step 2:** Implement tokens, fonts, `jobScore.ts` helpers; update callers.
- [ ] **Step 3: Verify:** `npx tsc --noEmit` exit 0; `npx eslint src` no new errors; start `frontend` preview, `/` renders in Public Sans with page colour `rgb(233, 241, 247)` (check computed `body` style).
- [ ] **Step 4: Commit** `feat(frontend): city design tokens, fonts, single theme`.

---

### Task 2: Shell and navigation

**Files:**
- Modify: `src/components/LayoutShell.tsx`

**Interfaces:**
- Consumes: `useApp().token` (signed-in when truthy).
- Produces: `LayoutShell` renders children without sidebar/top chrome when `pathname === "/" && !token`; otherwise the restyled sidebar shell with the existing nav groups and routes.

- [ ] **Step 1: Implement:** restyle nav (Big Shoulders wordmark "Fletch", Public Sans links, active item ink with a 3px left rule, no ALL-CAPS group labels: groups become sentence-case labels in muted); mobile bottom nav keeps its four items.
- [ ] **Step 2: Verify:** tsc/eslint; browser: signed out `/` has no sidebar; signed in (set `localStorage.token`) `/jobs` shows sidebar; keyboard Tab reaches every nav link with a visible ring; 375 px shows bottom nav.
- [ ] **Step 3: Commit** `feat(frontend): restyled shell; bare landing when signed out`.

---

### Task 3: The city component

**Files:**
- Create: `src/components/city/JobCity.tsx`, `src/components/city/TallestList.tsx`, `src/components/city/cityLayout.ts`, `public/city-poster.webp` (screenshot of the settled demo city, ≤ 60 KB)

**Interfaces:**
- Consumes: `bandFor`, `bandHex` (Task 1).
- Produces:
  - `type CityJob = { url: string; company: string; title: string; score: number }`
  - `cityLayout(jobs: CityJob[], size: number = 6): { job: CityJob | null; x: number; z: number; height: number }[]` — top `size*size` jobs by score placed on a `size×size` grid, highest towards the back-centre; empty slots `job: null` with height 0.3; height = score/100 × 5.
  - `<JobCity jobs={CityJob[]} variant="hero" | "compact" demo?={boolean} focusedUrl?={string | null} onHover?={(url: string | null) => void} onSelect?={(url: string) => void} />` — lazy-loaded with `next/dynamic` (`ssr: false`) behind `city-poster.webp`; R3F `frameloop="demand"`, invalidates only while towers rise/hover lifts or yaw settles; pauses when off screen; towers rise once on load (diagonal stagger 70 ms, 1.1 s ease-out cubic); hover/focused tower lifts 7% with spring-like lerp and shows a tag (company, role, score); yaw follows pointer ±0.35 rad on fine pointers only; reduced motion → towers at full height, no yaw; `demo` shows the label "Example city" over the canvas; canvas `aria-hidden`.
  - `<TallestList jobs={CityJob[]} limit={5} focusedUrl onFocusUrl={(url|null)=>void} />` — ordered list of links to `/jobs/detail?url=...`; focusing/hovering an item calls `onFocusUrl`.

- [ ] **Step 1: Implement** (port the scene logic from the mockup's module script: orthographic camera at (12, 11, 12), ground 9.4×9.4, tower edges as `EdgesGeometry` lines in ink at 35% opacity).
- [ ] **Step 2: Verify** on a scratch route or Storybook-free page in the browser: 12 jobs → 12 coloured towers + 24 placeholders; 400 jobs → 36 towers; hover tag text for an 80-char title is truncated with ellipsis; Tab into `TallestList` highlights the matching tower; reduced-motion emulation shows a still city; Performance: no rAF activity 2 s after settling (check `performance.now` sampling via `javascript_tool`).
- [ ] **Step 3: Commit** `feat(frontend): JobCity 3D component with accessible tallest-towers list`.

---

### Task 4: Landing page (signed out `/`)

**Files:**
- Modify: `src/app/page.tsx` (split into `Landing` and `Dashboard` components chosen by `token`)
- Create: `src/app/_home/Landing.tsx`, `src/components/ui/marquee.tsx` (via `npx shadcn@latest add @magicui/marquee`)

**Interfaces:**
- Consumes: `JobCity`, `TallestList` (Task 3); `fletchClient.getJobs` (top jobs by `combinedScore`); Magic UI `Marquee`.

- [ ] **Step 1: Implement** the sections and copy exactly as the mockup: nav; hero `h1` "Walk the city of jobs", lead paragraph, "Upload resume" (→ `/analyzer`) and "See live jobs" (→ `/jobs`); map key (4 bands); "Tallest towers today"; "Just scanned" marquee with Pause/Play button (`aria-pressed`), pauses on hover/focus, static under reduced motion; "From resume to a tailored application in three stops" route; "Where to go next" directory (six links to existing routes); closing panel "Upload once, and your city keeps growing"; footer. No jobs or engine offline → `demo` city with the mockup's 12 sample jobs and the inset replaced by "Upload your resume to build your city" + button.
- [ ] **Step 2: Quality passes:** run unslop on the page copy, frontend-design and emil-design-eng review, design:accessibility-review, animation-performance, fix-layout-shift (poster has fixed size; fonts via next/font); fix findings.
- [ ] **Step 3: Verify:** tsc/eslint; browser at 1280×800 and 375×812; screenshot both; console has no errors.
- [ ] **Step 4: Commit** `feat(frontend): city landing page`.

---

### Task 5: Dashboard (signed in `/`)

**Files:**
- Create: `src/app/_home/Dashboard.tsx`
- Modify: `src/components/fletch/FletchDashboardWidget.tsx`, `src/components/fletch/PipelineFunnel.tsx` (restyle)

**Interfaces:**
- Consumes: `JobCity variant="compact"` with the user's real top jobs; `fletchClient.getApplications`; `GET /api/rescore/status`.

- [ ] **Step 1: Implement:** compact city (360 px tall) at top with `TallestList`; below it the existing dashboard stats/funnel restyled; a banner "Updating scores for your new resume (done/total)" while rescore `running`, polled every 2 s; empty state "Run your first scan" → scan modal.
- [ ] **Step 2: Quality passes** as Task 4 Step 2 plus break-ui (0 jobs, 1 job, 500 jobs, 80-char names).
- [ ] **Step 3: Verify** with engine + backend running; screenshot.
- [ ] **Step 4: Commit** `feat(frontend): dashboard with live city`.

---

### Task 6: Job feed and job detail with score breakdown and AI review

**Files:**
- Modify: `src/app/jobs/page.tsx`, `src/app/jobs/[id]/JobDetailClient.tsx`, `src/app/jobs/detail/*`, `src/components/fletch/JobRowList.tsx`, `src/components/fletch/JobPreviewDrawer.tsx`, `src/components/fletch/FilterRail.tsx`, `src/components/fletch/ScanModal.tsx`, `src/lib/fletchClient.ts`
- Create: `src/components/score/ScoreBreakdown.tsx`, `src/components/score/AiReview.tsx`
- Delete if no longer used: `src/components/fletch/JobConstellation3D.tsx`, `JobCard3D.tsx`, `ScoreOrb3D.tsx`

**Interfaces:**
- Consumes: Plan A contract (`combinedScore`, `scoreSource`, `scoreParts`, `matchedSkills`, `missingSkills`, review endpoints, `409 PROFILE_MISSING`).
- Produces:
  - `fletchClient.getReview(url): Promise<Review | null>` (404 `NO_REVIEW` → null); `fletchClient.requestReview(url): Promise<Review>` (throws `ApiError` with `code`); `fletchClient.getRescoreStatus()`; `type Review` mirroring Plan A Task 7.
  - `<ScoreBreakdown score parts matchedSkills missingSkills source />` — six rows "Skills 32 of 40" etc. with a thin bar in the band colour; missing skills listed; `source === "basic"` → "Basic score, backend offline".
  - `<AiReview url ruleScore />` — loads cached review; otherwise a "Get AI review" button; shows verdict, score, fits, gaps; if |ai − rule| ≥ 20: "The AI review and the rule score disagree by N points"; error codes map to messages with links (`RESUME_MISSING` → Upload resume, `NO_AI_KEY` → Settings).

- [ ] **Step 1: Implement**; scan start handles `PROFILE_MISSING` with a link to `/settings/fletch`; PixelFX burst when a job first shows ≥ 75 (remember seen urls in `localStorage`).
- [ ] **Step 2: Quality passes** as Task 4 Step 2 plus break-ui on rows and detail.
- [ ] **Step 3: Verify** with servers running: feed sorts by score; open a job → breakdown shows six parts; "Get AI review" works (or shows the right error without a key); backend stopped → rows show basic-score notice; screenshot.
- [ ] **Step 4: Commit** `feat(frontend): job feed and detail show fit breakdown and AI review`.

---

### Task 7: Tailoring and tracker

**Files:**
- Modify: `src/components/fletch/TailorModal.tsx`, `src/components/fletch/ApplyModal.tsx`, `src/app/applications/page.tsx`, `src/components/fx/pixelFx.ts` (palette)

**Interfaces:**
- Consumes: tailor `409 RESUME_MISSING`, `meta.review`; `AiReview` presentation pieces from Task 6.

- [ ] **Step 1: Implement:** `RESUME_MISSING` → "Upload your resume first" with link to `/analyzer`; after tailoring, show the review returned with it; tracker restyled (columns as ruled lanes, not floating cards), PixelFX burst on move to Applied kept and recoloured.
- [ ] **Step 2: Quality passes** + break-ui (long names, 0 applications, 200 applications).
- [ ] **Step 3: Verify** in browser: tailor a job (stub or real key), move a card to Applied (status + applied-date requests sent); screenshot.
- [ ] **Step 4: Commit** `feat(frontend): tailoring shows review; tracker restyled`.

---

### Task 8: Resume pages: upload as master, one match number, resume quality

**Files:**
- Modify: `src/app/analyzer/page.tsx`, `src/app/resume/page.tsx`, `src/app/parser/page.tsx`

**Interfaces:**
- Consumes: backend `GET /api/resume/{id}/markdown`; engine `PUT /api/resume` (`fletchClient.updateResume`); backend `fit_score`, `parts`, `quality_score`.

- [ ] **Step 1: Implement:**
  - Analyzer: after upload, signed in → "Use as my resume" button (if the engine resume is empty, apply automatically and say "Saved as your resume"); signed out → "Sign in to save this as your resume". Delete the 78–83% calibration (~L297) and every `mlPrediction`/`match_probability` display; show `ScoreBreakdown` from `fit_score`/`parts`; label ATS as "Resume quality".
  - Resume studio: "Overall match" uses `fit_score`; saving the resume shows "Scores are updating" while rescore runs.
  - Job post reader: restyle only.
- [ ] **Step 2: Quality passes** + break-ui (resume with no headings, 3-page resume, upload failure message).
- [ ] **Step 3: Verify** end to end: upload a sample PDF signed in → use as resume → dashboard banner shows rescoring → feed scores change; screenshot.
- [ ] **Step 4: Commit** `feat(frontend): uploaded resume becomes the master; one match number`.

---

### Task 9: Remaining pages and cleanup

**Files:**
- Modify: `src/app/coach/page.tsx`, `src/app/account/page.tsx`, `src/app/settings/page.tsx`, `src/app/settings/fletch/page.tsx`, `src/app/job-board/page.tsx`, `src/components/CandidateDetailModal.tsx`, `src/components/FormattedMarkdown.tsx`
- Delete: `src/components/fletch/ScoringWeightsEditor.tsx` and its usage (weights no longer exist; keep the thresholds editor if present); every file in `src/components/3d/` and `src/components/fx/` with no remaining importer; then `npm uninstall` any of `vanta`, `lenis`, `gsap`, `@gsap/react`, `framer-motion` that have no remaining import (grep first)

- [ ] **Step 1: Implement** restyles; settings/fletch: when the engine reports no profile, show the preferences form first with "Set up your job preferences".
- [ ] **Step 2: Quality passes** on each page.
- [ ] **Step 3: Verify:** `npx tsc --noEmit`, `npx eslint src`, `npm run build` all succeed.
- [ ] **Step 4: Commit** `feat(frontend): restyle remaining pages; remove unused 3D, effects and packages`.

---

### Task 10: Full browser test and fixes

- [ ] **Step 1:** Start `backend`, `engine`, `frontend` from `launch.json`. For each route — `/` (signed out and in), `/jobs`, `/jobs/[id]`, `/jobs/detail`, `/applications`, `/resume`, `/analyzer`, `/parser`, `/coach`, `/account`, `/settings`, `/settings/fletch`, `/job-board` — load it, read console errors and failed network requests, and exercise its main actions: sign up/in/out, upload resume, use as resume, set preferences, run scan, filter/sort feed, open job, AI review, tailor, prep, tracker moves and notes, coach message, settings save.
- [ ] **Step 2:** Record each failure in `docs/superpowers/plans/2026-12-17-test-log.md` (route, action, what happened, fix commit); fix each at its root cause.
- [ ] **Step 3:** Repeat at 375 px and with reduced motion for `/`, `/jobs`, `/applications`.
- [ ] **Step 4: Commit** `fix: issues found in the full browser test` (one commit per fix is fine).
