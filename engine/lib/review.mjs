// On-demand AI fit review of one job, cached per (job url, resume text).
// Never called during a scan: only when the user asks, or as part of tailoring.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './config.mjs';
import { extractJson } from './extract-json.mjs';
import { loadTrustedFactBank } from './truth-guard.mjs';
import { selectProvider, untrustedJobText } from '../tailor.mjs';

const VERDICTS = ['Apply', 'Maybe', 'Skip'];
const STOP = new Set(['the', 'and', 'for', 'with', 'using', 'from', 'into', 'over', 'that', 'this', 'its', 'our', 'was', 'were', 'are']);

export class ReviewError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
/** Same as the backend's resume_hash: sha256 of the resume text, first 16 hex chars. */
export const resumeHash = (text) => sha(text).slice(0, 16);
const resumePath = () => join(ROOT, 'data/resume/resume.md');
const cacheFile = (jobUrl, hash) => join(ROOT, 'data/generated/reviews', `${sha(String(jobUrl)).slice(0, 16)}-${hash}.json`);

/** The master resume text, or null when none has been uploaded. */
export function readMasterResume() {
  return existsSync(resumePath()) ? readFileSync(resumePath(), 'utf8') : null;
}

export function getCachedReview(jobUrl, hash) {
  const f = cacheFile(jobUrl, hash);
  if (!existsSync(f)) return null;
  try {
    return { ...JSON.parse(readFileSync(f, 'utf8')), cached: true };
  } catch {
    return null;
  }
}

export async function saveReview(jobUrl, review) {
  const f = cacheFile(jobUrl, review.resumeHash);
  await mkdir(join(ROOT, 'data/generated/reviews'), { recursive: true });
  const { cached, ...stored } = review;
  await writeFile(f, JSON.stringify(stored, null, 2));
}

function words(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
}

/** A resume fact is grounded when every meaningful word of it is in the fact bank. */
function grounded(fact, trustedWords) {
  const ws = words(fact).filter((w) => w.length >= 3 && !STOP.has(w));
  return ws.length > 0 && ws.every((w) => trustedWords.has(w));
}

/**
 * Turn the model's JSON into a Review, dropping any fit whose resume fact the
 * resume (and portfolio) can't back up.
 */
export function normalizeReview(parsed, factBank, hash) {
  const trustedWords = new Set(words(factBank.normalizedTrusted));
  const fits = (Array.isArray(parsed?.fits) ? parsed.fits : [])
    .filter((f) => f && typeof f === 'object' && grounded(f.resume_fact, trustedWords))
    .map((f) => (f.requirement ? `${f.resume_fact} — ${f.requirement}` : String(f.resume_fact)))
    .slice(0, 5);
  const gaps = (Array.isArray(parsed?.gaps) ? parsed.gaps : []).filter((g) => typeof g === 'string' && g.trim()).slice(0, 5);
  const score = Math.max(0, Math.min(100, Math.round(Number(parsed?.score) || 0)));
  const verdict = VERDICTS.includes(parsed?.verdict) ? parsed.verdict : score >= 60 ? 'Apply' : score >= 50 ? 'Maybe' : 'Skip';
  return { score, verdict, fits, gaps, reviewedAt: new Date().toISOString(), resumeHash: hash, cached: false };
}

/** Review one job against the master resume: cached result, or one AI call. */
export async function reviewJob(job, { provider } = {}) {
  const resume = readMasterResume();
  if (resume === null) throw new ReviewError('RESUME_MISSING', 'Upload your resume first');
  const hash = resumeHash(resume);
  const cached = getCachedReview(job.url, hash);
  if (cached) return cached;

  if (!provider) {
    try {
      provider = selectProvider();
    } catch {
      throw new ReviewError('NO_AI_KEY', 'Add ANTHROPIC_API_KEY or GEMINI_API_KEY to engine/.env, then restart the job engine');
    }
  }
  const template = await readFile(join(ROOT, 'modes/review-fit.md'), 'utf8');
  const systemPrompt = [
    template,
    '\n## MASTER RESUME (the only source of facts about the candidate)\n',
    resume,
    `\n## THIS JOB\nCompany: ${job.company || ''}\nTitle: ${job.title || ''}\nLocation: ${job.location || 'unstated'}\n`,
  ].join('\n');
  const raw = await provider.generateWithRetry(systemPrompt, untrustedJobText(job));
  const review = normalizeReview(extractJson(raw), await loadTrustedFactBank(), hash);
  await saveReview(job.url, review);
  return review;
}
