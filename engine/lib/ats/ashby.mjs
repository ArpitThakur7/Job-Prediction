// Ashby application-form filler, checked against live forms. The form is at `<post>/application`.
// Country fields are plain facts from the profile; everything else a post asks comes in through fillAnswers.
import { attachTo, emptyFields, fillText } from './_shared.mjs';

export function applicationUrl({ url }) {
  const u = new URL(url);
  if (!u.pathname.endsWith('/application')) u.pathname = `${u.pathname.replace(/\/$/, '')}/application`;
  return u.toString();
}

export async function fill(page, { profile, resumePath }) {
  const id = profile.identity;
  const filled = [];
  // By id: the page's first upload box is "Autofill from resume", not the Resume field.
  if (await attachTo(page, '#_systemfield_resume', resumePath)) filled.push('Resume');
  if (await fillText(page, 'Name', id.name)) filled.push('Name');
  if (await fillText(page, 'Email', id.email)) filled.push('Email');
  if (await fillText(page, 'Phone', id.phone)) filled.push('Phone');
  if (await fillText(page, 'Github', id.github)) filled.push('Github');
  if (await fillText(page, 'Linkedin', id.linkedin)) filled.push('LinkedIn');
  if (await fillText(page, 'Country of Residence', id.country)) filled.push('Country of Residence');
  if (await fillText(page, 'Passport Country', id.country)) filled.push('Passport Country');
  return { filled, needsReview: await emptyFields(page) };
}
