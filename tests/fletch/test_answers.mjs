import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TMP = mkdtempSync(join(tmpdir(), 'fletch-answers-'));
mkdirSync(join(TMP, 'config'), { recursive: true });
process.env.FLETCH_ROOT = TMP;
const { answerKey, loadAnswers, saveAnswer, splitAnswers } = await import('../../engine/lib/answers.mjs');

const q = (id, label, extra = {}) => ({ id, label, type: 'text', options: [], required: true, ...extra });
const yesNo = { type: 'select', options: ['Yes', 'No'] };
const visa = q('v', 'Do you need visa sponsorship?', yesNo);

test('sponsorship is asked, with the draft as a suggestion', () => {
  const r = splitAnswers([visa], [{ id: 'v', answer: 'No' }], {});
  assert.deepEqual(r, { fill: [], ask: [{ question: visa, suggestion: 'No' }] });
});

test('a saved answer fills the same question, whatever its case and punctuation', () => {
  const saved = { [answerKey(visa)]: 'No' };
  const again = { ...visa, id: 'other', label: 'do you need visa sponsorship' };
  assert.deepEqual(splitAnswers([again], [], saved).fill, [{ question: again, answer: 'No', from: 'you' }]);
  const reversed = q('r', 'Are you authorized to work without visa sponsorship?', yesNo);
  assert.equal(splitAnswers([reversed], [], saved).ask.length, 1);
});

test('an answer outside the options is asked', () => {
  const tool = q('t', 'Favourite tool', { type: 'select', options: ['Git', 'SVN'] });
  assert.deepEqual(splitAnswers([tool], [{ id: 't', answer: 'git hub' }], {}).ask, [{ question: tool, suggestion: null }]);
  assert.deepEqual(splitAnswers([tool], [{ id: 't', answer: 'Git' }], {}).ask, [{ question: tool, suggestion: 'Git' }]);
});

test('an essay is filled from the draft; a consent box is asked', () => {
  const why = q('w', 'Why do you want this job?', { type: 'textarea' });
  const consent = q('c', 'I agree to the privacy policy', { type: 'multi', options: ['I agree'] });
  const r = splitAnswers([why, consent], [{ id: 'w', answer: 'I like data.' }, { id: 'c', answer: ['I agree'] }], {});
  assert.deepEqual(r.fill.map((f) => f.question.id), ['w']);
  assert.deepEqual(r.ask, [{ question: consent, suggestion: ['I agree'] }]);
});

test('profile facts need no draft, and files, optional blanks and unknown menus are left to the form', () => {
  const identity = { name: 'Asha Rao', email: 'a@x.in', phone: '1', linkedin: 'linkedin.com/in/asha', github: 'asha', location: 'Shimla, India' };
  const r = splitAnswers([
    q('first_name', 'First Name'), q('resume', 'Resume', { type: 'file' }), q('g', 'GitHub URL'), q('l', 'Current location'),
    q('o', 'Anything else?', { required: false }), q('m', 'City', { type: 'select' }), q('s', 'What is your gender?', { ...yesNo, required: false }),
  ], [], {}, identity);
  assert.deepEqual(r.fill.map((f) => [f.question.id, f.answer, f.from]), [['g', 'asha', 'profile'], ['l', 'Shimla, India', 'profile']]);
  assert.deepEqual(r.ask, []);
});

test('saveAnswer keeps other answers', async () => {
  await saveAnswer(visa, 'No');
  await saveAnswer(q('x', 'Notice period'), 'None');
  assert.deepEqual(await loadAnswers(), { [answerKey(visa)]: 'No', [answerKey(q('y', 'Notice period?'))]: 'None' });
});

test('an answer about one company is not saved for the next', async () => {
  const before = await loadAnswers();
  for (const label of ['Why do you want to work here?', 'What excites you about this role?', 'Have you worked for us before?', 'Cover letter']) await saveAnswer(q('w', label, { type: 'textarea' }), 'Because of Acme');
  assert.deepEqual(await loadAnswers(), before);
});

test('a question that only mentions LinkedIn does not get the profile link', () => {
  const identity = { linkedin: 'linkedin.com/in/asha', github: 'asha' };
  const heard = q('h', 'How did you hear about us? (LinkedIn, GitHub, friend)');
  assert.deepEqual(splitAnswers([heard], [], {}, identity).ask, [{ question: heard, suggestion: null }]);
  for (const label of ['LinkedIn Profile', 'LinkedIn URL', 'Please share your LinkedIn profile link', "What's your LinkedIn?", 'GitHub (optional)']) assert.equal(splitAnswers([q('l', label)], [], {}, identity).fill[0]?.from, 'profile', label);
});

test('a declaration is never ticked from a draft, whatever its wording', () => {
  const sanctions = q('s', 'Please confirm whether any of the below applies to you.', { type: 'multi', options: ['Resident of X', 'None of the above'] });
  const r = splitAnswers([sanctions], [{ id: 's', answer: ['None of the above'] }], {});
  assert.deepEqual(r, { fill: [], ask: [{ question: sanctions, suggestion: ['None of the above'] }] });
});

test('"preferred" is not a referral', () => {
  assert.equal(splitAnswers([q('p', 'Preferred First Name')], [{ id: 'p', answer: 'Asha' }], {}).fill[0]?.from, 'draft');
});

test('personal questions are asked however they are worded', () => {
  for (const label of ['Are you willing to undergo a background check?', 'Marital status', 'Caste category', 'Are you able to work from our office 3 days a week?', 'Have you ever worked at Acme?', 'Do any relatives work here?', 'Do you hold any other offers?', 'Religion', 'Do you have a non-compete agreement?', 'Current pay', 'When can you join?']) {
    const question = q('p', label);
    assert.equal(splitAnswers([question], [{ id: 'p', answer: 'Yes' }], {}).ask.length, 1, label);
  }
});
