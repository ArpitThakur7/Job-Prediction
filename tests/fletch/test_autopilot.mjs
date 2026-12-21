import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TMP = mkdtempSync(join(tmpdir(), 'fletch-autopilot-'));
mkdirSync(join(TMP, 'config'), { recursive: true });
process.env.FLETCH_ROOT = TMP;

const { pickJobs, normalizeSettings, saveSettings, loadSettings } = await import('../../engine/lib/autopilot.mjs');
const { extractEmails, candidateSites, jsonLdPeople, htmlToText } = await import('../../engine/lib/contacts.mjs');

const gh = (id, company, score, source = 'greenhouse') => ({ url: `https://boards.greenhouse.io/${company}/jobs/${id}`, company, combinedScore: score, source });

test('pickJobs keeps jobs at or above the score, best first, within the caps', () => {
  const jobs = [gh(1, 'acme', 85), gh(2, 'acme', 95), gh(3, 'acme', 90), gh(4, 'beta', 79), gh(5, 'gamma', 81)];
  const picked = pickJobs(jobs, normalizeSettings({ minScore: 80, maxPerCompany: 2 }));
  assert.deepEqual(picked.map((j) => j.url.split('/').pop()), ['2', '3', '5']);
});

test('pickJobs skips done urls, unknown forms, other sources and skipped companies', () => {
  const jobs = [
    gh(1, 'acme', 99),
    { url: 'https://example.com/careers/1', company: 'own-site', combinedScore: 98, source: 'hn-hiring' },
    gh(2, 'beta', 97, 'lever'),
    gh(3, 'Skip Me Inc', 96),
    gh(4, 'delta', 95),
  ];
  const settings = normalizeSettings({ sources: ['greenhouse'], skipCompanies: 'skip me', maxJobs: 5 });
  assert.deepEqual(pickJobs(jobs, settings, new Set([jobs[0].url])).map((j) => j.company), ['delta']);
  assert.equal(pickJobs(jobs, normalizeSettings({ knownAtsOnly: false, maxJobs: 1 }))[0].company, 'acme');
});

test('settings are clamped and saved', async () => {
  const s = normalizeSettings({ minScore: 150, maxJobs: 0, resumeMode: 'weird', skipCompanies: 'a, b ,' });
  assert.equal(s.minScore, 100);
  assert.equal(s.maxJobs, 1);
  assert.equal(s.resumeMode, 'tailored');
  assert.deepEqual(s.skipCompanies, ['a', 'b']);
  await saveSettings({ minScore: 85, resumeMode: 'master' });
  const loaded = await loadSettings();
  assert.equal(loaded.minScore, 85);
  assert.equal(loaded.resumeMode, 'master');
});

test('extractEmails drops images, no-reply and tracker addresses', () => {
  const text = 'Write to Jobs@Acme.com or hr@acme.io. logo@2x.png noreply@acme.com abc@o1.ingest.sentry.io';
  assert.deepEqual(extractEmails(text), ['jobs@acme.com', 'hr@acme.io']);
});

test('candidateSites prefers a company link in the post over guessed domains', () => {
  const sites = candidateSites({ company: 'Acme Technologies Inc', description: 'See https://boards.greenhouse.io/x and https://acme.dev/about' });
  assert.equal(sites[0], 'https://acme.dev');
  assert.ok(sites.includes('https://acme.com'));
  assert.ok(!sites.some((s) => s.includes('greenhouse')));
});

test('jsonLdPeople reads Person entries and founders', () => {
  const html = '<script type="application/ld+json">{"@type":"Organization","founder":[{"name":"Ada Lane"}],"employee":{"@type":"Person","name":"Sam Roy","jobTitle":"Head of Talent"}}</script>';
  assert.deepEqual(jsonLdPeople(html), [
    { name: 'Ada Lane', role: 'Founder' },
    { name: 'Sam Roy', role: 'Head of Talent' },
  ]);
  assert.equal(htmlToText('<p>Hi&nbsp;<b>there</b></p><script>x()</script>'), 'Hi there');
});

test('adjacentPeople pairs a name element with the role element after it', async () => {
  const { adjacentPeople } = await import('../../engine/lib/contacts.mjs');
  const html = '<h2>Meet Our Team</h2><p>Founder</p><div><h3>Jane Doe</h3><p>Co-founder &amp; CEO</p></div><h3>Raj Mehta</h3><span>Head of Talent</span><h3>Read More</h3><p>Director</p>';
  assert.deepEqual(adjacentPeople(html), [
    { name: 'Jane Doe', role: 'Co-founder & CEO' },
    { name: 'Raj Mehta', role: 'Head of Talent' },
  ]);
  assert.ok(candidateSites({ company: 'Snorkel AI' }).includes('https://snorkel.ai'));
});
