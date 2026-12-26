import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = fileURLToPath(new URL('../../engine/', import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'fletch-review-'));
mkdirSync(join(TMP, 'data/resume'), { recursive: true });
mkdirSync(join(TMP, 'config'), { recursive: true });
cpSync(join(ENGINE, 'modes'), join(TMP, 'modes'), { recursive: true });
process.env.FLETCH_ROOT = TMP;

const { reviewJob, getCachedReview, saveReview, resumeHash } = await import('../../engine/lib/review.mjs');
const { server } = await import('../../engine/server.mjs');
// The suite must not depend on keys in a local .env.
for (const k of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'TAILOR_PROVIDER']) delete process.env[k];

const RESUME = '# Priya\n## Experience\nData Analyst, Acme, Jan 2022 - Present\n- Built SQL reporting and Power BI dashboards\n## Skills\nSQL, Python, Power BI\n';
const JOB = { url: 'https://jobs.example.com/da/1', title: 'Data Analyst', company: 'Z', description: 'SQL, Kubernetes, Airflow' };
const resumePath = join(TMP, 'data/resume/resume.md');
const PORT = 4176;
const BASE = `http://127.0.0.1:${PORT}`;
const enc = encodeURIComponent(JOB.url);

function stubProvider() {
  const p = {
    calls: 0,
    async generateWithRetry() {
      p.calls++;
      return JSON.stringify({
        score: 72,
        verdict: 'Apply',
        fits: [
          { resume_fact: 'Built SQL reporting', requirement: 'SQL' },
          { resume_fact: 'Kubernetes clusters in production', requirement: 'Kubernetes' },
        ],
        gaps: ['Airflow is required; the resume does not mention it'],
      });
    },
  };
  return p;
}

let testServer;
test.before(async () => {
  writeFileSync(join(TMP, 'data/pipeline.json'), JSON.stringify({ jobs: [JOB] }));
  await new Promise((r) => { testServer = server.listen(PORT, '127.0.0.1', r); });
});
test.after(async () => {
  await new Promise((r) => testServer.close(r));
});

test('review: first call asks the AI, second is cached; ungrounded fits are dropped', async () => {
  writeFileSync(resumePath, RESUME);
  const provider = stubProvider();
  const first = await reviewJob(JOB, { provider });
  assert.equal(first.cached, false);
  assert.equal(first.score, 72);
  assert.equal(first.verdict, 'Apply');
  assert.equal(first.resumeHash, resumeHash(RESUME));
  assert.equal(first.fits.length, 1);
  assert.match(first.fits[0], /SQL reporting/);
  assert.ok(!first.fits.join(' ').includes('Kubernetes'));
  assert.deepEqual(first.gaps, ['Airflow is required; the resume does not mention it']);
  assert.ok(!Number.isNaN(Date.parse(first.reviewedAt)));

  const second = await reviewJob(JOB, { provider });
  assert.equal(second.cached, true);
  assert.equal(provider.calls, 1);
  assert.deepEqual({ ...second, cached: false }, first);
});

test('review: a changed resume is a new cache key', async () => {
  writeFileSync(resumePath, `${RESUME}\nTableau`);
  const provider = stubProvider();
  const r = await reviewJob(JOB, { provider });
  assert.equal(r.cached, false);
  assert.equal(provider.calls, 1);
  assert.notEqual(r.resumeHash, resumeHash(RESUME));
  assert.equal(getCachedReview(JOB.url, resumeHash(RESUME)) !== null, true);
});

test('review: no resume -> RESUME_MISSING, no key -> NO_AI_KEY', async () => {
  rmSync(resumePath);
  await assert.rejects(reviewJob(JOB, { provider: stubProvider() }), (e) => e.code === 'RESUME_MISSING' && e.status === 409);
  writeFileSync(resumePath, RESUME);
  await assert.rejects(reviewJob({ ...JOB, url: 'https://jobs.example.com/other' }), (e) => e.code === 'NO_AI_KEY' && e.status === 409);
});

test('GET /api/jobs/:url/review: 404 NO_REVIEW when nothing is cached, the review when it is', async () => {
  writeFileSync(resumePath, RESUME);
  const other = encodeURIComponent('https://jobs.example.com/not-reviewed');
  const miss = await fetch(`${BASE}/api/jobs/${other}/review`);
  assert.equal(miss.status, 404);
  assert.equal((await miss.json()).code, 'NO_REVIEW');

  const hit = await fetch(`${BASE}/api/jobs/${enc}/review`);
  assert.equal(hit.status, 200);
  const body = await hit.json();
  assert.equal(body.verdict, 'Apply');
  assert.equal(body.cached, true);
});

test('POST /api/jobs/:url/review maps errors to 409', async () => {
  const fresh = encodeURIComponent('https://jobs.example.com/fresh');
  const noKey = await fetch(`${BASE}/api/jobs/${fresh}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noKey.status, 409);
  const noKeyBody = await noKey.json();
  assert.equal(noKeyBody.code, 'NO_AI_KEY');
  assert.equal(noKeyBody.error, 'Add ANTHROPIC_API_KEY or GEMINI_API_KEY to engine/.env, then restart the job engine');

  rmSync(resumePath);
  const noResume = await fetch(`${BASE}/api/jobs/${fresh}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noResume.status, 409);
  assert.equal((await noResume.json()).code, 'RESUME_MISSING');
});

test('GET /api/jobs/:url still returns the job', async () => {
  const res = await fetch(`${BASE}/api/jobs/${enc}`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).job.url, JOB.url);
});

test('saveReview writes data/generated/reviews/<url hash>-<resume hash>.json', async () => {
  const review = { score: 50, verdict: 'Maybe', fits: [], gaps: [], reviewedAt: new Date().toISOString(), resumeHash: 'abcdef0123456789' };
  await saveReview('https://x/1', review);
  assert.deepEqual(getCachedReview('https://x/1', 'abcdef0123456789'), { ...review, cached: true });
});
