// Greenhouse application-form filler, checked against live forms. Fills exact facts only (name, email,
// phone, LinkedIn, resume and cover letter). Answers to a post's own questions come in through
// fillAnswers, after the user or their resume has settled them.
import { attachTo, emptyFields, fillText } from './_shared.mjs';

/** Many companies show Greenhouse jobs on their own site (`?gh_jid=`); the plain Greenhouse form still exists. */
export function applicationUrl(job) {
  const id = job.board && !/greenhouse\.io$/.test(new URL(job.url).hostname) && new URL(job.url).searchParams.get('gh_jid');
  return id ? `https://boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(job.board)}&token=${id}` : job.url;
}

/** The page takes a file only after its signed upload slot has loaded, and swaps the file input for the file's name once it has it. */
async function upload(page, selector, filePath) {
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((r) => r.name.includes('presigned_fields') && r.responseEnd), null, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);
  if (!(await attachTo(page, selector, filePath))) return false;
  return page.locator(selector).waitFor({ state: 'detached', timeout: 10_000 }).then(() => true, () => false);
}

export async function fill(page, { profile, resumePath, coverLetterPath }) {
  const id = profile.identity;
  const [firstName, ...rest] = (id.name || '').split(' ');
  const lastName = rest.join(' ');

  // Files first: attaching one can remount the live form and wipe text fields filled before it.
  const filled = [];
  const missing = [];
  if (await upload(page, '#resume', resumePath)) filled.push('Resume');
  else missing.push('Resume/CV');
  if (coverLetterPath && (await upload(page, '#cover_letter', coverLetterPath))) filled.push('Cover Letter');
  if (await fillText(page, 'First Name', firstName)) filled.push('First Name');
  if (await fillText(page, 'Last Name', lastName)) filled.push('Last Name');
  if (await fillText(page, 'Email', id.email)) filled.push('Email');
  if (await fillText(page, 'Phone', id.phone)) filled.push('Phone');
  if (await fillText(page, 'LinkedIn Profile', id.linkedin)) filled.push('LinkedIn');

  return { filled, needsReview: [...new Set([...missing, ...(await emptyFields(page))])] };
}
