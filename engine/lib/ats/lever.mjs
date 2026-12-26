// Lever application-form filler, written from the live hosted form
// (jobs.lever.co/{company}/{id}/apply). Lever shows a captcha on send, which is the user's to solve.
import { attachTo, emptyFields, fillText } from './_shared.mjs';

/** Some feeds link to the post, some to the form. The form is at `<post>/apply`. */
export function applicationUrl({ url }) {
  const u = new URL(url);
  if (!u.pathname.endsWith('/apply')) u.pathname = `${u.pathname.replace(/\/$/, '')}/apply`;
  return u.toString();
}

export async function fill(page, { profile, resumePath }) {
  const id = profile.identity;
  const filled = [];
  // Lever reads the resume and fills fields from it, so wait for that before typing over them.
  if (await attachTo(page, 'input[name="resume"]', resumePath)) {
    filled.push('Resume');
    await page.locator('.resume-upload-success, .resume-upload-failure').filter({ visible: true }).first().waitFor({ timeout: 10_000 }).catch(() => {});
  }
  if (await fillText(page, 'Full Name', id.name)) filled.push('Name');
  if (await fillText(page, 'Email', id.email)) filled.push('Email');
  if (await fillText(page, 'Phone', id.phone)) filled.push('Phone');
  if (await fillText(page, 'Current location', id.location)) filled.push('Location');
  if (await fillText(page, 'LinkedIn', id.linkedin)) filled.push('LinkedIn');
  if (await fillText(page, 'GitHub', id.github)) filled.push('GitHub');
  return { filled, needsReview: await emptyFields(page) };
}
