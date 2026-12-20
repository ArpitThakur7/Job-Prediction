import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { copyFileSync, cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The server runs against a throwaway engine root, so tests never touch the real config/ or data/.
const ENGINE = fileURLToPath(new URL('../../engine/', import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'salvo-server-'));
mkdirSync(join(TMP, 'data/resume'), { recursive: true });
cpSync(join(ENGINE, 'config'), join(TMP, 'config'), { recursive: true });
cpSync(join(ENGINE, 'modes'), join(TMP, 'modes'), { recursive: true });
copyFileSync(join(ENGINE, 'config/profile.example.yaml'), join(TMP, 'config/profile.yaml'));
rmSync(join(TMP, 'config/portfolio.yaml'), { force: true });

// Stub backend: /health answers, /match/score-jobs gives every job 77.
const BACKEND_PORT = 4199;
const backend = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/health') return res.end('{"success":true}');
    const { jobs } = JSON.parse(body || '{}');
    res.end(JSON.stringify({
      success: true,
      resume_hash: 'stubhash',
      data: (jobs || []).map((j) => ({ url: j.url, score: 77, band: 'strong', parts: {}, matched_skills: [], missing_skills: [] })),
    }));
  });
});

process.env.SALVO_ROOT = TMP;
process.env.JOB_HUNT_DIR = join(TMP, 'job-hunt');
process.env.ML_API_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const { server } = await import('../../engine/server.mjs');

const PORT = 4174; // Use test port
const BASE = `http://127.0.0.1:${PORT}`;
let testServer;

test.before(async () => {
  await new Promise((resolve) => backend.listen(BACKEND_PORT, '127.0.0.1', resolve));
  await new Promise((resolve) => {
    testServer = server.listen(PORT, '127.0.0.1', () => resolve());
  });
});

test.after(async () => {
  await new Promise((resolve) => testServer.close(() => resolve()));
  await new Promise((resolve) => backend.close(() => resolve()));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForRescore() {
  for (let i = 0; i < 100; i++) {
    const status = await (await fetch(`${BASE}/api/rescore/status`)).json();
    if (!status.running) return status;
    await sleep(20);
  }
  throw new Error('rescore did not finish');
}
const pipelineJobs = () => JSON.parse(readFileSync(join(TMP, 'data/pipeline.json'), 'utf8')).jobs;

test('GET /api/health returns online status and providers count', async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'online');
  assert.equal(data.engine, 'salvo-core');
  assert.ok(data.providersCount >= 8);
});

test('GET /api/profile returns current target and preferences', async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/profile`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.profile);
  assert.ok(Array.isArray(data.profile.target?.titles));
});

test('GET /api/applications returns spreadsheet sheets and daily log', async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/applications`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.sheets);
  assert.ok(Array.isArray(data.dailyLog));
});

test('GET /api/providers/health returns health status of registered providers', async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/providers/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.providers);
  assert.ok(Array.isArray(data.providers));
  assert.ok(data.providers.length >= 8);
  assert.equal(typeof data.healthy, 'number');
  assert.equal(typeof data.total, 'number');
});

test('GET and POST /api/scoring reads and updates scoring config', async () => {
  const getRes = await fetch(`http://127.0.0.1:${PORT}/api/scoring`);
  assert.equal(getRes.status, 200);
  const data = await getRes.json();
  assert.ok(data.scoring);
  assert.equal(data.scoring.weights, undefined);
  assert.equal(typeof data.scoring.thresholds?.apply_min, 'number');

  const postRes = await fetch(`http://127.0.0.1:${PORT}/api/scoring`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scoring: {
        thresholds: { apply_min: 70, high_confidence: 85, max_per_company: 3 },
      },
    }),
  });
  assert.equal(postRes.status, 200);
  const postData = await postRes.json();
  assert.ok(postData.ok);

  // Restore defaults
  await fetch(`http://127.0.0.1:${PORT}/api/scoring`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scoring: {
        thresholds: { apply_min: 65, high_confidence: 80, max_per_company: 3 },
      },
    }),
  });
});



test('scan runs without config/profile.yaml: no preferences asked up front', async () => {
  const profile = join(TMP, 'config/profile.yaml');
  const boards = join(TMP, 'config/boards.yaml');
  const saved = { profile: readFileSync(profile), boards: readFileSync(boards) };
  rmSync(profile);
  rmSync(join(TMP, 'data/pipeline.json'), { force: true });
  writeFileSync(boards, 'job_boards: []\ntracked_companies: []\n'); // no sources, so no network
  try {
    const res = await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 202);
    for (let i = 0; i < 100 && !existsSync(join(TMP, 'data/pipeline.json')); i++) await sleep(20);
    assert.deepEqual(pipelineJobs(), []);
  } finally {
    writeFileSync(profile, saved.profile);
    writeFileSync(boards, saved.boards);
  }
});

test('PUT /api/resume saves, answers at once and rescores saved jobs', async () => {
  writeFileSync(join(TMP, 'data/pipeline.json'), JSON.stringify({ jobs: [{ url: 'u1', title: 'Data Analyst', combinedScore: 10, scoreSource: 'basic' }] }));
  const res = await fetch(`${BASE}/api/resume`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: '# Me\n## Skills\nSQL' }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, rescoring: true });
  const status = await waitForRescore();
  assert.equal(status.resumeHash, 'stubhash');
  assert.equal(status.done, status.total);
  const [job] = pipelineJobs();
  assert.equal(job.scoreSource, 'fit');
  assert.equal(job.combinedScore, 77);
});

test('health poll rescores basic jobs once the backend answers', async () => {
  writeFileSync(join(TMP, 'data/resume/resume.md'), '# Me');
  writeFileSync(join(TMP, 'data/pipeline.json'), JSON.stringify({ jobs: [{ url: 'u2', title: 'Analyst', combinedScore: 30, scoreSource: 'basic' }] }));
  assert.equal((await fetch(`${BASE}/api/health`)).status, 200);
  for (let i = 0; i < 100 && pipelineJobs()[0].scoreSource !== 'fit'; i++) await sleep(20);
  await waitForRescore();
  assert.equal(pipelineJobs()[0].scoreSource, 'fit');
});

test('GET /api/job-hunt reports the Job Hunt section and serves its tracker', async () => {
  const before = await (await fetch(`${BASE}/api/job-hunt`)).json();
  assert.equal(before.initialized, false);
  assert.equal((await fetch(`${BASE}/api/job-hunt/tracker`)).status, 404);
  const hunt = await import('../../engine/lib/job-hunt.mjs');
  await hunt.init();
  await hunt.addJob({ Portal: 'Indeed', Company: 'Acme', Role: 'SDE', 'Job link': 'https://example.com/j/9' });
  const after = await (await fetch(`${BASE}/api/job-hunt`)).json();
  assert.equal(after.summary.total, 1);
  assert.equal(after.rows[0].Status, 'Shortlisted');
  const xlsx = await fetch(`${BASE}/api/job-hunt/tracker`);
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get('content-disposition'), /Job Applications Tracker\.xlsx/);
  assert.equal((await fetch(`${BASE}/api/job-hunt/cv`)).status, 404);
});
