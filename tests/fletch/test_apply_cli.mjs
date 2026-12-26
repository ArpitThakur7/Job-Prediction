import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = mkdtempSync(join(tmpdir(), 'fletch-cli-'));
for (const d of ['config', 'data/resume', 'modes']) mkdirSync(join(TMP, d), { recursive: true });
process.env.FLETCH_ROOT = TMP;
process.env.JOB_HUNT_DIR = join(TMP, 'hunt');
writeFileSync(join(TMP, 'data/resume/resume.md'), '# Asha Rao');
writeFileSync(join(TMP, 'config/profile.yaml'), 'identity:\n  name: Asha Rao\n');
writeFileSync(join(TMP, 'config/boards.yaml'), 'job_boards: []\n');
writeFileSync(join(TMP, 'modes/tailor-resume.md'), 'Rules');
const { server } = await import('../../engine/server.mjs');
const autopilot = await import('../../engine/lib/autopilot.mjs');

let PORT;
test.before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  PORT = server.address().port;
  Object.assign(autopilot.deps, {
    selectJobs: async () => ({ picked: [{ job: { url: 'https://boards.greenhouse.io/acme/jobs/1', company: 'Acme', title: 'Analyst', combinedScore: 91 }, questions: [] }], skipped: [{ company: 'Old', title: 'Gone', reason: 'closed', score: 88 }] }),
    open: async () => ({ ats: 'greenhouse', filled: [], needsReview: [] }),
    render: { resume: async () => ({ pageCount: 1 }), cover: async () => {} },
    findContacts: async () => null,
  });
});
test.after(() => new Promise((r) => server.close(r)));

const CLI = fileURLToPath(new URL('../../engine/apply.mjs', import.meta.url));
const run = (args, port = PORT) =>
  new Promise((resolve) => execFile(process.execPath, [CLI, ...args], { env: { ...process.env, FLETCH_ENGINE_PORT: String(port) } }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, out: stdout + stderr })));

test('engine off exits 1 and says how to start it', async () => {
  const r = await run(['status'], 1);
  assert.equal(r.code, 1);
  assert.match(r.out, /run\.bat/);
});

test('start, next, done, status', async () => {
  const started = await run(['start']);
  assert.equal(started.code, 0, started.out);
  assert.match(started.out, /1 job to write/);
  assert.match(started.out, /Skipped Gone at Old: closed/);

  const next = await run(['next']);
  const slug = next.out.match(/slug: (\S+)/)[1];
  assert.match(next.out, /prompt\.md/);
  const draftPath = next.out.match(/write: (.+draft\.json)/)[1];

  writeFileSync(draftPath, '{ not json');
  const broken = await run(['done', slug]);
  assert.equal(broken.code, 1);
  assert.match(broken.out, /draft\.json is not valid JSON/);
  writeFileSync(draftPath, '{"resume":{}}');
  const partial = await run(['done', slug]);
  assert.equal(partial.code, 1);
  assert.match(partial.out, /coverLetter/);

  writeFileSync(draftPath, JSON.stringify({ resume: { summary: 'x', skills: {} }, coverLetter: 'Hello.' }));
  const ok = await run(['done', slug]);
  assert.equal(ok.code, 0, ok.out);
  assert.match((await run(['next'])).out, /Nothing left to write/);
  assert.match((await run(['status'])).out, /Acme/);
});

test('a job the agent cannot write for is skipped, so the next one comes up', async () => {
  autopilot.deps.selectJobs = async () => ({ picked: [{ job: { url: 'https://boards.greenhouse.io/acme/jobs/2', company: 'Beta', title: 'Analyst', combinedScore: 90 }, questions: [] }], skipped: [] });
  await run(['start']);
  const slug = (await run(['next'])).out.match(/slug: (\S+)/)[1];
  assert.equal((await run(['skip', slug])).code, 0);
  assert.match((await run(['next'])).out, /Nothing left/);
});

test('a slug cannot leave the queue folder', async () => {
  const r = await run(['done', '../../config']);
  assert.equal(r.code, 1);
  assert.match(r.out, /not a job slug/i);
});
