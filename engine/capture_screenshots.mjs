// Captures the README screenshots from a running local stack.
//   1. Start backend, engine and frontend (run.bat, or the three dev servers).
//   2. node engine/capture_screenshots.mjs
// Images are written to docs/screenshots/.

import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const outputDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/screenshots');
const BASE = process.env.SCREENSHOT_BASE_URL || 'http://localhost:3000';
fs.mkdirSync(outputDir, { recursive: true });

const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// Made-up jobs, so the auto-apply picture never shows where the user is really applying.
const choice = (id, label, options) => ({ id, label, type: 'select', options, required: true });
const sampleRun = {
  running: false, selecting: false, startedAt: null, finishedAt: null, settings: null, skipped: [],
  items: [
    {
      url: 'https://example.com/1', slug: 'a', company: 'Demo Analytics', title: 'Associate Data Scientist', location: 'Bengaluru, India', score: 88, state: 'answers', answers: [],
      ask: [
        { question: choice('q1', 'Do you need visa sponsorship to work in India?', ['Yes', 'No']), suggestion: 'No' },
        { question: choice('q2', 'Are you able to start within 30 days?', ['Yes', 'No']), suggestion: null },
      ],
    },
    {
      url: 'https://example.com/2', slug: 'b', company: 'Example AI', title: 'Junior ML Engineer', location: 'Remote', score: 84, state: 'ready', ask: [],
      filled: ['Resume', 'Name', 'Email', 'Phone'], needsReview: ['Expected salary'],
      answers: [{ label: 'Why do you want to work here?', answer: 'I like ranking problems.', from: 'draft' }],
    },
  ],
};

const shots = [
  { name: '01_home.png', path: '/', wait: 6000 },
  { name: '02_job_feed.png', path: '/jobs', wait: 4000 },
  {
    name: '03_filters.png',
    path: '/jobs',
    wait: 4000,
    async act(page) {
      await page.getByLabel('Search jobs').fill('python');
      await page.getByLabel('Minimum fit score').fill('60');
      await page.getByRole('button', { name: 'Remote', exact: true }).click();
      await page.getByRole('button', { name: 'Full-time' }).click();
      await page.getByPlaceholder('e.g. sales, manager').fill('senior, manager');
      await page.waitForTimeout(1200);
    },
  },
  {
    name: '04_job_preview.png',
    path: '/jobs',
    wait: 4000,
    async act(page) {
      await page.getByRole('button', { name: 'Details' }).first().click();
      await page.waitForTimeout(1500);
    },
  },
  { name: '05_resume_check.png', path: '/analyzer', wait: 4000 },
  {
    name: '08_auto_apply.png',
    path: '/jobs',
    wait: 4000,
    async act(page) {
      await page.route('**/api/autopilot/status', (r) => r.fulfill({ json: sampleRun, headers: { 'access-control-allow-origin': '*' } }));
      await page.getByRole('button', { name: 'Auto-apply' }).click();
      await page.getByText('Needs your answer', { exact: true }).waitFor();
      await page.waitForTimeout(800);
    },
  },
  // Left out on purpose: Resume studio shows the contact details from your own resume, and the
  // tracker is empty until a scan adds matches.
  { name: '06_mobile_home.png', path: '/', wait: 6000, device: phone },
  {
    name: '07_mobile_filters.png',
    path: '/jobs',
    wait: 4000,
    device: phone,
    async act(page) {
      await page.getByRole('button', { name: /^Filters/ }).click();
      await page.waitForTimeout(800);
    },
  },
];

const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;
for (const shot of shots) {
  const context = await browser.newContext({ ...(shot.device || desktop), colorScheme: 'light' });
  const page = await context.newPage();
  try {
    await page.goto(BASE + shot.path, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(shot.wait);
    if (shot.act) await shot.act(page);
    // Hide the Next.js dev indicator so it doesn't appear in published images.
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
    await page.screenshot({ path: path.join(outputDir, shot.name) });
    console.log('saved', shot.name);
  } catch (err) {
    failed++;
    console.error('failed', shot.name, err.message.split('\n')[0]);
  }
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
