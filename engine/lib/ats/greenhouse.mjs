// Greenhouse application-form filler, checked against live forms. Fills exact facts only (name, email,
// phone, LinkedIn, resume and cover letter). Answers to a post's own questions come in through
// fillAnswers, after the user or their resume has settled them.
import { emptyFields, fillText } from './_shared.mjs';

/** Many companies show Greenhouse jobs on their own site (`?gh_jid=`); the plain Greenhouse form still exists. */
export function applicationUrl(job) {
  const id = job.board && !/greenhouse\.io$/.test(new URL(job.url).hostname) && new URL(job.url).searchParams.get('gh_jid');
  return id ? `https://boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(job.board)}&token=${id}` : job.url;
}

async function attachFile(page, groupNameRe, filePath, label) {
  if (!filePath) return false;
  try {
    const group = page.getByRole('group', { name: groupNameRe }).first();
    if (!(await group.count())) return false;
    const attachButton = group.getByRole('button', { name: 'Attach', exact: false }).first();
    if (!(await attachButton.count())) return false;
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      attachButton.click(),
    ]);
    await chooser.setFiles(filePath);
    return true;
  } catch (err) {
    console.warn(`    (${label} attach failed: ${err.message.split('\n')[0]})`);
    return false;
  }
}

export async function fill(page, { profile, resumePath, coverLetterPath }) {
  const id = profile.identity;
  const [firstName, ...rest] = (id.name || '').split(' ');
  const lastName = rest.join(' ');

  // Files first: attaching one remounts the live form and wipes every text field filled before it.
  const filled = [];
  if (await attachFile(page, /resume/i, resumePath, 'Resume')) filled.push('Resume');
  if (coverLetterPath && (await attachFile(page, /cover letter/i, coverLetterPath, 'Cover Letter'))) {
    filled.push('Cover Letter');
  }
  if (await fillText(page, 'First Name', firstName)) filled.push('First Name');
  if (await fillText(page, 'Last Name', lastName)) filled.push('Last Name');
  if (await fillText(page, 'Email', id.email)) filled.push('Email');
  if (await fillText(page, 'Phone', id.phone)) filled.push('Phone');
  if (await fillText(page, 'LinkedIn Profile', id.linkedin)) filled.push('LinkedIn');

  return { filled, needsReview: await emptyFields(page) };
}
