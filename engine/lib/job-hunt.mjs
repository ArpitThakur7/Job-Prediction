// The Job Hunt section: one folder (~/Job Hunt, as the guide says; JOB_HUNT_DIR overrides) laid out
// as the Job Hunt setup guide's Phase 0 describes, and the Excel tracker of its
// Phase 6.1. Claude sessions running the /job-hunt skill call this through
// engine/job-hunt.mjs; the site's /job-hunt page reads status().
import ExcelJS from 'exceljs';
import { mkdir, writeFile, readFile, readdir, appendFile, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { homedir } from 'node:os';
import { ROOT } from './config.mjs';
import { toIitbTex, templatePreamble, compileTex } from './iitb-latex.mjs';

// Outside the repo so it survives branch switches and worktree clean-ups, and is never committed.
export const huntDir = () => process.env.JOB_HUNT_DIR || join(homedir(), 'Job Hunt');
const inHunt = (...parts) => join(huntDir(), ...parts);

export const TRACKER = 'Job Applications Tracker.xlsx';
export const COLUMNS = [
  '#', 'Date found', 'Date applied', 'Portal', 'Company', 'Role', 'Location', 'Work mode',
  'Experience required', 'Salary range (listed)', 'Key skills required', 'JD summary', 'Why it fits', 'Job link',
  'Status', 'Screening answers given', 'Expected CTC entered', 'Notes', 'Follow-up date', 'CV used',
];
export const STATUSES = ['Shortlisted', 'Applied', 'Viewed', 'Interview', 'Rejected', 'Offer', 'Withdrawn', 'Failed'];
export const PORTALS = ['LinkedIn', 'Naukri', 'Instahyre', 'Hirist', 'Foundit', 'Indeed', 'Company site'];
const MAX_ROW = 2000;
const col = (name) => String.fromCharCode(65 + COLUMNS.indexOf(name)); // all 20 fit in A–T

export const today = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const slug = (s) => String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
export const jobFileName = (date, company, role) => `${date}_${slug(company)}_${slug(role)}.md`;

const STARTER_FILES = {
  'setup_log.md': '# Setup log\n\n| Date | Step | Result | Notes |\n|---|---|---|---|\n',
  'profile.md':
    '# Profile\n\n(not filled in yet: Phase 5 asks for these)\n\n## Target roles and seniority\n\n## Cities and work mode\n\n## Notice period and buy-out\n\n## Current and expected CTC\n\n## Willing to relocate\n\n## Companies and roles to avoid\n\n## Work authorisation for roles abroad\n\n## Portals I\'m signed in to\n',
  'screening_answers.md': '# Screening answers\n\nEvery screening question seen, with the answer the candidate approved. Reuse these.\n\n| Question | Approved answer | Approved on |\n|---|---|---|\n',
  'CV/cv_feedback.md': '# CV feedback\n\n| Date | Request | What was changed |\n|---|---|---|\n',
};

// Creates the folder layout. Never overwrites: an existing file is left as it is.
export async function init() {
  for (const d of ['CV/versions', 'jobs', 'reports']) await mkdir(inHunt(d), { recursive: true });
  for (const [name, body] of Object.entries(STARTER_FILES)) {
    if (!existsSync(inHunt(name))) await writeFile(inHunt(name), body);
  }
  const claudeTemplate = join(ROOT, 'job-hunt/CLAUDE.template.md');
  if (!existsSync(inHunt('CLAUDE.md')) && existsSync(claudeTemplate)) await copyFile(claudeTemplate, inHunt('CLAUDE.md'));
  if (!existsSync(inHunt(TRACKER))) await createTracker();
  return huntDir();
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
export const appendLog = (step, result, note = '') =>
  appendFile(inHunt('setup_log.md'), `| ${today()} | ${cell(step)} | ${cell(result)} | ${cell(note)} |\n`);

// Columns are found by the header row's own text, so a tracker another session made (column order, extra columns,
// formatting, its own Summary sheet) is read and edited in place, never rebuilt.
async function loadTracker() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(inHunt(TRACKER));
  const ws = wb.getWorksheet('Applications');
  const headers = {};
  ws.getRow(1).eachCell((c, i) => { headers[c.text.trim()] = i; });
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const r = Object.fromEntries(Object.entries(headers).map(([h, i]) => [h, row.getCell(i).text]));
    r['#'] = Number(r['#']);
    r._row = n;
    rows.push(r);
  });
  return { wb, ws, headers, rows };
}

