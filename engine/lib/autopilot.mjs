// Auto-apply: picks high-fit jobs, readies a resume for each, and opens every
// application form filled in its own browser tab. It never sends a form: the
// user checks each tab and sends it themselves.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { chromium } from 'playwright';
import { ROOT, loadProfile, loadYaml } from './config.mjs';
import { detectAts, openAndFill } from './ats/index.mjs';
import { PIPELINE_FILES, writeJsonAtomic } from './scoring.mjs';
import { findContacts } from './contacts.mjs';
import { tailorForJob } from '../tailor.mjs';

export const DEFAULT_SETTINGS = {
  minScore: 80,
  maxJobs: 10,
  maxPerCompany: 2,
  // 'tailored': a new resume written for each job. 'master': data/resume/resume.pdf as it is.
  resumeMode: 'tailored',
  attachCoverLetter: true,
  // Only Greenhouse, Lever and Ashby: the forms the filler knows. Off also opens other sites, unfilled.
  knownAtsOnly: true,
  sources: [],
  skipCompanies: [],
  findContacts: true,
};

const SETTINGS_FILE = 'config/autopilot.yaml';
const logPath = () => join(ROOT, 'data/autopilot.json');
export const masterResumePdf = () => join(ROOT, 'data/resume/resume.pdf');
const userError = (code, message, status = 409) => Object.assign(new Error(message), { code, status });

export function normalizeSettings(input = {}) {
  const s = { ...DEFAULT_SETTINGS, ...input };
  const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
  return {
    minScore: int(s.minScore, 0, 100, DEFAULT_SETTINGS.minScore),
    maxJobs: int(s.maxJobs, 1, 50, DEFAULT_SETTINGS.maxJobs),
    maxPerCompany: int(s.maxPerCompany, 1, 10, DEFAULT_SETTINGS.maxPerCompany),
    resumeMode: s.resumeMode === 'master' ? 'master' : 'tailored',
    attachCoverLetter: Boolean(s.attachCoverLetter),
    knownAtsOnly: Boolean(s.knownAtsOnly),
    sources: list(s.sources),
    skipCompanies: list(s.skipCompanies),
    findContacts: Boolean(s.findContacts),
  };
}

export async function loadSettings() {
  return normalizeSettings(existsSync(join(ROOT, SETTINGS_FILE)) ? await loadYaml(SETTINGS_FILE) : {});
}

export async function saveSettings(input) {
  const settings = normalizeSettings(input);
  await writeFile(join(ROOT, SETTINGS_FILE), yaml.dump(settings), 'utf8');
  return settings;
}

const scoreOf = (j) => j.combinedScore ?? j.score ?? 0;

/** The jobs a run would prepare, best fit first. `skipUrls` are ones already prepared or applied to. */
export function pickJobs(jobs, settings, skipUrls = new Set()) {
  const sources = settings.sources.map((s) => s.toLowerCase());
  const skip = settings.skipCompanies.map((c) => c.toLowerCase());
  const perCompany = new Map();
  const picked = [];
  for (const job of [...jobs].sort((a, b) => scoreOf(b) - scoreOf(a))) {
    if (picked.length >= settings.maxJobs || scoreOf(job) < settings.minScore) break;
    if (!job?.url || skipUrls.has(job.url)) continue;
    if (settings.knownAtsOnly && detectAts(job.url).name === 'generic') continue;
    if (sources.length && !sources.includes(String(job.source || job.ats || '').toLowerCase())) continue;
    const company = String(job.company || '').trim().toLowerCase();
    if (skip.some((s) => company.includes(s))) continue;
    const n = perCompany.get(company) || 0;
    if (n >= settings.maxPerCompany) continue;
    perCompany.set(company, n + 1);
    picked.push(job);
  }
  return picked;
}

export async function loadAllJobs() {
  const byUrl = new Map();
  for (const rel of PIPELINE_FILES) {
    const path = join(ROOT, rel);
    if (!existsSync(path)) continue;
    for (const job of JSON.parse(await readFile(path, 'utf8')).jobs || []) if (job?.url && !byUrl.has(job.url)) byUrl.set(job.url, job);
  }
  return [...byUrl.values()];
}

async function readLog() {
  try {
    return JSON.parse(await readFile(logPath(), 'utf8'));
  } catch {
    return { jobs: {} };
  }
}

let logChain = Promise.resolve();
function updateLog(url, patch) {
  logChain = logChain.then(async () => {
    const log = await readLog();
    log.jobs[url] = { ...log.jobs[url], ...patch };
    await writeJsonAtomic(logPath(), log);
  });
  return logChain;
}

