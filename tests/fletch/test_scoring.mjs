import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Isolated engine root so rescoring never touches the real engine/data.
const TMP = mkdtempSync(join(tmpdir(), 'fletch-scoring-'));
mkdirSync(join(TMP, 'data/resume'), { recursive: true });
mkdirSync(join(TMP, 'config'), { recursive: true });
writeFileSync(join(TMP, 'config/scoring.yaml'), 'thresholds:\n  apply_min: 60\n  high_confidence: 75\n');
process.env.FLETCH_ROOT = TMP;

const { scoreDeterministic, scoreJobs, rescoreSavedJobs, getRescoreStatus, cancelRescore, rescoreBasicJobsIfBackendBack, writeJsonAtomic } = await import('../../engine/lib/scoring.mjs');
const { XlsxStore } = await import('../../engine/lib/store/xlsx-store.mjs');

const mockProfile = {
  target: {
    titles: ['software engineer', 'backend engineer'],
    exclude_titles: ['senior'],
    internship_titles: ['intern'],
    tech_domain_markers: ['software', 'engineer'],
  },
  location: { remote_only: true, allow: ['remote', 'worldwide', 'global'], deny: ['us citizen'] },
  skills: { primary: ['react', 'node', 'typescript', 'python'], secondary: ['mongodb', 'docker'] },
  preference: { boost_keywords: ['distributed'], penalty_keywords: [] },
  compensation: { deny: ['unpaid'] },
};
const JOB = { url: 'u1', title: 'Software Engineer', description: 'React and Node in a distributed team.', location: 'Global Remote' };

function fitResponse(jobs, hash = 'abc', score = 81) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      resume_hash: hash,
      data: jobs.map((j) => ({
        url: j.url, score, band: 'strong',
        parts: { skills: { points: 36, max: 40 } },
        matched_skills: ['SQL'], missing_skills: ['Airflow'],
      })),
    }),
  };
}

function withFetch(impl, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  return fn().finally(() => { globalThis.fetch = orig; });
}

test('scoreDeterministic outputs normalized 0-100 score and explainable reasons', () => {
  const res = scoreDeterministic(JOB, mockProfile);
  assert.ok(res.relevanceScore >= 50 && res.relevanceScore <= 100);
  assert.equal(res.blocked, false);
  assert.ok(res.reasons.length >= 2);
});

test('scoreJobs uses the backend fit score when it answers', async () => {
  await withFetch(async (url, init) => fitResponse(JSON.parse(init.body).jobs), async () => {
    const { jobs, resumeHash } = await scoreJobs([JOB], mockProfile, { apiBaseUrl: 'http://x' });
    assert.equal(resumeHash, 'abc');
    const [j] = jobs;
    assert.equal(j.scoreSource, 'fit');
    assert.equal(j.combinedScore, 81);
    assert.deepEqual(j.scoreParts, { skills: { points: 36, max: 40 } });
    assert.deepEqual(j.matchedSkills, ['SQL']);
    assert.deepEqual(j.missingSkills, ['Airflow']);
    assert.equal(j.resumeHash, 'abc');
    assert.equal(j.verdict, 'Strong Match');
  });
});

test('verdict cut-offs match the UI bands: 75 Strong, 60 Match', async () => {
  for (const [score, verdict] of [[75, 'Strong Match'], [74, 'Match'], [60, 'Match'], [59, 'Moderate Match']]) {
    await withFetch(async (url, init) => fitResponse(JSON.parse(init.body).jobs, 'abc', score), async () => {
      const { jobs } = await scoreJobs([JOB], mockProfile, { apiBaseUrl: 'http://x' });
      assert.equal(jobs[0].verdict, verdict, `score ${score}`);
    });
  }
});

test('scoreJobs falls back to the basic rule score when the backend is down or has no resume', async () => {
  const basic = scoreDeterministic(JOB, mockProfile).relevanceScore;
  for (const impl of [
    async () => { throw new Error('ECONNREFUSED'); },
    async () => ({ ok: false, status: 409, json: async () => ({ detail: { code: 'RESUME_MISSING' } }) }),
  ]) {
    await withFetch(impl, async () => {
      const { jobs, resumeHash } = await scoreJobs([JOB], mockProfile, { apiBaseUrl: 'http://x' });
      assert.equal(resumeHash, null);
      assert.equal(jobs[0].scoreSource, 'basic');
      assert.equal(jobs[0].combinedScore, basic);
      assert.equal(jobs[0].scoreParts, null);
      assert.deepEqual(jobs[0].missingSkills, []);
    });
  }
});

test('scoreJobs sends at most 100 jobs per backend call', async () => {
  const sizes = [];
  const jobs = Array.from({ length: 150 }, (_, i) => ({ ...JOB, url: `u${i}` }));
  await withFetch(async (url, init) => {
    const batch = JSON.parse(init.body).jobs;
    sizes.push(batch.length);
    return fitResponse(batch);
  }, async () => {
    const { jobs: out } = await scoreJobs(jobs, mockProfile, { apiBaseUrl: 'http://x' });
    assert.deepEqual(out.map((j) => j.url), jobs.map((j) => j.url));
  });
  assert.deepEqual(sizes, [100, 50]);
});

test('scoring.mjs has no hard-coded candidate skills', () => {
  const src = readFileSync(fileURLToPath(new URL('../../engine/lib/scoring.mjs', import.meta.url)), 'utf8');
  assert.ok(!src.includes("'react', 'node'"));
  assert.ok(!/heuristicMlScore|scoreJobCombined|fetchMlPrediction/.test(src));
});