async function saveTracker(wb) {
  wb.calcProperties.fullCalcOnLoad = true; // Summary formulas recalculate when Excel opens it
  await wb.xlsx.writeFile(inHunt(TRACKER));
}

function summarize(rows) {
  const applied = rows.filter((r) => r['Date applied']);
  const byPortal = Object.fromEntries(PORTALS.map((p) => [p, applied.filter((r) => r.Portal === p).length]));
  // Every status present is counted, including ones outside the guide's list (e.g. "Needs Arpit").
  const byStatus = Object.fromEntries([...new Set([...STATUSES, ...rows.map((r) => r.Status).filter(Boolean)])]
    .map((st) => [st, rows.filter((r) => r.Status === st).length]));
  return { total: rows.length, applied: applied.length, byPortal, byStatus };
}

async function createTracker() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Applications', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.addRow(COLUMNS).font = { bold: true };
  ws.columns.forEach((c, i) => { c.width = [4, 12, 12, 13, 22, 28][i] ?? 20; });
  const list = (values) => ({ type: 'list', allowBlank: true, formulae: [`"${values.join(',')}"`] });
  ws.dataValidations.add(`${col('Status')}2:${col('Status')}${MAX_ROW}`, list(STATUSES));
  ws.dataValidations.add(`${col('Portal')}2:${col('Portal')}${MAX_ROW}`, list(PORTALS));

  const range = (name) => `Applications!${col(name)}2:${col(name)}${MAX_ROW}`;
  const sum = wb.addWorksheet('Summary');
  sum.addRow(['Total applied', { formula: `COUNTA(${range('Date applied')})`, result: 0 }]);
  sum.addRow(['Total jobs tracked', { formula: `COUNTA(${range('#')})`, result: 0 }]);
  sum.addRow([]);
  sum.addRow(['Applied by portal']).font = { bold: true };
  for (const p of PORTALS) sum.addRow([p, { formula: `COUNTIFS(${range('Portal')},"${p}",${range('Date applied')},"<>")`, result: 0 }]);
  sum.addRow([]);
  sum.addRow(['By status']).font = { bold: true };
  for (const st of STATUSES) sum.addRow([st, { formula: `COUNTIF(${range('Status')},"${st}")`, result: 0 }]);
  sum.getColumn(1).width = 22;
  await saveTracker(wb);
}

function checkFields(fields, headers) {
  for (const k of Object.keys(fields)) if (k !== 'jd' && !(k in headers)) throw new Error(`Unknown tracker column "${k}"`);
  if (fields.Status && !STATUSES.includes(fields.Status)) throw new Error(`Status must be one of ${STATUSES.join(', ')}`);
  if (fields.Portal && !PORTALS.includes(fields.Portal)) throw new Error(`Portal must be one of ${PORTALS.join(', ')}`);
}

const writeCells = (row, headers, fields) => {
  for (const [k, v] of Object.entries(fields)) if (k in headers) row.getCell(headers[k]).value = k === '#' ? Number(v) : String(v ?? '');
};

// Adds a shortlisted job (tracker row + jobs/<date>_<Company>_<Role>.md). A link already in the tracker is skipped.
export async function addJob(job) {
  const { wb, ws, headers, rows } = await loadTracker();
  checkFields(job, headers);
  if (!job['Job link'] || !job.Company || !job.Role) throw new Error('A job needs Company, Role and Job link');
  const link = job['Job link'].trim();
  const existing = rows.find((r) => (r['Job link'] || '').trim() === link);
  if (existing) return { added: false, row: existing['#'] };

  const { jd = '', ...fields } = job;
  const row = { ...fields, '#': rows.length ? Math.max(...rows.map((r) => r['#'] || 0)) + 1 : 1, 'Date found': fields['Date found'] || today(), Status: fields.Status || 'Shortlisted' };
  writeCells(ws.getRow((rows.at(-1)?._row ?? 1) + 1), headers, row);
  await saveTracker(wb);

  const lines = ['Role', 'Company', 'Location', 'Work mode', 'Experience required', 'Salary range (listed)', 'Job link', 'Portal', 'Why it fits']
    .map((k) => `- **${k}:** ${row[k] || 'not listed'}`);
  await writeFile(inHunt('jobs', jobFileName(row['Date found'], row.Company, row.Role)),
    `# ${row.Role} at ${row.Company}\n\n${lines.join('\n')}\n\n## Full job description\n\n${jd || '(not captured)'}\n`);
  return { added: true, row: row['#'] };
}

