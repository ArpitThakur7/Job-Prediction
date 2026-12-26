import { existsSync } from 'node:fs';
import { readFile, rename, rm, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { scoreJob } from './filter.mjs';
import { ROOT, loadProfile, loadYaml } from './config.mjs';
import { XlsxStore } from './store/xlsx-store.mjs';

export const API_BASE_URL = process.env.ML_API_URL || 'http://127.0.0.1:8000';
const BATCH = 100;
// Same cut-offs as the UI bands (frontend/src/lib/jobScore.ts): Strong 75+, Match 60+.
const DEFAULT_THRESHOLDS = { apply_min: 60, high_confidence: 75 };
export const PIPELINE_FILES = ['data/pipeline.json', 'data/pipeline-india.json'];
const SCORE_FIELDS = ['combinedScore', 'scoreSource', 'scoreParts', 'matchedSkills', 'missingSkills', 'resumeHash', 'verdict'];

/**
 * Normalizes Fletch deterministic 0-5 score to 0-100 (the "basic" score used when the backend is offline).
 */
export function scoreDeterministic(job, profile) {
  const result = scoreJob(job, profile);
  const relevanceScore = Math.max(0, Math.min(100, Math.round((result.score / 5.0) * 100)));
  return {
    relevanceScore,
    rawScore: result.score,
    reasons: result.reasons,
    blocked: result.blocked,
  };
}

function verdictFor(score, t) {
  if (score >= (t.high_confidence ?? 75)) return 'Strong Match';
  if (score >= (t.apply_min ?? 60)) return 'Match';
  return 'Moderate Match';
}

/** Fit scores for every job from the backend, in order, or null if any batch fails (offline, 409, error). */
async function fetchFitScores(jobs, apiBaseUrl) {
  const out = [];
  let resumeHash = null;
  try {
    for (let i = 0; i < jobs.length; i += BATCH) {
      const batch = jobs.slice(i, i + BATCH).map((j) => ({
        url: String(j.url || ''),
        title: j.title || '',
        description: String(j.description || '').slice(0, 100_000),
        company: j.company || '',
        location: j.location || '',
      }));
      const res = await fetch(`${apiBaseUrl}/match/score-jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobs: batch }),
        // Rules only (no model to load); 15 s covers a 100-job batch on a slow machine.
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      const body = await res.json();
      resumeHash = body.resume_hash;
      out.push(...body.data);
    }
  } catch {
    return null;
  }
  return { resumeHash, results: out };
}

/**
 * Score jobs with the backend's fit score; when it can't (offline or no resume) use the
 * engine's basic rule score and say so in `scoreSource`.
 */
export async function scoreJobs(jobs, profile, { apiBaseUrl = API_BASE_URL, thresholds } = {}) {
  const t = thresholds || (await loadYaml('config/scoring.yaml').catch(() => null))?.thresholds || DEFAULT_THRESHOLDS;
  const fit = jobs.length ? await fetchFitScores(jobs, apiBaseUrl) : null;
  const scored = jobs.map((job, i) => {
    const r = fit?.results[i];
    if (r) {
      return {
        ...job,
        combinedScore: r.score,
        scoreSource: 'fit',
        scoreParts: r.parts,
        matchedSkills: r.matched_skills,
        missingSkills: r.missing_skills,
        resumeHash: fit.resumeHash,
        verdict: verdictFor(r.score, t),
      };
    }
    const basic = profile ? scoreDeterministic(job, profile).relevanceScore : (job.relevanceScore ?? 0);
    return {
      ...job,
      combinedScore: basic,
      scoreSource: 'basic',
      scoreParts: null,
      matchedSkills: [],
      missingSkills: [],
      resumeHash: null,
      verdict: verdictFor(basic, t),
    };
  });
  return { jobs: scored, resumeHash: fit?.resumeHash ?? null };
}

let tmpSeq = 0;

/** Write JSON via a temp file and rename, so readers never see a half-written file. */
export async function writeJsonAtomic(path, data) {
  await mkdir(dirname(path), { recursive: true });
  // One temp file per call: a scan and a rescore writing the same file must not share one.
  const tmp = `${path}.${process.pid}.${++tmpSeq}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  // Windows refuses to replace a file while anyone reads it (EPERM/EBUSY); reads are short, so wait.
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(tmp, path);
    } catch (err) {
      if (attempt >= 50 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) {
        await rm(tmp, { force: true });
        throw err;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

// ---------------------------------------------------------------------------
// Rescoring saved jobs (resume changed, or backend back after "basic" scores)
// ---------------------------------------------------------------------------

const state = { running: false, done: 0, total: 0, resumeHash: null, gen: 0 };
let chain = Promise.resolve();

export function getRescoreStatus() {
  return { running: state.running, done: state.done, total: state.total, resumeHash: state.resumeHash };
}

/**
 * Rescore every saved job. One run at a time: a call while a run is going cancels it
 * (it stops before writing) and a fresh run starts with the latest resume.
 */
export function rescoreSavedJobs({ reason = 'manual', apiBaseUrl = API_BASE_URL } = {}) {
  const gen = ++state.gen;
  state.running = true;
  chain = chain
    .then(() => (gen === state.gen ? runRescore(gen, apiBaseUrl) : undefined))
    .catch((err) => console.error(`[Fletch Engine] rescore (${reason}) failed:`, err.message))
    .finally(() => { if (gen === state.gen) state.running = false; });
  return chain;
}

/** Stop a running rescore before it writes: a scan is about to replace the saved jobs. */
export function cancelRescore() {
  state.gen++;
  state.running = false;
}

async function readPipeline(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function runRescore(gen, apiBaseUrl) {
  const paths = PIPELINE_FILES.map((f) => join(ROOT, f)).filter((p) => existsSync(p));
  const byUrl = new Map();
  for (const p of paths) for (const j of (await readPipeline(p)).jobs || []) if (j?.url && !byUrl.has(j.url)) byUrl.set(j.url, j);
  const jobs = [...byUrl.values()];
  Object.assign(state, { done: 0, total: jobs.length });

  // Same rule as the scan: only a profile with `target` holds preferences.
  const profile = await loadProfile().then((p) => (p?.target ? p : null)).catch(() => null);
  const thresholds = (await loadYaml('config/scoring.yaml').catch(() => null))?.thresholds;
  const scored = new Map();
  let resumeHash = null;
  for (let i = 0; i < jobs.length; i += BATCH) {
    if (gen !== state.gen) return;
    const out = await scoreJobs(jobs.slice(i, i + BATCH), profile, { apiBaseUrl, thresholds });
    for (const j of out.jobs) scored.set(j.url, j);
    resumeHash = out.resumeHash ?? resumeHash;
    state.done = Math.min(jobs.length, i + BATCH);
  }
  if (gen !== state.gen) return;

  // Re-read each file at write time so a scan that finished meanwhile is not overwritten.
  for (const p of paths) {
    const pipeline = await readPipeline(p);
    pipeline.jobs = (pipeline.jobs || []).map((j) => {
      const s = scored.get(j?.url);
      return s ? { ...j, ...Object.fromEntries(SCORE_FIELDS.map((k) => [k, s[k]])) } : j;
    });
    pipeline.jobs.sort((a, b) => (b.combinedScore ?? 0) - (a.combinedScore ?? 0));
    await writeJsonAtomic(p, pipeline);
  }
  try {
    await new XlsxStore(join(ROOT, 'data/applications.xlsx'))
      .updateScores(new Map([...scored].map(([url, j]) => [url, j.combinedScore])));
  } catch (err) {
    console.error('[Fletch Engine] tracker score update skipped:', err.message);
  }
  state.resumeHash = resumeHash;
}

let lastBackendPing = 0;
let backendSeenUp = false;

/**
 * Called on the engine health poll: the first time the backend answers, and again each time
 * it comes back after being down, rescore saved jobs that carry a basic score. Fire and forget.
 * Not on every poll: a rescore that fails leaves basic scores, and retrying it every 30 s
 * buried the backend in queued requests.
 */
export async function rescoreBasicJobsIfBackendBack({ apiBaseUrl = API_BASE_URL } = {}) {
  if (state.running || Date.now() - lastBackendPing < 30_000 || !existsSync(join(ROOT, 'data/resume/resume.md'))) return false;
  lastBackendPing = Date.now();
  try {
    const res = await fetch(`${apiBaseUrl}/health`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(`health ${res.status}`);
  } catch {
    backendSeenUp = false;
    return false;
  }
  if (backendSeenUp) return false;
  backendSeenUp = true;
  let hasBasic = false;
  for (const f of PIPELINE_FILES) {
    const p = join(ROOT, f);
    if (!existsSync(p)) continue;
    if (((await readPipeline(p)).jobs || []).some((j) => j && j.scoreSource !== 'fit')) { hasBasic = true; break; }
  }
  if (!hasBasic) return false;
  rescoreSavedJobs({ reason: 'backend-back', apiBaseUrl });
  return true;
}