/** Jobs auto-apply must not open again: prepared or applied before, here or in the tracker. */
export async function doneUrls(store) {
  const done = new Set();
  for (const [url, entry] of Object.entries((await readLog()).jobs)) if (entry.state === 'ready' || entry.state === 'applied') done.add(url);
  try {
    for (const rows of Object.values(await store.loadApplications())) {
      for (const row of rows) if (row.status && row.status !== 'discovered') done.add(row.url);
    }
  } catch {} // tracker open in Excel or missing: the log still covers this tool's own runs
  return done;
}

/** The newest tailored resume for this posting, or null. */
export async function findTailoredMeta(url) {
  const dir = join(ROOT, 'data/generated');
  if (!existsSync(dir)) return null;
  for (const d of await readdir(dir)) {
    try {
      const meta = JSON.parse(await readFile(join(dir, d, 'meta.json'), 'utf8'));
      if (meta.url === url) return meta;
    } catch {}
  }
  return null;
}

async function setTrackerStatus(store, job, status) {
  try {
    await store.mergeScannedJobs([job]);
    await store.patchRow(job.url, 'status', status);
    if (status === 'applied') await store.patchRow(job.url, 'appliedOn', new Date().toLocaleDateString('en-CA'));
  } catch (err) {
    console.warn(`[auto-apply] tracker not updated for ${job.url}: ${err.message}`);
  }
}

let run = { running: false, startedAt: null, finishedAt: null, settings: null, items: [] };
let browser = null;
export const getRun = () => run;

export async function markApplied(url, store) {
  const item = run.items.find((i) => i.url === url);
  if (item) item.state = 'applied';
  const job = (await loadAllJobs()).find((j) => j.url === url) || { url, company: item?.company, title: item?.title };
  await updateLog(url, { state: 'applied', appliedAt: new Date().toISOString() });
  await setTrackerStatus(store, job, 'applied');
}

// Confirmation text the ATS shows after the user sends the form.
const SENT_TEXT = /thank you for applying|thanks for applying|thank you for your application|application (has been |was )?(received|submitted)|we('ve| have) received your application/i;

async function watchForSent(page, url, store) {
  const shows = () => page.evaluate((src) => new RegExp(src, 'i').test(document.body?.innerText || ''), SENT_TEXT.source);
  if (await shows().catch(() => true)) return; // already on the form page, so it can't tell a send apart
  page
    .waitForFunction((src) => new RegExp(src, 'i').test(document.body?.innerText || ''), SENT_TEXT.source, { timeout: 0, polling: 2000 })
    .then(() => markApplied(url, store))
    .catch(() => {}); // tab closed before it was sent
}

async function prepOne(item, job, settings, store) {
  try {
    let resumePath = masterResumePdf();
    let coverLetterPath = null;
    if (settings.resumeMode === 'tailored') {
      item.state = 'tailoring';
      const meta = (await findTailoredMeta(job.url)) || (await tailorForJob(job));
      resumePath = meta.resumePdfPath;
      if (settings.attachCoverLetter) coverLetterPath = meta.coverPdfPath;
    }
    item.state = 'opening';
    if (!browser?.isConnected()) browser = await chromium.launch({ headless: false });
    const { page, ats, filled, needsReview } = await openAndFill(browser, job, { profile: await loadProfile(), resumePath, coverLetterPath });
    Object.assign(item, { state: 'ready', ats, filled, needsReview, resumePath });
    await updateLog(job.url, { company: job.company, title: job.title, score: scoreOf(job), state: 'ready', preparedAt: new Date().toISOString(), ats, filled, needsReview, resumePath });
    await setTrackerStatus(store, job, 'prepared');
    watchForSent(page, job.url, store);
  } catch (err) {
    Object.assign(item, { state: 'failed', error: err.message.split('\n')[0] });
    return;
  }
  if (settings.findContacts) item.contacts = await findContacts(job).catch(() => null);
}

/** Starts a run in the background and returns its first state. Poll getRun() for progress. */
export async function startRun(store) {
  if (run.running) throw userError('ALREADY_RUNNING', 'Auto-apply is already running');
  const settings = await loadSettings();
  if (settings.resumeMode === 'master' && !existsSync(masterResumePdf())) {
    throw userError('MASTER_PDF_MISSING', 'Put your resume PDF at engine/data/resume/resume.pdf, or switch to "New resume for each job"');
  }
  const jobs = pickJobs(await loadAllJobs(), settings, await doneUrls(store));
  run = {
    running: jobs.length > 0,
    startedAt: new Date().toISOString(),
    finishedAt: jobs.length ? null : new Date().toISOString(),
    settings,
    items: jobs.map((j) => ({ url: j.url, company: j.company, title: j.title, score: scoreOf(j), state: 'queued' })),
  };
  const current = run;
  (async () => {
    for (let i = 0; i < jobs.length; i++) await prepOne(current.items[i], jobs[i], settings, store);
  })()
    .catch((err) => console.error('[auto-apply]', err))
    .finally(() => Object.assign(current, { running: false, finishedAt: new Date().toISOString() }));
  return run;
}
