import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

process.env.JOB_HUNT_DIR = await mkdtemp(join(tmpdir(), 'job-hunt-'));
const hunt = await import('../../engine/lib/job-hunt.mjs');
const dir = process.env.JOB_HUNT_DIR;

const job = {
  Portal: 'Naukri',
  Company: 'Acme & Co',
  Role: 'Backend Engineer',
  Location: 'Bengaluru',
  'Work mode': 'Hybrid',
  'Job link': 'https://example.com/jobs/1',
  'Why it fits (1 line)': 'Node and Postgres match',
  jd: 'Full description text',
};

test('status before init reports not initialized', async () => {
  const s = await hunt.status();
  assert.equal(s.initialized, false);
});

test('init creates the folder layout and never overwrites', async () => {
  await hunt.init();
  for (const p of ['CV/versions', 'jobs', 'reports', 'setup_log.md', 'profile.md', 'screening_answers.md', 'CV/cv_feedback.md', hunt.TRACKER]) {
    assert.ok(existsSync(join(dir, p)), p);
  }
  await hunt.appendLog('Phase 0', '✅', 'folder created');
  await hunt.init();
  assert.match(await readFile(join(dir, 'setup_log.md'), 'utf8'), /folder created/);
});

test('addJob adds a Shortlisted row and the job file, and skips a repeated link', async () => {
  const first = await hunt.addJob(job);
  assert.deepEqual(first, { added: true, row: 1 });
  const again = await hunt.addJob({ ...job, Portal: 'LinkedIn' });
  assert.deepEqual(again, { added: false, row: 1 });
  const files = await readdir(join(dir, 'jobs'));
  assert.equal(files.length, 1);
  assert.match(files[0], /^\d{4}-\d{2}-\d{2}_Acme-Co_Backend-Engineer\.md$/);
  assert.match(await readFile(join(dir, 'jobs', files[0]), 'utf8'), /Full description text/);
  const s = await hunt.status();
  assert.equal(s.rows[0].Status, 'Shortlisted');
  assert.equal(s.summary.total, 1);
  assert.equal(s.summary.applied, 0);
});

test('updateJob to Applied sets the follow-up date seven days later', async () => {
  await hunt.updateJob(1, { Status: 'Applied', 'Date applied': '2026-12-28' });
  const s = await hunt.status();
  assert.equal(s.rows[0]['Follow-up date'], '2027-01-04');
  assert.equal(s.summary.applied, 1);
  assert.equal(s.summary.byPortal.Naukri, 1);
  assert.equal(s.summary.byStatus.Applied, 1);
  await assert.rejects(hunt.updateJob(99, { Status: 'Applied' }), /No row #99/);
  await assert.rejects(hunt.updateJob(1, { Status: 'Maybe' }), /Status/);
});

test('tracker has the guide columns, a Status dropdown and a Summary sheet', async () => {
  const ExcelJS = createRequire(new URL('../../engine/package.json', import.meta.url))('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(join(dir, hunt.TRACKER));
  const ws = wb.getWorksheet('Applications');
  assert.deepEqual(ws.getRow(1).values.slice(1), hunt.COLUMNS);
  assert.equal(ws.views[0].ySplit, 1);
  assert.match(JSON.stringify(ws.getCell('O2').dataValidation), /Shortlisted/);
  const sum = wb.getWorksheet('Summary');
  assert.match(sum.getCell('B1').formula, /COUNTA/);
});

test('cv-build versions the previous PDF before rebuilding', { skip: !(await (await import('../../engine/lib/iitb-latex.mjs')).hasTectonic()) && 'Tectonic not installed' }, async () => {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(hunt.cvJsonPath(), JSON.stringify({ identity: { name: 'Asha Rao', email: 'a@example.com' }, education: [{ dates: '2023', degree: 'B.Tech', school: 'X', grade: '8.1' }] }));
  const first = await hunt.cvBuild();
  assert.equal(first.versioned, null);
  assert.equal(first.pageCount, 1);
  const second = await hunt.cvBuild();
  assert.equal(second.versioned, 'Asha_Rao_CV_v1.pdf');
  assert.ok(existsSync(join(dir, 'CV/versions/Asha_Rao_CV_v1.pdf')));
  assert.equal((await hunt.status()).cv.pdf, 'Asha_Rao_CV.pdf');
});
