import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readQuestions, emptyFields, fillAnswers } from '../../engine/lib/ats/_shared.mjs';
import { detectAts } from '../../engine/lib/ats/index.mjs';
import * as lever from '../../engine/lib/ats/lever.mjs';
import * as greenhouse from '../../engine/lib/ats/greenhouse.mjs';
import * as ashby from '../../engine/lib/ats/ashby.mjs';

// Small local copies of the live forms' markup. No site is contacted.
const { chromium } = createRequire(new URL('../../engine/package.json', import.meta.url))('playwright');
const browser = await chromium.launch().catch(() => null);
const browserTest = (name, fn) => test(name, { skip: !browser && 'Chromium is not installed (npx playwright install chromium)' }, fn);
test.after(() => browser?.close());

const PDF = join(mkdtempSync(join(tmpdir(), 'fletch-form-')), 'resume.pdf');
writeFileSync(PDF, '%PDF-1.4');
const args = { profile: { identity: { name: 'Asha Rao', email: 'asha@example.com', phone: '+91 90000 00000', linkedin: 'linkedin.com/in/asha' } }, resumePath: PDF };
const open = async (site, query = '') => {
  const page = await browser.newPage();
  await page.goto(new URL(`../fixtures/forms/${site}.html${query}`, import.meta.url).href);
  return page;
};
const answer = (questions, label, value) => ({ question: questions.find((q) => q.label === label), answer: value });

test('Lever and Ashby open the form, not the post', () => {
  const id = '5209b0ac-a8a3-4280-a9b3-92086a2482b5';
  assert.equal(lever.applicationUrl({ url: `https://jobs.lever.co/acme/${id}` }), `https://jobs.lever.co/acme/${id}/apply`);
  assert.equal(lever.applicationUrl({ url: `https://jobs.lever.co/acme/${id}/apply?lever-source=x` }), `https://jobs.lever.co/acme/${id}/apply?lever-source=x`);
  assert.equal(ashby.applicationUrl({ url: `https://jobs.ashbyhq.com/acme/${id}` }), `https://jobs.ashbyhq.com/acme/${id}/application`);
});

test('a Greenhouse job on a company site opens the Greenhouse form', () => {
  const job = { url: 'https://careers.acme.com/jobs?gh_jid=123', board: 'acme' };
  assert.equal(detectAts(job).name, 'greenhouse');
  assert.equal(greenhouse.applicationUrl(job), 'https://boards.greenhouse.io/embed/job_app?for=acme&token=123');
  assert.equal(greenhouse.applicationUrl({ url: 'https://boards.greenhouse.io/acme/jobs/9' }), 'https://boards.greenhouse.io/acme/jobs/9');
  assert.equal(detectAts({ url: job.url }).name, 'generic');
});

browserTest('Lever questions come back grouped, with their options', async () => {
  const page = await open('lever');
  const qs = await readQuestions(page);
  assert.deepEqual(qs.map((q) => q.label), ['Resume/CV', 'Full name', 'Email', 'Phone', 'LinkedIn URL', 'What is your notice period?', 'Expected CTC', 'Can you work US hours?', 'Do you need a visa?', 'Which do you know?']);
  assert.deepEqual(qs[5], { id: 'cards[a1][field0]', label: 'What is your notice period?', type: 'textarea', options: [], required: true });
  assert.deepEqual(qs[6], { id: 'cards[a1][field1]', label: 'Expected CTC', type: 'select', options: ['< 10 LPA', '10 - 15 LPA'], required: true });
  assert.deepEqual(qs[7], { id: 'cards[a1][field2]', label: 'Can you work US hours?', type: 'select', options: ['Yes', 'No'], required: false });
  assert.equal(qs[9].type, 'multi');
});

