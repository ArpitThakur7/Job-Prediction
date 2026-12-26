// Auto-apply: picks high-fit jobs, gets a resume and form answers for each, and
// opens every application form filled in its own browser tab. The writing comes
// from an AI key, or from an agent (Claude Code, Antigravity) through apply.mjs.
// It never sends a form: the user checks each tab and sends it themselves.
//
// Item states: queued, tailoring, writing (an agent's turn), answers (the user's
// turn), opening, ready, applied, failed, skipped.
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { chromium } from 'playwright';
import { ROOT, loadProfile, loadYaml } from './config.mjs';
import { detectAts, openAndFill, readFormQuestions } from './ats/index.mjs';
import { PIPELINE_FILES, scoreJobs, writeJsonAtomic } from './scoring.mjs';
import { findContacts } from './contacts.mjs';
import { buildSystemPrompt, finalizeTailoredJob, slugFor, tailorForJob } from '../tailor.mjs';
import { INDIA_CITIES } from './filter.mjs';
import { huntDir } from './job-hunt.mjs';
import { isRemote, isSenior, locationPattern } from './job-search.mjs';
import { fits, loadAnswers, saveAnswer, splitAnswers } from './answers.mjs';
import { readPosting } from './posting.mjs';

export const DEFAULT_SETTINGS = {
  minScore: 80,
  maxJobs: 10,
  maxPerCompany: 2,
  // 'tailored': a new resume written for each job. 'master': the user's own PDF, no writer needed.
  resumeMode: 'tailored',
  attachCoverLetter: true,
  // Only Greenhouse, Lever and Ashby: the forms the filler knows. Off also opens other sites, unfilled.
  knownAtsOnly: true,
  sources: [],
  skipCompanies: [],
  findContacts: true,
  // Where the user can work, e.g. ['India', 'remote']. Empty means anywhere.
  locations: [],
  entryLevelOnly: true,
};

const hasAiKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY);

const SETTINGS_FILE = 'config/autopilot.yaml';
const logPath = () => join(ROOT, 'data/autopilot.json');

/** The user's own resume for this role: data/resume/resume.pdf, or the closest of the Job Hunt folder's role CVs. */
export async function masterResumePdf(title = '') {
  const own = join(ROOT, 'data/resume/resume.pdf');
  if (existsSync(own)) return own;
  const dir = join(huntDir(), 'CV');
  const pdfs = existsSync(dir) ? (await readdir(dir)).filter((f) => /_CV(_\w+)?\.pdf$/.test(f)) : [];
  const role = /data engineer|etl|pipeline|big data/i.test(title) ? /DataEngineering/i : /analy|data scien/i.test(title) ? /DataScience/i : /AIML/i;
  const pick = pdfs.find((f) => role.test(f)) || pdfs[0];
  return pick ? join(dir, pick) : null;
}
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
    locations: list(s.locations),
    entryLevelOnly: Boolean(s.entryLevelOnly),
    // Who writes: 'agent' (Claude Code or Antigravity) or 'api' (a key in engine/.env).
    writer: ['agent', 'api'].includes(s.writer) ? s.writer : hasAiKey() ? 'api' : 'agent',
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

/** False when the title is senior or level 2 and up, or the post asks for 2 or more years of experience. */
export function isEntryLevel({ title = '', description = '' }) {
  const t = title.replace(/_/g, ' ');
  if (isSenior({ title: t }) || /\b(director|manager|vp|vice president|head|II|III|IV|V)\b/i.test(t) || /\b[2-9]\b(?!\s*(to|-|–)\s*\d)/.test(t)) return false;
  // "0 to 2 years" asks for 0. Above 15 it is the company talking about itself.
  const asksYears = (text, needsWord) =>
    [...text.matchAll(/(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)/gi)].some((m) => {
      const around = text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40);
      return Number(m[1]) >= 2 && Number(m[1]) <= 15 && (!needsWord || /experience|\bexp\b/i.test(around));
    });
  if (/\b(extensive|several|many|multiple) years\b.{0,60}\bexperience\b/i.test(description)) return false;
  return !asksYears(t, false) && !asksYears(description, true);
}

/** Whether a job is somewhere the user can work. "remote" covers remote jobs that name no place. */
export function inPlaces(job, places) {
  if (!places.length) return true;
  const where = String(job.location || '');
  const named = places.filter((p) => p.toLowerCase() !== 'remote');
  if (named.some((p) => locationPattern(p).test(where) || (p.toLowerCase() === 'india' && INDIA_CITIES.test(where.toLowerCase())))) return true;
  if (named.length === places.length || !isRemote(job)) return false;
  return !where.replace(/remote|worldwide|anywhere|global(ly)?|wfh|work from home|full[- ]?time|in the world/gi, '').replace(/[^\p{L}]+/gu, '');
}

