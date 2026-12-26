import test from 'node:test';
import assert from 'node:assert/strict';
import { loadProviders, resolveProvider } from '../../engine/providers/_registry.mjs';
import { dedupe } from '../../engine/lib/filter.mjs';

test('Provider registry auto-discovers all providers', async () => {
  const providers = await loadProviders();
  assert.ok(providers.size >= 8, `Expected at least 8 providers, got ${providers.size}`);

  const requiredIds = ['greenhouse', 'lever', 'ashby', 'remoteok', 'remotive', 'hn-hiring', 'unstop'];
  for (const id of requiredIds) {
    assert.ok(providers.has(id), `Missing provider: ${id}`);
    const p = providers.get(id);
    assert.equal(p.id, id);
    assert.equal(typeof p.fetch, 'function', `Provider ${id} fetch must be a function`);
    assert.equal(typeof p.detect, 'function', `Provider ${id} detect must be a function`);
  }
});

test('resolveProvider detects ATS patterns correctly', async () => {
  const gh = await resolveProvider({ name: 'GitLab', slug: 'gitlab', careers_url: 'https://job-boards.greenhouse.io/gitlab' });
  assert.equal(gh?.provider?.id, 'greenhouse');

  const ash = await resolveProvider({ name: 'Linear', slug: 'linear', careers_url: 'https://jobs.ashbyhq.com/linear' });
  assert.equal(ash?.provider?.id, 'ashby');

  const lev = await resolveProvider({ name: 'Figma', slug: 'figma', careers_url: 'https://jobs.lever.co/figma' });
  assert.equal(lev?.provider?.id, 'lever');

  const rok = await resolveProvider({ name: 'RemoteOK Feed', provider: 'remoteok' });
  assert.equal(rok?.provider?.id, 'remoteok');
});

test('dedupe removes duplicate URLs while retaining richest description', () => {
  const jobs = [
    { url: 'https://job.test/1', title: 'SWE 1', company: 'Acme', description: 'short' },
    { url: 'https://job.test/1', title: 'SWE 1 Full', company: 'Acme', description: 'detailed description with requirements and benefits' },
    { url: 'https://job.test/2', title: 'SWE 2', company: 'Beta', description: 'desc 2' },
  ];

  const deduped = dedupe(jobs);
  assert.equal(deduped.length, 2);
  const j1 = deduped.find((j) => j.url === 'https://job.test/1');
  assert.equal(j1.description, 'detailed description with requirements and benefits');
});

test('new providers are registered and resolve from their careers URLs', async () => {
  const providers = await loadProviders();
  for (const id of ['himalayas', 'jobicy', 'arbeitnow', 'weworkremotely', 'smartrecruiters', 'recruitee', 'workable', 'workday', 'adzuna', 'jooble']) {
    assert.ok(providers.has(id), `Missing provider: ${id}`);
  }
  const cases = [
    ['https://jobs.smartrecruiters.com/BoschGroup', 'smartrecruiters'],
    ['https://bunq.recruitee.com', 'recruitee'],
    ['https://apply.workable.com/huggingface', 'workable'],
    ['https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite', 'workday'],
  ];
  for (const [careers_url, id] of cases) {
    const r = await resolveProvider({ name: 'X', careers_url });
    assert.equal(r?.provider?.id, id, careers_url);
  }
  const wd = await resolveProvider({ name: 'X', careers_url: 'https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite' });
  assert.equal(wd.url, 'https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/NVIDIAExternalCareerSite/jobs');
  // A look-alike host must not be claimed.
  assert.equal(await resolveProvider({ name: 'X', careers_url: 'https://evil.com/nvidia.wd5.myworkdayjobs.com/x' }), null);
});

test('workday helpers parse posted dates and multi-site locations', async () => {
  const { postedOnToMs, workdayLocation } = await import('../../engine/providers/workday.mjs');
  const now = 1_000_000_000_000;
  assert.equal(postedOnToMs('Posted Today', now), now);
  assert.equal(postedOnToMs('Posted Yesterday', now), now - 86_400_000);
  assert.equal(postedOnToMs('Posted 30+ Days Ago', now), now - 30 * 86_400_000);
  assert.equal(postedOnToMs('soon', now), undefined);
  assert.equal(workdayLocation({ locationsText: 'India, Bengaluru' }), 'India, Bengaluru');
  assert.equal(
    workdayLocation({ locationsText: '2 Locations', externalPath: '/job/US-CA-Santa-Clara/SWE_JR1' }),
    'US CA Santa Clara (+ more, 2 Locations)',
  );
});

test('We Work Remotely RSS parses company, title and escaped HTML', async () => {
  const { parseFeed } = await import('../../engine/providers/weworkremotely.mjs');
  const xml = `<rss><channel><item>
    <title>Acme &amp; Co: Senior Backend Engineer</title>
    <region>Anywhere in the World</region>
    <description>&lt;p&gt;Build &amp;amp; ship APIs&lt;/p&gt;</description>
    <pubDate>Thu, 19 Nov 2026 16:12:15 +0000</pubDate>
    <guid>https://weworkremotely.com/remote-jobs/acme-senior-backend</guid>
  </item><item><title>No link</title><guid>https://evil.example/x</guid></item></channel></rss>`;
  const jobs = parseFeed(xml);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].company, 'Acme & Co');
  assert.equal(jobs[0].title, 'Senior Backend Engineer');
  assert.equal(jobs[0].description, 'Build & ship APIs');
  assert.equal(jobs[0].location, 'Remote (Anywhere in the World)');
  assert.ok(jobs[0].postedAt > 0);
});

test('keyed providers fail clearly without keys and never leak them', async () => {
  const { redact } = await import('../../engine/providers/_http.mjs');
  const err = redact(new Error('HTTP 401 for https://api.adzuna.com/x?app_id=ID1&app_key=SECRET'), 'ID1', 'SECRET');
  assert.ok(!err.message.includes('SECRET') && !err.message.includes('ID1'));

  const providers = await loadProviders();
  const saved = { ...process.env };
  delete process.env.ADZUNA_APP_ID;
  delete process.env.JOOBLE_API_KEY;
  try {
    await assert.rejects(providers.get('adzuna').fetch({ name: 'A', provider: 'adzuna' }), /ADZUNA_APP_ID/);
    await assert.rejects(providers.get('jooble').fetch({ name: 'J', provider: 'jooble' }), /JOOBLE_API_KEY/);
  } finally {
    Object.assign(process.env, saved);
  }
});

test('unstop reports a refusal instead of returning no jobs', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Forbidden', { status: 403 }));
  const providers = await loadProviders();
  await assert.rejects(providers.get('unstop').fetch({ name: 'U', provider: 'unstop' }), /HTTP 403/);
});