browserTest('Lever answers land in their own field', async () => {
  const page = await open('lever');
  const { filled } = await lever.fill(page, args);
  assert.ok(['Name', 'Email', 'Phone', 'LinkedIn', 'Resume'].every((f) => filled.includes(f)), String(filled));
  const qs = await readQuestions(page);
  const r = await fillAnswers(page, [
    answer(qs, 'What is your notice period?', 'None'),
    answer(qs, 'Expected CTC', '< 10 LPA'),
    answer(qs, 'Can you work US hours?', 'Yes'),
    answer(qs, 'Do you need a visa?', 'No'),
    answer(qs, 'Which do you know?', ['Python', 'SQL']),
  ]);
  assert.deepEqual(r.missed, []);
  assert.deepEqual(await page.locator('input:checked').evaluateAll((els) => els.map((e) => `${e.name}=${e.value}`)), ['cards[a1][field2]=Yes', 'cards[a1][field3]=No', 'cards[a1][field4]=Python', 'cards[a1][field4]=SQL']);
  assert.equal(await page.locator('select').inputValue(), '< 10 LPA');
  assert.deepEqual(await emptyFields(page), []);
});

browserTest('an option the form does not offer is left empty and reported', async () => {
  const page = await open('lever');
  const qs = await readQuestions(page);
  const r = await fillAnswers(page, [answer(qs, 'Expected CTC', '6 LPA'), answer(qs, 'Do you need a visa?', 'Maybe')]);
  assert.deepEqual(r, { filled: [], missed: ['Expected CTC', 'Do you need a visa?'] });
  assert.equal(await page.locator('input:checked').count(), 0);
});

browserTest('Ashby: the resume goes in the Resume field, and Yes/No buttons are pressed', async () => {
  const page = await open('ashby');
  await ashby.fill(page, args);
  assert.equal(await page.locator('#_systemfield_resume').evaluate((e) => e.files.length), 1);
  assert.equal(await page.locator('#autofill').evaluate((e) => e.files.length), 0);
  const qs = await readQuestions(page);
  assert.deepEqual(qs.find((q) => q.id === 'q-city'), { id: 'q-city', label: 'Based out of Bangalore', type: 'select', options: ['Yes', 'No'], required: true });
  assert.deepEqual(qs.find((q) => q.id === 'q-age').options, ['Under 30', '30 to 40']);
  const r = await fillAnswers(page, [answer(qs, 'Based out of Bangalore', 'No'), answer(qs, 'Why us?', 'I like maps.'), answer(qs, 'What is your current age?', 'Under 30')]);
  assert.deepEqual(r.missed, []);
  assert.equal(await page.locator('[data-option=no]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await emptyFields(page), []);
});

browserTest('Greenhouse: text and dropdown answers survive the resume upload', async () => {
  const page = await open('greenhouse');
  const { filled, needsReview } = await greenhouse.fill(page, args);
  assert.ok(filled.includes('Resume') && filled.includes('First Name'), String(filled));
  assert.deepEqual(needsReview, ['How did you hear about us?', 'Do you need sponsorship?', 'Which apply to you?']);
  const sponsor = { id: 'question_2', label: 'Do you need sponsorship?', type: 'select', options: ['Yes', 'No', 'Not sure'], required: true };
  const r = await fillAnswers(page, [{ question: sponsor, answer: 'No' }, { question: { ...sponsor, id: 'question_1', label: 'How', type: 'text', options: [] }, answer: 'LinkedIn' }, { question: { ...sponsor, id: 'question_3[]', label: 'Which apply to you?', type: 'multi', options: ['Student', 'None of these'] }, answer: ['None of these'] }]);
  assert.deepEqual(r.missed, []);
  assert.equal(await page.locator('.select__single-value').innerText(), 'No');
  assert.deepEqual(await emptyFields(page), []);
  assert.equal(await page.locator('#first_name').inputValue(), 'Asha');
});

browserTest('Greenhouse: a resume the page refused is reported as missing, not filled', async () => {
  const page = await open('greenhouse', '?refuse');
  const { filled, needsReview } = await greenhouse.fill(page, args);
  assert.ok(!filled.includes('Resume'), String(filled));
  assert.ok(needsReview.includes('Resume/CV'), String(needsReview));
  assert.equal(await page.locator('#first_name').inputValue(), 'Asha');
});
