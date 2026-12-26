// Renders a resume (the same JSON shape tailoring produces, see
// modes/tailor-resume.md, plus education[].grade, hobbies and
// yearsOfExperience) into the IIT Bombay resume format
// (github.com/DeMoN-7/IIT-Bombay-Resume-format) and compiles it with Tectonic.
// The template itself is downloaded on first use, never committed: only its
// preamble (packages and \resheading / \ressubheading / \resitem) is reused.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, basename } from 'node:path';

const run = promisify(execFile);
export const TEMPLATE_URL = 'https://raw.githubusercontent.com/DeMoN-7/IIT-Bombay-Resume-format/main/resume.tex';

const TEX_SPECIAL = { '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
// The template's T1 Palatino fonts have no Unicode dash or quote glyphs under Tectonic's XeTeX, so use TeX's own ligatures.
const UNICODE_TEX = { '–': '--', '—': '---', '‘': '`', '’': "'", '“': '``', '”': "''", '₹': 'Rs.~', '\u00a0': '~' };
export const texEscape = (s) =>
  String(s ?? '').replace(/[\\&%$#_{}~^]/g, (c) => TEX_SPECIAL[c]).replace(/[–—‘’“”₹\u00a0]/g, (c) => UNICODE_TEX[c]);
// For \url{...}: it reads its argument verbatim, so only braces and backslashes can break it.
const urlSafe = (s) => String(s ?? '').replace(/[{}\\\s]/g, '');

export async function templatePreamble(templatePath) {
  if (!existsSync(templatePath)) {
    const res = await fetch(TEMPLATE_URL);
    if (!res.ok) throw new Error(`Could not download the IIT Bombay template (${res.status})`);
    await mkdir(dirname(templatePath), { recursive: true });
    await writeFile(templatePath, await res.text());
  }
  const tex = await readFile(templatePath, 'utf8');
  const i = tex.indexOf('\\begin{document}');
  if (i < 0 || !tex.includes('\\newcommand{\\resheading}')) throw new Error(`${templatePath} is not the IIT Bombay template`);
  return tex.slice(0, i);
}

const heading = (title) => `\\resheading{\\textbf{${title}} }\\\\[\\lsep]\n`;
const itemize = (items, sep = '0em') =>
  items.length ? `\\begin{itemize}\n\\setlength\\itemsep{${sep}}\n${items.map((x) => `\\item ${x}`).join('\n')}\n\\end{itemize}\n\n` : '';

function header(id = {}) {
  const lines = [`\\textbf{${texEscape(id.name)}} \\\\`];
  if (id.email) lines.push(`\\indent Email-id : {\\bfseries \\url{${urlSafe(id.email)}}} \\\\`);
  if (id.phone) lines.push(`\\indent Mobile No.: \\textbf{${texEscape(id.phone)}} \\\\`);
  for (const url of [id.linkedin, id.github, id.portfolio].filter(Boolean)) lines.push(`\\indent {\\bfseries \\url{${urlSafe(url)}}} \\\\`);
  return `\\hspace{0.5cm}\\\\[-0.2cm]\n\n${lines.join('\n')}\n\n`;
}

function academic(education = []) {
  if (!education.length) return '';
  const rows = education.map((e) => [e.dates, e.degree, e.school, e.grade].map(texEscape).join(' & ') + ' \\\\').join('\n');
  return `${heading('ACADEMIC DETAILS')}\\\\
\\indent \\rule{6.8in}{0.4pt}\\\\
\\indent \\begin{tabularx}{6.8in}{ l @{\\hskip 0.15in} l @{\\hskip 0.15in} >{\\raggedright\\arraybackslash}X @{\\hskip 0.15in} l @{} }
\\noindent \\textbf{Year} & \\textbf{Degree/Exam} & \\textbf{Institute} & \\textbf{GPA/Marks(\\%)}\\\\
${rows}
\\end{tabularx}\\\\
\\indent \\rule{6.8in}{0.4pt}
\\\\

`;
}

function work(experience = []) {
  if (!experience.length) return '';
  // \ressubheading is declared with 3 arguments in the template; the third is unused, so pass it empty.
  const roles = experience.map((e) =>
    `\\indent \\ressubheading{${texEscape(e.company)} --- ${texEscape(e.role)}}{${texEscape(e.dates)}}{}\n` +
    `\\begin{itemize}\n${(e.bullets || []).map((b) => `\\resitem{${texEscape(b)}}`).join('\n')}\n\\end{itemize}`);
  // Unlike an itemize, the role table has no space above it, so the heading gets a plain line break instead of \lsep.
  return `\\resheading{\\textbf{WORK EXPERIENCE} }\\\\[2pt]\n${roles.join('\n\n')}\n\n`;
}

export function toIitbTex(resume, preamble) {
  const projects = (resume.projects || []).map((p) =>
    `\\textbf{${texEscape(p.name)}}${p.dates ? ` (${texEscape(p.dates)})` : ''} : ${texEscape(p.description || (p.bullets || []).join(' '))}`);
  const skills = Object.entries(resume.skills || {}).filter(([, v]) => v?.length)
    .map(([cat, v]) => `\\noindent \\textbf{${texEscape(cat)}:} ${texEscape(v.join(', '))}`);
  const responsibility = [...(resume.extracurricular || []), ...(resume.certifications || [])].map((x) => `\\noindent ${texEscape(x)}`);
  const hobbies = (resume.hobbies || []).map(texEscape);

  // Guide 4.2: work experience goes before academic details at 3+ years, after it otherwise.
  const seniorFirst = (resume.yearsOfExperience || 0) >= 3;
  return [
    preamble,
    '\\begin{document}\n',
    header(resume.identity),
    seniorFirst ? work(resume.experience) : '',
    academic(resume.education),
    seniorFirst ? '' : work(resume.experience),
    projects.length ? heading('PROJECTS') + itemize(projects, '0.5em') : '',
    skills.length ? heading('TECHNICAL SKILLS') + itemize(skills) : '',
    responsibility.length ? heading('POSITIONS OF RESPONSIBILITY And Extracurricular') + itemize(responsibility) : '',
    hobbies.length ? heading('Interest And Hobbies') + itemize(hobbies) : '',
    '\\end{document}\n',
  ].join('');
}

export async function hasTectonic() {
  try {
    await run('tectonic', ['--version']);
    return true;
  } catch {
    return false;
  }
}

// Compiles texPath to a PDF next to it. On failure the error carries Tectonic's own message.
export async function compileTex(texPath) {
  let out;
  try {
    out = await run('tectonic', ['--keep-logs', basename(texPath)], { cwd: dirname(texPath), maxBuffer: 10 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`Tectonic failed on ${texPath}:\n${(err.stderr || err.message).split('\n').filter((l) => /error|!/i.test(l)).join('\n') || err.stderr}`);
  }
  const log = await readFile(texPath.replace(/\.tex$/, '.log'), 'utf8').catch(() => '') + out.stderr + out.stdout;
  const pages = log.match(/\((\d+) pages?/);
  return { pdfPath: texPath.replace(/\.tex$/, '.pdf'), pageCount: pages ? Number(pages[1]) : null };
}
