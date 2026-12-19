// Renders a tailored resume (structured JSON) to an ATS-safe PDF via
// Playwright. ATS-safe means: single column, no text-boxes/images, no
// headers/footers carrying real content, standard section names, real
// selectable text (never an image of text), a standard font.
//
// This is a real constraint, not decoration: most ATS parsers (Workday,
// Greenhouse's resume parser, iCIMS) read a PDF's text layer left-to-right,
// top-to-bottom. A two-column layout gets its lines interleaved into garbage;
// a name/contact block in a header/footer is sometimes dropped entirely. The
// one table (Academic Details) has one row per degree, so it reads in order.
import { chromium } from 'playwright';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fonts');

// Ligatures are disabled everywhere (font-variant-ligatures): headless
// Chromium can render "fi" as one glyph, and some ATS text extractors then
// read "verification" as "veriﬁcation" and miss the keyword.
//
// The cover letter is set in embedded Computer Modern (CMU Serif, SIL OFL,
// from the "computer-modern" npm package). The resume uses the IIT Bombay
// template's Palatino (see toHtml).
let cachedFontFaceCss = null;
async function fontFaceCss() {
  if (cachedFontFaceCss) return cachedFontFaceCss;
  const weights = [
    { file: 'cmu-serif-regular.woff2', weight: 400, style: 'normal' },
    { file: 'cmu-serif-italic.woff2', weight: 400, style: 'italic' },
    { file: 'cmu-serif-bold.woff2', weight: 700, style: 'normal' },
    { file: 'cmu-serif-bolditalic.woff2', weight: 700, style: 'italic' },
  ];
  const blocks = await Promise.all(
    weights.map(async (w) => {
      const data = await readFile(join(FONTS_DIR, w.file));
      const b64 = data.toString('base64');
      return `@font-face { font-family: 'CMU Serif'; font-weight: ${w.weight}; font-style: ${w.style}; src: url(data:font/woff2;base64,${b64}) format('woff2'); }`;
    }),
  );
  cachedFontFaceCss = blocks.join('\n');
  return cachedFontFaceCss;
}

// Fallback stack kept after the embedded font — if it ever fails to load for
// any reason, rendering degrades to the previous safe approximation rather
// than falling back to a generic sans-serif.
const FONT_STACK = "'CMU Serif','Liberation Serif','Times New Roman',Georgia,'DejaVu Serif',serif";

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// IIT Bombay resume format (github.com/DeMoN-7/IIT-Bombay-Resume-format):
// A4, Palatino, grey section bars, an Academic Details table, then Work
// Experience, Projects, Technical Skills, Certifications. HTML/CSS port of
// that resume.tex, same as the old Jake's port: no LaTeX toolchain needed.
// Bullets are literal "• " text so they survive into the PDF text layer.
const RESUME_FONT = "'Palatino Linotype','Palatino','Book Antiqua','TeX Gyre Pagella','URW Palladio L',serif";

function bulletList(items) {
  if (!items?.length) return '';
  return `<ul>${items.map((b) => `<li>• ${esc(b)}</li>`).join('')}</ul>`;
}

// Literal uppercase text (not a CSS transform), so ATS parsers read "PROJECTS".
function section(title, bodyHtml) {
  if (!bodyHtml) return '';
  return `<div class="section"><div class="bar">${esc(title.toUpperCase())}</div>${bodyHtml}</div>`;
}

// Shown like the template: bold link text without "https://".
function link(url) {
  if (!url) return '';
  return `<a href="${esc(url)}"><b>${esc(url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</b></a>`;
}