/** The jobs a run would prepare, best fit first. `skipUrls` are ones already prepared or applied to. */
export function pickJobs(jobs, settings, skipUrls = new Set()) {
  const sources = settings.sources.map((s) => s.toLowerCase());
  const skip = settings.skipCompanies.map((c) => c.toLowerCase());
  const perCompany = new Map();
  const picked = [];
  for (const job of [...jobs].sort((a, b) => scoreOf(b) - scoreOf(a))) {
    if (picked.length >= settings.maxJobs || scoreOf(job) < settings.minScore) break;
    if (!job?.url || skipUrls.has(job.url)) continue;
    if (settings.knownAtsOnly && detectAts(job).name === 'generic') continue;
    if (sources.length && !sources.includes(String(job.source || job.ats || '').toLowerCase())) continue;
    const company = String(job.company || '').trim().toLowerCase();
    if (skip.some((s) => company.includes(s))) continue;
    if (!inPlaces(job, settings.locations) || (settings.entryLevelOnly && !isEntryLevel(job))) continue;
    const n = perCompany.get(company) || 0;
    if (n >= settings.maxPerCompany) continue;
    perCompany.set(company, n + 1);
    picked.push(job);
  }
  return picked;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

// Lever and Ashby list their questions only on the form. A form that can't be read just has no questions here.
async function readForms(jobs) {
  if (!jobs.length) return [];
  const headless = await chromium.launch();
  try {
    return await mapLimit(jobs, 3, (job) => readFormQuestions(headless, job).catch(() => []));
  } finally {
    await headless.close();
  }
}

/**
 * The jobs to prepare, checked against their full posts: closed ones, ones that ask for experience,
 * and ones that score lower on the whole text are replaced by the next best.
 */
export async function selectJobs(jobs, settings, skipUrls = new Set(), { read = readPosting, score = scoreJobs, forms = readForms } = {}) {
  const wide = { ...settings, maxJobs: settings.maxJobs * 3, maxPerCompany: settings.maxPerCompany * 3 };
  const candidates = pickJobs(jobs, wide, skipUrls);
  const posts = await mapLimit(candidates, 4, (job) => read(job));
  const full = candidates.map((job, i) => ({ ...job, description: posts[i].description }));
  const { jobs: scored } = await score(full, null);
  const rescored = full.map((job, i) => (scored[i]?.scoreSource === 'fit' ? scored[i] : job)); // a basic score is another scale
  const kept = new Set(pickJobs(rescored.filter((_, i) => !posts[i].closed), settings).map((j) => j.url));

  const picked = [];
  const skipped = [];
  rescored.forEach((job, i) => {
    const { url, company, title } = job;
    if (kept.has(url)) return picked.push({ job, questions: posts[i].questions });
    const reason = posts[i].closed ? 'closed' : scoreOf(job) < settings.minScore ? 'below-score' : settings.entryLevelOnly && !isEntryLevel(job) ? 'experience' : null;
    if (reason) skipped.push({ url, company, title, reason, score: scoreOf(job) });
  });
  picked.sort((a, b) => scoreOf(b.job) - scoreOf(a.job));
  const unread = picked.filter((p) => !p.questions);
  const read2 = await forms(unread.filter((p) => detectAts(p.job).name !== 'generic').map((p) => p.job));
  unread.forEach((p) => { p.questions = []; });
  unread.filter((p) => detectAts(p.job).name !== 'generic').forEach((p, i) => { p.questions = read2[i]; });
  return { picked, skipped };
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
function editLog(edit) {
  const next = logChain.then(async () => {
    const log = await readLog();
    edit(log);
    await writeJsonAtomic(logPath(), log);
  });
  logChain = next.catch((err) => console.warn(`[auto-apply] progress not saved: ${err.message}`));
  return logChain;
}
const updateLog = (url, patch) => editLog((log) => { log.jobs[url] = { ...log.jobs[url], ...patch }; });

/** Jobs auto-apply must not open again: prepared, applied to or skipped before, here or in the tracker. */
export async function doneUrls(store) {
  const done = new Set();
  for (const [url, entry] of Object.entries((await readLog()).jobs)) if (['ready', 'applied', 'skipped'].includes(entry.state)) done.add(url);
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

let run = { selecting: false, startedAt: null, finishedAt: null, settings: null, items: [], skipped: [] };
let browser = null;
const saveRun = () => editLog((log) => { log.run = run; });

const WORKING = ['queued', 'tailoring', 'opening'];
/** The run as the app shows it. `running` is true while the engine itself is busy. */
export const getRun = () => ({
  ...run,
  running: run.selecting || run.items.some((i) => WORKING.includes(i.state)),
  items: run.items.map(({ job: _job, questions: _questions, fill = [], ...item }) => ({ ...item, answers: fill.map(({ question, answer, from }) => ({ label: question.label, answer, from })) })),
});

/** Brings back the last run after a restart. Its browser tabs are gone, so half-done ones need opening again. */
export async function loadRun() {
  const saved = (await readLog()).run;
  if (!saved) return;
  run = { ...saved, selecting: false };
  for (const item of run.items) {
    if (WORKING.includes(item.state)) Object.assign(item, { state: 'failed', error: 'The job engine stopped before this was ready.' });
  }
}

function findItem(url, state) {
  const item = run.items.find((i) => i.url === url);
  if (!item) throw userError('NOT_IN_RUN', 'That job is not in the current run', 404);
  if (state && item.state !== state) throw userError('WRONG_STATE', `That job is "${item.state}", not "${state}"`);
  return item;
}

export async function markApplied(url, store) {
  const item = run.items.find((i) => i.url === url);
  if (item) item.state = 'applied';
  const job = item?.job || (await loadAllJobs()).find((j) => j.url === url) || { url, company: item?.company, title: item?.title };
  await updateLog(url, { state: 'applied', appliedAt: new Date().toISOString() });
  await saveRun();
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

async function openInBrowser(item, store) {
  if (!browser?.isConnected()) browser = await chromium.launch({ headless: false });
  const { page, ats, filled, needsReview } = await openAndFill(browser, item.job, {
    profile: await loadProfile(),
    resumePath: item.resumePath,
    coverLetterPath: item.coverLetterPath,
    answers: item.fill,
  });
  watchForSent(page, item.url, store);
  return { ats, filled, needsReview };
}

/** What a run touches outside this module. Tests replace these, so no browser, network or AI is used. */
export const deps = { selectJobs, open: openInBrowser, tailorForJob, findContacts, render: undefined };

let openChain = Promise.resolve(); // one form at a time
function queueOpen(item, store) {
  Object.assign(item, { state: 'opening', error: undefined });
  openChain = openChain.then(async () => {
    if (item.state !== 'opening') return;
    try {
      const { ats, filled, needsReview } = await deps.open(item, store);
      Object.assign(item, { state: 'ready', ats, filled, needsReview });
      await updateLog(item.url, { company: item.company, title: item.title, score: item.score, state: 'ready', preparedAt: new Date().toISOString(), ats, filled, needsReview, resumePath: item.resumePath });
      await setTrackerStatus(store, item.job, 'prepared');
      if (run.settings?.findContacts) item.contacts = await deps.findContacts(item.job).catch(() => null);
    } catch (err) {
      fail(item, err);
    }
    await saveRun();
  });
}

const fail = (item, err) => Object.assign(item, { state: 'failed', error: err.message.split('\n')[0] });

/** Takes the resume and drafted answers, then asks the user what only they can say, or opens the form. */
async function useDraft(item, meta, store) {
  const identity = (await loadProfile()).identity;
  const { fill, ask } = splitAnswers(item.questions, meta.answers || [], await loadAnswers(), identity);
  Object.assign(item, {
    resumePath: meta.resumePdfPath,
    coverLetterPath: run.settings.attachCoverLetter ? meta.coverPdfPath : null,
    fill,
    ask,
    state: 'answers',
  });
  if (!ask.length) queueOpen(item, store);
  await saveRun();
}

async function prepare(item, store) {
  try {
    if (run.settings.resumeMode === 'master') return await useDraft(item, { resumePdfPath: await masterResumePdf(item.title) }, store);
    const existing = await findTailoredMeta(item.url);
    if (existing) return await useDraft(item, existing, store);
    if (run.settings.writer === 'agent') {
      item.state = 'writing';
      return await saveRun();
    }
    item.state = 'tailoring';
    await useDraft(item, await deps.tailorForJob(item.job, { questions: item.questions }), store);
  } catch (err) {
    fail(item, err);
    await saveRun();
  }
}

/** Starts a run in the background and returns its first state. Poll getRun() for progress. `writer` overrides the setting for this run. */
export async function startRun(store, { writer } = {}) {
  if (getRun().running) throw userError('ALREADY_RUNNING', 'Auto-apply is already running');
  const saved = await loadSettings();
  const settings = writer ? normalizeSettings({ ...saved, writer }) : saved;
  if (settings.resumeMode === 'master' && !(await masterResumePdf())) {
    throw userError('MASTER_PDF_MISSING', 'Put your resume PDF at engine/data/resume/resume.pdf, or switch to "New resume for each job"');
  }
  const waiting = run.items.filter((i) => ['writing', 'answers', 'ready'].includes(i.state)); // not sent yet, so not lost
  run = { selecting: true, startedAt: new Date().toISOString(), finishedAt: null, settings, items: waiting, skipped: [], error: undefined };
  const current = run;
  (async () => {
    const skip = new Set([...(await doneUrls(store)), ...waiting.map((i) => i.url)]);
    const { picked, skipped } = await deps.selectJobs(await loadAllJobs(), settings, skip);
    const fresh = picked.map(({ job, questions }) => ({
      url: job.url, slug: slugFor(job.company, job.title, job.url), company: job.company, title: job.title, location: job.location, score: scoreOf(job), state: 'queued', job, questions, ask: [], fill: [],
    }));
    Object.assign(current, { items: [...fresh, ...waiting], skipped, selecting: false });
    for (const item of fresh) await prepare(item, store);
  })()
    .catch((err) => {
      console.error('[auto-apply]', err);
      current.error = err.message.split('\n')[0];
    })
    .finally(async () => {
      Object.assign(current, { selecting: false, finishedAt: new Date().toISOString() });
      await saveRun();
    });
  return getRun();
}

/** The next job an agent should write for, or null. Writes the prompt file it reads. */
export async function nextPacket() {
  const item = run.items.find((i) => i.state === 'writing');
  if (!item) return null;
  const dir = join(ROOT, 'data/queue', item.slug);
  const promptPath = join(dir, 'prompt.md');
  const draftPath = join(dir, 'draft.json');
  await mkdir(dir, { recursive: true });
  const { systemPrompt, jdText } = await buildSystemPrompt(item.job, { questions: item.questions });
  await writeFile(promptPath, `${systemPrompt}\n\n${jdText}\n\nWrite only the JSON object described above to this file: ${draftPath}\n`, 'utf8');
  return { url: item.url, slug: item.slug, company: item.company, title: item.title, promptPath, draftPath };
}

const accepting = new Set();
/** Checks an agent's draft, builds the PDFs, and moves the job on. A bad draft leaves the job waiting. */
export async function acceptDraft(url, draft, store) {
  const item = findItem(url, 'writing');
  if (accepting.has(url)) throw userError('BUSY', 'That draft is already being checked');
  accepting.add(url);
  try {
    let meta;
    try {
      meta = await finalizeTailoredJob(item.job, draft, { questions: item.questions, ...(deps.render && { render: deps.render }) });
    } catch (err) {
      if (err.code && err.status) throw err;
      throw userError('BAD_DRAFT', `Draft not accepted: ${err.message.split('\n')[0]}`, 422);
    }
    await useDraft(item, meta, store);
    return { state: item.state, ask: item.ask.length, violations: meta.truthReport.violations };
  } finally {
    accepting.delete(url);
  }
}

/** Records the user's answer and saves it for the next form. `null` leaves the question to them, in the form. */
export async function answerQuestion(url, questionId, value, store) {
  const item = findItem(url, 'answers');
  const entry = item.ask.find((a) => a.question.id === questionId);
  if (!entry) throw userError('NO_QUESTION', 'That question is already answered', 404);
  if (value !== null) {
    if (!fits(entry.question, value)) throw userError('BAD_ANSWER', "That isn't one of the answers this form takes", 400);
    await saveAnswer(entry.question, value);
    item.fill.push({ question: entry.question, answer: value, from: 'you' });
  }
  item.ask = item.ask.filter((a) => a !== entry);
  if (!item.ask.length) queueOpen(item, store);
  await saveRun();
}

/** Opens a job's form again: its tab was closed, or it failed. */
export async function reopen(url, store) {
  const item = findItem(url);
  if (!['ready', 'failed'].includes(item.state)) throw userError('WRONG_STATE', `That job is "${item.state}"`);
  if (item.resumePath) {
    queueOpen(item, store);
    return saveRun();
  }
  Object.assign(item, { state: 'queued', error: undefined });
  return prepare(item, store);
}

/** Leaves a job out of this run and later ones. The user can still apply from the job feed. */
export async function skipJob(url) {
  const item = findItem(url);
  item.state = 'skipped';
  await updateLog(url, { company: item.company, title: item.title, state: 'skipped' });
  await saveRun();
}
