import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = fileURLToPath(new URL('../../engine/', import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'fletch-tailor-'));
mkdirSync(join(TMP, 'data/resume'), { recursive: true });
mkdirSync(join(TMP, 'config'), { recursive: true });
cpSync(join(ENGINE, 'modes'), join(TMP, 'modes'), { recursive: true });
copyFileSync(join(ENGINE, 'config/profile.example.yaml'), join(TMP, 'config/profile.yaml'));
// No config/portfolio.yaml on purpose: tailoring must work without it.
process.env.FLETCH_ROOT = TMP;

const { tailorForJob } = await import('../../engine/tailor.mjs');
const { getCachedReview, resumeHash } = await import('../../engine/lib/review.mjs');
const { server } = await import('../../engine/server.mjs');

const RESUME = '# Priya\n## Experience\nData Analyst, Acme, Jan 2022 - Present\n- Built SQL reporting and Power BI dashboards\n## Skills\nSQL, Python, Power BI\n';
const JOB = { url: 'https://jobs.example.com/da/2', title: 'Data Analyst', company: 'Z', description: 'SQL and Airflow' };
const resumePath = join(TMP, 'data/resume/resume.md');
const PORT = 4177;

let testServer;
test.before(async () => {
  await new Promise((r) => { testServer = server.listen(PORT, '127.0.0.1', r); });
});
test.after(async () => {
  await new Promise((r) => testServer.close(r));
});

test('POST /api/jobs/:url/tailor with no master resume -> 409 RESUME_MISSING', async () => {
  rmSync(resumePath, { force: true });
  const res = await fetch(`http://127.0.0.1:${PORT}/api/jobs/${encodeURIComponent(JOB.url)}/tailor`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: JOB.title, company: JOB.company }),
  });
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { code: 'RESUME_MISSING', error: 'Upload your resume first' });
});

test('tailoring without portfolio.yaml succeeds, returns a review and caches it', async () => {
  writeFileSync(resumePath, RESUME);
  let prompt = '';
  const provider = {
    async generateWithRetry(systemPrompt) {
      prompt = systemPrompt;
      return JSON.stringify({
        resume: {
          summary: 'Data analyst.',
          skills: { Languages: ['SQL', 'Python'] },
          experience: [{ company: 'Acme', role: 'Data Analyst', dates: 'Jan 2022 - Present', bullets: ['Built SQL reporting'] }],
          projects: [],
          education: [],
        },
        coverLetter: 'Dear Hiring Team,\n\nI build SQL reporting.',
        keywordReport: { matched: ['SQL'], missing: ['Airflow'] },
        review: {
          score: 70,
          verdict: 'Apply',
          fits: [{ resume_fact: 'Built SQL reporting', requirement: 'SQL' }],
          gaps: ['Airflow is required; the resume does not mention it'],
        },
      });
    },
  };
  // Stub PDF renderers: the suite must not need a Chromium download.
  const render = {
    resume: async (resume, out) => { writeFileSync(out, 'pdf'); return { pageCount: 1 }; },
    cover: async (text, identity, out) => writeFileSync(out, 'pdf'),
  };
  const meta = await tailorForJob(JOB, { provider, render });
  assert.match(prompt, /PROJECT FACT BANK[^\n]*\n\n\[\]/);
  assert.deepEqual(meta.projectsUsed, []);
  assert.equal(meta.review.verdict, 'Apply');
  assert.equal(meta.review.resumeHash, resumeHash(RESUME));
  assert.ok(existsSync(meta.resumePdfPath));
  const cached = getCachedReview(JOB.url, resumeHash(RESUME));
  assert.equal(cached.verdict, 'Apply');
  assert.deepEqual(cached.fits, meta.review.fits);
});
