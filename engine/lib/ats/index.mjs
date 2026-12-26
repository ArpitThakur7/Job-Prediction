// Picks the form filler for a posting and runs it in a browser tab. Shared by
// single-job prep and auto-apply. It only fills fields; the user sends the form.
import * as greenhouse from './greenhouse.mjs';
import * as ashby from './ashby.mjs';
import * as lever from './lever.mjs';
import * as generic from './generic.mjs';
import { emptyFields, fillAnswers, readQuestions } from './_shared.mjs';

export function detectAts({ url, board } = {}) {
  try {
    const { hostname: host, searchParams } = new URL(url);
    if (/(^|\.)greenhouse\.io$/.test(host) || (board && searchParams.has('gh_jid'))) return { name: 'greenhouse', handler: greenhouse };
    if (/(^|\.)ashbyhq\.com$/.test(host)) return { name: 'ashby', handler: ashby };
    if (/(^|\.)lever\.co$/.test(host)) return { name: 'lever', handler: lever };
  } catch {}
  return { name: 'generic', handler: generic };
}

/** Loads the application form in a new tab. Throws, with the tab closed, when a known site shows no form. */
async function openForm(browser, job) {
  const { name: ats, handler } = detectAts(job);
  const applyUrl = handler.applicationUrl ? handler.applicationUrl(job) : job.url;
  const page = await browser.newPage();
  try {
    await page.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    if (ats !== 'generic') {
      await page.locator('input').first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => {
        throw new Error(applyUrl.includes('/embed/') ? "Open this one on the company's site" : 'No form on the page. The job may be closed');
      });
    }
    await page.waitForTimeout(1500);
  } catch (err) {
    await page.close().catch(() => {});
    throw err;
  }
  return { page, ats, handler, applyUrl };
}

/** The form's questions, read in a background tab. */
export async function readFormQuestions(browser, job) {
  const { page } = await openForm(browser, job);
  try {
    return await readQuestions(page);
  } finally {
    await page.close().catch(() => {});
  }
}

/** Opens the form in a new tab of `browser`, fills the plain facts, then `answers`. The tab stays open. */
export async function openAndFill(browser, job, { profile, resumePath, coverLetterPath, answers = [] }) {
  const { page, ats, handler, applyUrl } = await openForm(browser, job);
  const { filled, needsReview } = await handler.fill(page, { profile, resumePath, coverLetterPath });
  if (ats === 'generic' || !answers.length) return { page, ats, applyUrl, filled, needsReview };
  const done = await fillAnswers(page, answers);
  return { page, ats, applyUrl, filled: [...new Set([...filled, ...done.filled])], needsReview: [...new Set([...done.missed, ...(await emptyFields(page))])] };
}