test('a second rescore while one runs restarts it with the newest resume', async () => {
  const pipelinePath = join(TMP, 'data/pipeline.json');
  writeFileSync(pipelinePath, JSON.stringify({ jobs: [{ ...JOB }, { ...JOB, url: 'u2' }] }));
  const store = new XlsxStore(join(TMP, 'data/applications.xlsx'));
  await store.mergeScannedJobs([{ ...JOB }], 'Applications');
  const resumePath = join(TMP, 'data/resume/resume.md');
  writeFileSync(resumePath, 'A');

  // Fake backend: hash and score depend on the resume on disk when the request arrives.
  await withFetch(async (url, init) => {
    const text = readFileSync(resumePath, 'utf8');
    await new Promise((r) => setTimeout(r, 30));
    return fitResponse(JSON.parse(init.body).jobs, `h-${text}`, text === 'B' ? 90 : 40);
  }, async () => {
    const first = rescoreSavedJobs({ reason: 'resume' });
    await new Promise((r) => setTimeout(r, 5));
    writeFileSync(resumePath, 'B');
    const second = rescoreSavedJobs({ reason: 'resume' });
    await Promise.all([first, second]);
  });

  const saved = JSON.parse(readFileSync(pipelinePath, 'utf8')).jobs;
  assert.deepEqual(saved.map((j) => j.resumeHash), ['h-B', 'h-B']);
  assert.deepEqual(saved.map((j) => j.combinedScore), [90, 90]);
  const status = getRescoreStatus();
  assert.equal(status.running, false);
  assert.equal(status.resumeHash, 'h-B');
  assert.equal(status.done, status.total);
  const rows = await store.loadApplications('Applications');
  assert.equal(rows.find((r) => r.url === 'u1').score, 90);
});

test('two writeJsonAtomic calls to one file at once both land and leave valid JSON', async () => {
  const p = join(TMP, 'data/collide.json');
  const big = (tag, n) => ({ tag, jobs: Array.from({ length: n }, (_, i) => ({ i, d: 'x'.repeat(1000) })) });
  const results = await Promise.allSettled([writeJsonAtomic(p, big('scan', 10000)), writeJsonAtomic(p, big('rescore', 15000))]);
  assert.deepEqual(results.map((r) => r.reason?.code ?? r.status), ['fulfilled', 'fulfilled']);
  assert.ok(['scan', 'rescore'].includes(JSON.parse(readFileSync(p, 'utf8')).tag));
  assert.deepEqual(readdirSync(join(TMP, 'data')).filter((f) => f.startsWith('collide.json.')), []);
});

test('writeJsonAtomic waits out a reader holding the file (Windows EPERM on rename)', async () => {
  const p = join(TMP, 'data/held.json');
  writeFileSync(p, '{"old":true}');
  const fd = openSync(p, 'r');
  setTimeout(() => closeSync(fd), 300);
  await writeJsonAtomic(p, { new: true });
  assert.deepEqual(JSON.parse(readFileSync(p, 'utf8')), { new: true });
});

test('cancelRescore stops a running rescore before it writes', async () => {
  const pipelinePath = join(TMP, 'data/pipeline.json');
  writeFileSync(pipelinePath, JSON.stringify({ jobs: [{ ...JOB, url: 'c1' }] }));
  const before = statSync(pipelinePath).mtimeMs;
  writeFileSync(join(TMP, 'data/resume/resume.md'), 'C');
  await withFetch(async (url, init) => {
    await new Promise((r) => setTimeout(r, 50));
    return fitResponse(JSON.parse(init.body).jobs, 'h-C', 70);
  }, async () => {
    const run = rescoreSavedJobs({ reason: 'resume' });
    await new Promise((r) => setTimeout(r, 5));
    cancelRescore();
    await run;
  });
  assert.equal(statSync(pipelinePath).mtimeMs, before);
  assert.equal(getRescoreStatus().running, false);
});

test('the health poll rescores basic jobs once per backend comeback, not on every poll', async () => {
  writeFileSync(join(TMP, 'data/pipeline.json'), JSON.stringify({ jobs: [{ ...JOB, url: 'b1', scoreSource: 'basic' }] }));
  writeFileSync(join(TMP, 'data/resume/resume.md'), 'D');
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 });
  let backendUp = true;
  try {
    await withFetch(async (url) => {
      if (String(url).endsWith('/health')) {
        if (!backendUp) throw new Error('ECONNREFUSED');
        return { ok: true, status: 200, json: async () => ({}) };
      }
      return { ok: false, status: 500, json: async () => ({}) }; // scoring keeps failing: jobs stay basic
    }, async () => {
      const poll = async () => {
        mock.timers.tick(31_000);
        const started = await rescoreBasicJobsIfBackendBack({ apiBaseUrl: 'http://x' });
        while (getRescoreStatus().running) await new Promise((r) => setImmediate(r));
        return started;
      };
      assert.equal(await poll(), true, 'first sight of the backend with basic jobs');
      assert.equal(await poll(), false, 'still up, rescore already tried');
      backendUp = false;
      assert.equal(await poll(), false, 'backend down');
      backendUp = true;
      assert.equal(await poll(), true, 'backend came back');
    });
  } finally {
    mock.timers.reset();
  }
});