export async function updateJob(n, fields) {
  const { wb, ws, headers, rows } = await loadTracker();
  checkFields(fields, headers);
  const row = rows.find((r) => r['#'] === Number(n));
  if (!row) throw new Error(`No row #${n} in the tracker`);
  const { jd, ...changes } = fields;
  if ((changes.Status || row.Status) === 'Applied' && !(changes['Date applied'] || row['Date applied'])) changes['Date applied'] = today();
  const applied = changes['Date applied'] || row['Date applied'];
  if (applied && !(changes['Follow-up date'] || row['Follow-up date'])) changes['Follow-up date'] = addDays(applied, 7);
  writeCells(ws.getRow(row._row), headers, changes);
  await saveTracker(wb);
  const { _row, ...updated } = { ...row, ...changes };
  return updated;
}

// With texName (e.g. Arpit_Thakur_CV_AIML.tex), rebuilds that hand-edited .tex. Without it, CV/cv.json is the source
// and <First>_<Last>_CV.tex is regenerated from it. Either way the previous PDF moves to versions/ first.
export async function cvBuild(texName) {
  if (texName && (basename(texName) !== texName || !texName.endsWith('.tex'))) throw new Error('Give the .tex file name inside CV/, e.g. Name_CV.tex');
  const cv = texName ? null : JSON.parse(await readFile(inHunt('CV/cv.json'), 'utf8'));
  const base = texName ? texName.replace(/\.tex$/, '') : `${slug(cv.identity?.name || 'My').replace(/-/g, '_')}_CV`;
  const tex = inHunt('CV', `${base}.tex`);
  const pdf = inHunt('CV', `${base}.pdf`);
  if (texName && !existsSync(tex)) throw new Error(`No CV/${texName}`);
  let versioned = null;
  if (existsSync(pdf)) {
    const n = (await readdir(inHunt('CV/versions'))).filter((f) => f.startsWith(`${base}_v`) && f.endsWith('.pdf')).length + 1;
    versioned = `${base}_v${n}.pdf`;
    await copyFile(pdf, inHunt('CV/versions', versioned));
  }
  if (cv) await writeFile(tex, toIitbTex(cv, await templatePreamble(inHunt('CV/resume_template.tex'))));
  const { pageCount } = await compileTex(tex);
  const limit = (cv?.yearsOfExperience || 0) >= 8 ? 2 : 1; // guide 4.2: 1 page under 8 years, 2 at most otherwise
  return { tex, pdf, pageCount, versioned, overLimit: pageCount > limit };
}

export const cvFeedback = (request, change) =>
  appendFile(inHunt('CV/cv_feedback.md'), `| ${today()} | ${cell(request)} | ${cell(change)} |\n`);

export const cvJsonPath = () => inHunt('CV/cv.json');

const readIf = async (p) => (existsSync(p) ? readFile(p, 'utf8') : null);

export async function status() {
  if (!existsSync(inHunt(TRACKER))) return { initialized: false, dir: huntDir() };
  const rows = (await loadTracker()).rows.map(({ _row, ...r }) => r);
  const cvFiles = existsSync(inHunt('CV')) ? await readdir(inHunt('CV')) : [];
  const reports = existsSync(inHunt('reports')) ? (await readdir(inHunt('reports'))).filter((f) => f.endsWith('.md')).sort() : [];
  const latest = reports.at(-1);
  const profile = await readIf(inHunt('profile.md'));
  return {
    initialized: true,
    dir: huntDir(),
    rows,
    summary: summarize(rows),
    cv: {
      pdfs: cvFiles.filter((f) => /_CV(_[A-Za-z0-9]+)?\.pdf$/.test(f)), // one per role CV, e.g. Name_CV_AIML.pdf
      versions: existsSync(inHunt('CV/versions')) ? (await readdir(inHunt('CV/versions'))).length : 0,
    },
    profileSaved: Boolean(profile && !profile.includes('(not filled in yet')),
    latestReport: latest ? { name: latest, text: await readFile(inHunt('reports', latest), 'utf8') } : null,
    setupLog: await readIf(inHunt('setup_log.md')),
  };
}