// `resume` shape: { identity, summary (headline), education: [{dates, degree, school, grade}], experience: [{company, role, dates, bullets}], projects: [{name, repo, dates, description}], skills: {category: [items]}, certifications: [string], extracurricular: [string] }
function toHtml(resume) {
  const { identity } = resume;
  const contact = [
    identity.email ? `Email-id : <a href="mailto:${esc(identity.email)}"><b>${esc(identity.email)}</b></a>` : '',
    identity.phone ? `Mobile No.: <b>${esc(identity.phone)}</b>` : '',
  ].filter(Boolean).join(' | ');
  const links = [link(identity.linkedin), link(identity.github)].filter(Boolean).join(' | ');

  const eduHtml = resume.education?.length
    ? `<table class="edu"><tr><th>Year</th><th>Degree/Exam</th><th>Institute</th><th>GPA/Marks(%)</th></tr>${resume.education
        .map((ed) => `<tr><td>${esc(ed.dates)}</td><td>${esc(ed.degree)}</td><td>${esc(ed.school)}</td><td>${esc(ed.grade)}</td></tr>`)
        .join('')}</table>`
    : '';

  const expHtml = (resume.experience || [])
    .map(
      (e) => `
      <div class="job">
        <div class="sub"><span class="sub-title">${esc([e.company, e.role].filter(Boolean).join(' — '))}</span><span class="sub-date">[${esc(e.dates)}]</span></div>
        ${bulletList(e.bullets)}
      </div>`,
    )
    .join('');

  // One paragraph per project: **Title** (Mon, YYYY) : description. Older
  // resume.json files have bullets instead of a description; join them.
  const projHtml = resume.projects?.length
    ? `<ul class="items">${resume.projects
        .map((p) => {
          const title = p.repo ? `<a href="${esc(p.repo)}"><b>${esc(p.name)}</b></a>` : `<b>${esc(p.name)}</b>`;
          return `<li>• ${title}${p.dates ? ` (${esc(p.dates)})` : ''} : ${esc(p.description || (p.bullets || []).join(' '))}</li>`;
        })
        .join('')}</ul>`
    : '';

  const skillsHtml = Object.entries(resume.skills || {}).filter(([, items]) => items?.length).length
    ? `<ul class="items tight">${Object.entries(resume.skills)
        .filter(([, items]) => items?.length)
        .map(([cat, items]) => `<li>• <b>${esc(cat)}:</b> ${esc(items.join(', '))}</li>`)
        .join('')}</ul>`
    : '';

  const listHtml = (items) => (items?.length ? `<ul class="items tight">${items.map((x) => `<li>• ${esc(x)}</li>`).join('')}</ul>` : '');

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: ${PAGE_MARGIN.top}in ${PAGE_MARGIN.right}in ${PAGE_MARGIN.bottom}in ${PAGE_MARGIN.left}in; }
  * { box-sizing: border-box; margin: 0; padding: 0; font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "dlig" 0; }
  body { font-family: ${RESUME_FONT}; font-size: 10pt; line-height: 1.2; color: #000; background: #fff; }
  a { color: #0d4099; text-decoration: none; }
  b { font-weight: 700; }

  .header { margin-bottom: 8pt; }
  .name { font-size: 14.4pt; font-weight: 700; margin-bottom: 2pt; }
  .header .line { padding-left: 1.5em; }
  .headline { font-style: italic; }

  .section { margin-bottom: 7pt; }
  /* \\resheading: grey (gray 0.75) bar, small bold caps text */
  .bar { background: #bfbfbf; font-size: 9pt; font-weight: 700; padding: 1pt 3pt; margin-bottom: 4pt; }

  table.edu { margin-left: 1.5em; width: calc(100% - 1.5em); border-collapse: collapse; border-top: 0.4pt solid #000; border-bottom: 0.4pt solid #000; }
  table.edu th, table.edu td { text-align: left; padding: 1pt 10pt 1pt 0; vertical-align: top; }

  .job { margin: 0 0 5pt 1.5em; }
  .sub { display: flex; justify-content: space-between; align-items: baseline; gap: 10pt; }
  .sub-title { font-weight: 700; font-variant: small-caps; }
  .sub-date { font-style: italic; font-variant: small-caps; white-space: nowrap; }
  ul { list-style: none; }
  .job ul { margin: 2pt 0 0 1.5em; }
  li { padding-left: 1em; text-indent: -1em; margin-bottom: 1pt; }
  ul.items { margin-left: 1.5em; }
  ul.items li { margin-bottom: 4pt; }
  ul.items.tight li { margin-bottom: 1pt; }

  .header, tr, li { break-inside: avoid; page-break-inside: avoid; }
  .bar, .sub { break-after: avoid; page-break-after: avoid; }
</style></head>
<body>
  <div class="header">
    <div class="name">${esc(identity.name)}</div>
    ${resume.summary ? `<div class="line headline">${esc(resume.summary)}</div>` : ''}
    ${contact ? `<div class="line">${contact}</div>` : ''}
    ${links ? `<div class="line">${links}</div>` : ''}
  </div>
  ${section('Academic Details', eduHtml)}
  ${section('Work Experience', expHtml)}
  ${section('Projects', projHtml)}
  ${section('Technical Skills', skillsHtml)}
  ${section('Certifications', listHtml(resume.certifications))}
  ${section('Positions of Responsibility and Extracurricular', listHtml(resume.extracurricular))}
</body></html>`;
}

let sharedBrowser = null;
async function getBrowser() {
  if (!sharedBrowser) sharedBrowser = await chromium.launch();
  return sharedBrowser;
}

export async function closeBrowser() {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

// A4 page minus the @page margins in toHtml() (the template's geometry), in
// CSS px at 96dpi. The viewport must use the print content width, or text
// wraps into fewer lines and overflow is under-detected.
const PAGE_MARGIN = { top: 0.75, bottom: 0.75, left: 0.55, right: 0.85 };
const USABLE_HEIGHT_PX = (11.69 - PAGE_MARGIN.top - PAGE_MARGIN.bottom) * 96;
const CONTENT_WIDTH_PX = Math.round((8.27 - PAGE_MARGIN.left - PAGE_MARGIN.right) * 96);

export async function renderResumePdf(resume, outPath) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  let pageCount = 1;
  try {
    await page.setViewportSize({ width: CONTENT_WIDTH_PX, height: 200 });
    await page.setContent(toHtml(resume), { waitUntil: 'load' });
    const scrollHeight = await page.evaluate(() => document.body.scrollHeight);
    pageCount = Math.max(1, Math.ceil(scrollHeight / USABLE_HEIGHT_PX));
    await mkdir(dirname(outPath), { recursive: true });
    await page.pdf({
      path: outPath,
      format: 'A4',
      printBackground: true,
      // No printed header/footer — anything an ATS parser sees repeated on
      // every page (a page-number footer, a running header) risks being read
      // as body content and duplicated or misplaced in the parsed text.
      displayHeaderFooter: false,
    });
  } finally {
    await page.close();
  }
  return { path: outPath, pageCount };
}

export async function renderCoverLetterPdf(text, identity, outPath) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  const paragraphs = text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${await fontFaceCss()}
  @page { size: Letter; margin: 0.9in; }
  * { font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "dlig" 0; }
  body { font-family: ${FONT_STACK}; font-size: 11pt; line-height: 1.5; color: #111; margin: 0; }
  .head { margin-bottom: 18px; }
  .head .name { font-size: 13pt; font-weight: 700; }
  p { margin: 0 0 10px 0; }
</style></head>
<body>
  <div class="head">
    <div class="name">${esc(identity.name)}</div>
    <div>${esc(identity.email)} | ${esc(identity.phone || '')}</div>
  </div>
  ${paragraphs}
</body></html>`;
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await mkdir(dirname(outPath), { recursive: true });
    await page.pdf({ path: outPath, format: 'Letter', printBackground: true, displayHeaderFooter: false });
  } finally {
    await page.close();
  }
  return outPath;
}

export async function writeResumeText(resume, outPath) {
  // A plain .txt sibling: some ATS parsers still choke on PDFs from certain
  // renderers, and a text copy is the fallback that always parses cleanly.
  const lines = [];
  lines.push(resume.identity.name);
  lines.push(
    [resume.identity.email, resume.identity.phone, resume.identity.linkedin, resume.identity.github]
      .filter(Boolean)
      .join(' | '),
  );
  if (resume.summary) lines.push(resume.summary);
  if (resume.education?.length) {
    lines.push('', 'ACADEMIC DETAILS');
    for (const ed of resume.education) lines.push([ed.dates, ed.degree, ed.school, ed.grade].filter(Boolean).join(' | '));
  }
  if (resume.experience?.length) {
    lines.push('', 'WORK EXPERIENCE');
    for (const e of resume.experience) {
      lines.push(`${[e.company, e.role].filter(Boolean).join(' — ')} [${e.dates}]`);
      for (const b of e.bullets || []) lines.push(`- ${b}`);
    }
  }
  if (resume.projects?.length) {
    lines.push('', 'PROJECTS');
    for (const p of resume.projects) {
      lines.push(`- ${p.name}${p.dates ? ` (${p.dates})` : ''} : ${p.description || (p.bullets || []).join(' ')}${p.repo ? ` ${p.repo}` : ''}`);
    }
  }
  const skills = Object.entries(resume.skills || {}).filter(([, items]) => items?.length);
  if (skills.length) {
    lines.push('', 'TECHNICAL SKILLS');
    for (const [cat, items] of skills) lines.push(`- ${cat}: ${items.join(', ')}`);
  }
  if (resume.certifications?.length) {
    lines.push('', 'CERTIFICATIONS');
    for (const c of resume.certifications) lines.push(`- ${c}`);
  }
  if (resume.extracurricular?.length) {
    lines.push('', 'POSITIONS OF RESPONSIBILITY AND EXTRACURRICULAR');
    for (const x of resume.extracurricular) lines.push(`- ${x}`);
  }
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, lines.join('\n'));
  return outPath;
}
