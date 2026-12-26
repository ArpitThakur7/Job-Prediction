import test from 'node:test';
import assert from 'node:assert/strict';
import { readPosting } from '../../engine/lib/posting.mjs';

const gh = { url: 'https://boards.greenhouse.io/acme/jobs/12', description: 'stub' };
const http404 = async (url) => { throw new Error(`HTTP 404 for ${url}`); };

test('Greenhouse content is decoded and questions keep type, options and required', async () => {
  const seen = [];
  const get = async (url) => {
    seen.push(url);
    return {
      content: '&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;',
      questions: [
        { label: 'Resume/CV', required: true, fields: [{ name: 'resume', type: 'input_file', values: [] }, { name: 'resume_text', type: 'textarea', values: [] }] },
        { label: 'Need a visa?*', required: true, fields: [{ name: 'question_1', type: 'multi_value_single_select', values: [{ label: 'Yes', value: 1 }, { label: 'No', value: 0 }] }] },
      ],
    };
  };
  const p = await readPosting(gh, { get });
  assert.equal(p.description, 'Build & ship');
  assert.equal(p.closed, false);
  assert.deepEqual(p.questions[1], { id: 'question_1', label: 'Need a visa?', type: 'select', options: ['Yes', 'No'], required: true });
  assert.equal(p.questions[0].type, 'file');
  assert.match(seen[0], /boards\/acme\/jobs\/12\?questions=true$/);
  await readPosting({ url: 'https://acme.com/careers?gh_jid=77', board: 'acme' }, { get });
  assert.match(seen[1], /boards\/acme\/jobs\/77\?/);
});

test('Lever joins the whole post', async () => {
  const p = await readPosting({ url: 'https://jobs.lever.co/acme/abc/apply' }, {
    get: async (url) => (assert.equal(url, 'https://api.lever.co/v0/postings/acme/abc'), { descriptionPlain: 'Intro', lists: [{ text: 'You need', content: '<li>SQL</li>' }], additionalPlain: 'Perks' }),
  });
  assert.equal(p.description, 'Intro You need SQL Perks');
  assert.equal(p.questions, null);
});

test('a missing post is closed; a network error is not', async () => {
  assert.equal((await readPosting(gh, { get: http404 })).closed, true);
  const board = { jobs: [{ id: 'other', descriptionPlain: 'x' }] };
  assert.equal((await readPosting({ url: 'https://jobs.ashbyhq.com/acme/gone' }, { get: async () => board })).closed, true);
  assert.equal((await readPosting({ url: 'https://jobs.ashbyhq.com/acme/other/application' }, { get: async () => board })).description, 'x');
  assert.deepEqual(await readPosting(gh, { get: async () => { throw new Error('timeout'); } }), { description: 'stub', closed: false, questions: null });
});
