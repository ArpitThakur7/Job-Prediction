import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { texEscape, toIitbTex, templatePreamble, compileTex, hasTectonic } from '../../engine/lib/iitb-latex.mjs';

const resume = {
  identity: { name: 'Asha Rao', email: 'asha_rao@example.com', phone: '+91 90000 00000', linkedin: 'https://www.linkedin.com/in/asha-rao/' },
  education: [{ dates: '2019 – 2023', degree: 'B.Tech, CSE', school: 'Some Institute', grade: '8.4 CGPA' }],
  experience: [{ company: 'R&D Labs', role: 'SDE', dates: 'Jul 2023 – Present', bullets: ['Cut p95 latency by 40% on the #1 API', 'Owned the C_sharp_port {v2}'] }],
  projects: [{ name: 'Fletch', dates: 'Dec, 2026', bullets: ['Job fit scoring in Python & Node'] }],
  skills: { Languages: ['Python', 'C++'], 'Frameworks & Tools': ['FastAPI'] },
  extracurricular: ['NSS volunteer'],
};

test('texEscape escapes every LaTeX special character', () => {
  assert.equal(texEscape('R&D 40% a_b #1 $5 {x} ~ ^ \\'),
    'R\\&D 40\\% a\\_b \\#1 \\$5 \\{x\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}');
});

test('the education table wraps a long college name instead of running off the page', () => {
  const tex = toIitbTex(resume, 'PRE');
  assert.ok(tex.includes('\\begin{tabularx}{6.8in}') && tex.includes('\\arraybackslash}X'), tex);
  assert.match(tex, /\\end\{tabularx\}/);
});

test('work experience follows academic details under 3 years and precedes it at 3+', () => {
  const junior = toIitbTex(resume, 'PRE');
  assert.ok(junior.indexOf('ACADEMIC DETAILS') < junior.indexOf('WORK EXPERIENCE'));
  const senior = toIitbTex({ ...resume, yearsOfExperience: 4 }, 'PRE');
  assert.ok(senior.indexOf('WORK EXPERIENCE') < senior.indexOf('ACADEMIC DETAILS'));
});

test('roles use the 3-argument \\ressubheading and escaped bullets', () => {
  const tex = toIitbTex(resume, 'PRE');
  assert.match(tex, /\\ressubheading\{R\\&D Labs --- SDE\}\{Jul 2023 -- Present\}\{\}/);
  assert.match(tex, /\\resitem\{Cut p95 latency by 40\\% on the \\#1 API\}/);
  assert.match(tex, /\\url\{https:\/\/www\.linkedin\.com\/in\/asha-rao\/\}/);
  assert.ok(tex.startsWith('PRE\\begin{document}'));
});

test('compiles to a one-page PDF with the real template', { skip: !(await hasTectonic()) && 'Tectonic not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'iitb-'));
  const preamble = await templatePreamble(join(dir, 'resume_template.tex'));
  const tex = join(dir, 'Asha_Rao_CV.tex');
  await writeFile(tex, toIitbTex(resume, preamble));
  const { pageCount } = await compileTex(tex);
  assert.equal(pageCount, 1);
});
