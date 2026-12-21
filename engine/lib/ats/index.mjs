// Picks the form filler for a posting and runs it in a browser tab. Shared by
// single-job prep and auto-apply. It only fills fields; the user sends the form.
import * as greenhouse from './greenhouse.mjs';
import * as ashby from './ashby.mjs';
import * as lever from './lever.mjs';
import * as generic from './generic.mjs';

export function detectAts(url) {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)greenhouse\.io$/.test(host)) return { name: 'greenhouse', handler: greenhouse };
    if (/(^|\.)ashbyhq\.com$/.test(host)) return { name: 'ashby', handler: ashby };
    if (/(^|\.)lever\.co$/.test(host)) return { name: 'lever', handler: lever };
  } catch {}
  return { name: 'generic', handler: generic };
}

/** Opens the application form in a new tab of `browser` and fills the plain facts. The tab stays open. */
export async function openAndFill(browser, job, { profile, resumePath, coverLetterPath }) {
  const { name: ats, handler } = detectAts(job.url);
  const applyUrl = handler.applicationUrl ? handler.applicationUrl(job.url) : job.url;
  const page = await browser.newPage();
  await page.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  const { filled, needsReview } = await handler.fill(page, { profile, resumePath, coverLetterPath });
  return { page, ats, applyUrl, filled, needsReview };
}
