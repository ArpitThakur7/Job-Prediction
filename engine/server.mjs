import { createServer } from 'node:http';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { ROOT, loadProfile, loadBoards, loadYaml } from './lib/config.mjs';
import { XlsxStore } from './lib/store/xlsx-store.mjs';
import { loadProviders, resolveProvider } from './providers/_registry.mjs';
import { fetchAllJobs } from './lib/discover.mjs';
import { applyFilters } from './lib/filter.mjs';
import { getRescoreStatus, rescoreBasicJobsIfBackendBack, rescoreSavedJobs, scoreJobs, writeJsonAtomic } from './lib/scoring.mjs';
import { buildSystemPrompt, finalizeTailoredJob, tailorForJob } from './tailor.mjs';
import { getCachedReview, readMasterResume, resumeHash, reviewJob } from './lib/review.mjs';
import { chromium } from 'playwright';
import * as greenhouseFiller from './lib/ats/greenhouse.mjs';
import * as ashbyFiller from './lib/ats/ashby.mjs';
import * as leverFiller from './lib/ats/lever.mjs';
import * as genericFiller from './lib/ats/generic.mjs';
import yaml from 'js-yaml';
import 'dotenv/config';
import { allowedOrigins, checkRequest, corsHeaders, isInside, MAX_BODY_BYTES } from './lib/request-guard.mjs';
import * as jobHunt from './lib/job-hunt.mjs';

const PORT = Number(process.env.SALVO_ENGINE_PORT || process.env.DASHBOARD_PORT || 4173);
const STORE = new XlsxStore(join(ROOT, 'data/applications.xlsx'));
const GENERATED_DIR = resolve(join(ROOT, 'data/generated'));

// Active background scan tasks and SSE listeners
const activeScans = new Map();
let scanCounter = 0;

const ALLOWED_ORIGINS = allowedOrigins();

// CORS is echoed only for the origin the request guard approved (stored on res).
function sendCors(res) {
  for (const [k, v] of Object.entries(corsHeaders(res.salvoOrigin))) res.setHeader(k, v);
}

function sendJson(res, status, data) {
  sendCors(res);
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error('Request body too large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        const err = new Error('Request body is not valid JSON');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function detectAtsHandler(url) {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)greenhouse\.io$/.test(host)) return { name: 'greenhouse', handler: greenhouseFiller };
    if (/(^|\.)ashbyhq\.com$/.test(host)) return { name: 'ashby', handler: ashbyFiller };
    if (/(^|\.)lever\.co$/.test(host)) return { name: 'lever', handler: leverFiller };
  } catch {}
  return { name: 'generic', handler: genericFiller };
}

// ---------------------------------------------------------------------------
// Route Handlers
// ---------------------------------------------------------------------------

// Track the currently running scan to prevent duplicate concurrent scans
let activeScanId = null;

async function handleHealth(res) {
  let excelOk = false;
  try {
    await STORE.readWorkbook();
    excelOk = true;
  } catch {}

  const providers = await loadProviders();
  rescoreBasicJobsIfBackendBack().catch((err) => console.error('[Salvo Engine] basic-score check failed:', err.message));

  sendJson(res, 200, {
    status: 'online',
    engine: 'salvo-core',
    version: '0.1.0',
    port: PORT,
    providersCount: providers.size,
    excelStoreConnected: excelOk,
    playwrightAvailable: true,
    activeScanId,
    timestamp: new Date().toISOString(),
  });
}

async function handleScan(req, res) {
  // Scan deduplication: reject if a scan is already running
  if (activeScanId) {
    const existing = activeScans.get(activeScanId);
    if (existing && existing.status === 'running') {
      return sendJson(res, 409, {
        error: 'A scan is already in progress.',
        activeScanId,
        status: existing.status,
        currentSource: existing.currentSource,
      });
    }
  }

  const body = await readJsonBody(req);
  const mode = body.mode === 'india' ? 'india' : 'global';
  const scanId = `scan_${Date.now()}_${++scanCounter}`;
  activeScanId = scanId;

  const scanState = {
    id: scanId,
    mode,
    status: 'running',
    progress: 0,
    currentSource: '',
    jobsFound: 0,
    clients: new Set(),
    logs: [],
  };
  activeScans.set(scanId, scanState);

  // Run scan in background
  (async () => {
    try {
      // Preferences are optional: without config/profile.yaml every job is kept and the user filters afterwards.
      const hasProfile = existsSync(join(ROOT, 'config/profile.yaml'));
      const [profile, boards] = await Promise.all([hasProfile ? loadProfile() : null, loadBoards()]);
      const entries = [...(boards.job_boards || []), ...(boards.tracked_companies || [])];

      const broadcast = (data) => {
        const payload = `data: ${JSON.stringify(data)}\n\n`;
        for (const client of scanState.clients) {
          try { client.write(payload); } catch {}
        }
      };

      broadcast({ type: 'start', mode, totalSources: entries.length });

      const allJobs = [];
      let completedSources = 0;

      for (const entry of entries) {
        scanState.currentSource = entry.name;
        broadcast({
          type: 'source',
          source: entry.name,
          completed: completedSources,
          total: entries.length,
          jobsCount: allJobs.length,
        });

        try {
          const resolved = await resolveProvider(entry);
          if (resolved?.provider) {
            const jobs = await resolved.provider.fetch(entry, {});
            if (Array.isArray(jobs)) allJobs.push(...jobs);
          }
        } catch (err) {
          scanState.logs.push(`Failed ${entry.name}: ${err.message}`);
        }
        completedSources++;
      }

      broadcast({ type: 'filtering', rawCount: allJobs.length });
      const { jobs: deduped } = await fetchAllJobs(boards, { log: false });
      const { jobs: filtered, stats } = profile
        ? applyFilters(deduped, profile)
        : { jobs: deduped, stats: { total: deduped.length, kept: deduped.length } };

      // Fit score from the backend (basic rule score if it is offline or has no resume)
      const { jobs: scoredJobs } = await scoreJobs(filtered, profile);
      scoredJobs.sort((a, b) => b.combinedScore - a.combinedScore);

      // Save pipeline file
      const outPath = join(ROOT, mode === 'india' ? 'data/pipeline-india.json' : 'data/pipeline.json');
      await writeJsonAtomic(outPath, { scannedAt: new Date().toISOString(), stats, jobs: scoredJobs });

      // Merge into applications.xlsx tracker
      const sheetName = mode === 'india' ? 'India Market' : 'Applications';
      await STORE.mergeScannedJobs(scoredJobs, sheetName);

      scanState.status = 'completed';
      scanState.jobsFound = scoredJobs.length;
      activeScanId = null;
      broadcast({ type: 'done', scanId, stats, totalJobs: scoredJobs.length });

      for (const client of scanState.clients) {
        try { client.end(); } catch {}
      }
    } catch (err) {
      scanState.status = 'failed';
      scanState.error = err.message;
      activeScanId = null;
      for (const client of scanState.clients) {
        try {
          client.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
          client.end();
        } catch {}
      }
    }
  })();

  sendJson(res, 202, { scanId, mode, status: 'started' });
}

function handleScanStream(req, res, scanId) {
  const scan = activeScans.get(scanId);
  if (!scan) return sendJson(res, 404, { error: 'Scan ID not found' });

  sendCors(res);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });
  res.write(`data: ${JSON.stringify({ type: 'connected', scanId, status: scan.status })}\n\n`);
  scan.clients.add(res);

  req.on('close', () => scan.clients.delete(res));
}

async function handleGetJobs(url, res) {
  const queryUrl = url.searchParams.get('url') || url.searchParams.get('id');
  if (queryUrl) {
    return await handleGetJobById(queryUrl, res);
  }

  const mode = url.searchParams.get('mode') === 'india' ? 'india' : 'global';
  const query = (url.searchParams.get('query') || '').toLowerCase();
  const source = url.searchParams.get('source') || '';
  const minScore = Number(url.searchParams.get('minScore') || 0);
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 25)));

  const path = join(ROOT, mode === 'india' ? 'data/pipeline-india.json' : 'data/pipeline.json');
  if (!existsSync(path)) {
    return sendJson(res, 200, { jobs: [], total: 0, scannedAt: null, message: 'No scan has been run yet' });
  }

  const pipeline = JSON.parse(await readFile(path, 'utf8'));
  let jobs = pipeline.jobs || [];

  if (query) {
    jobs = jobs.filter((j) =>
      String(j.title).toLowerCase().includes(query) ||
      String(j.company).toLowerCase().includes(query) ||
      String(j.location).toLowerCase().includes(query) ||
      String(j.description).toLowerCase().includes(query)
    );
  }

  if (source) {
    jobs = jobs.filter((j) => String(j.source || j.ats).toLowerCase() === source.toLowerCase());
  }

  if (minScore > 0) {
    jobs = jobs.filter((j) => (j.combinedScore ?? j.score ?? 0) >= minScore);
  }

  const total = jobs.length;
  const start = (page - 1) * limit;
  const paginated = jobs.slice(start, start + limit);

  sendJson(res, 200, {
    jobs: paginated,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    scannedAt: pipeline.scannedAt,
    stats: pipeline.stats,
  });
}

async function handleGetJobById(jobIdOrUrl, res) {
  const decoded = decodeURIComponent(jobIdOrUrl).trim();
  const normalizedTarget = decoded.replace(/\/$/, '').toLowerCase();
  const paths = [join(ROOT, 'data/pipeline.json'), join(ROOT, 'data/pipeline-india.json')];

  for (const path of paths) {
    if (!existsSync(path)) continue;
    const pipeline = JSON.parse(await readFile(path, 'utf8'));
    const job = (pipeline.jobs || []).find((j) => {
      if (!j) return false;
      if (j.url === decoded || String(j.id) === decoded) return true;
      if (decodeURIComponent(j.url || '') === decoded) return true;
      const jNorm = String(j.url || '').trim().replace(/\/$/, '').toLowerCase();
      if (jNorm === normalizedTarget) return true;
      if (decoded.length > 15 && jNorm.length > 15 && (jNorm.includes(normalizedTarget) || normalizedTarget.includes(jNorm))) {
        return true;
      }
      return false;
    });
    if (job) return sendJson(res, 200, { job });
  }

  sendJson(res, 404, { error: 'Job not found' });
}

/** A saved job by exact URL from the pipeline files, or null. */
async function findSavedJob(decodedUrl) {
  for (const p of [join(ROOT, 'data/pipeline.json'), join(ROOT, 'data/pipeline-india.json')]) {
    if (!existsSync(p)) continue;
    const pipeline = JSON.parse(await readFile(p, 'utf8'));
    const job = (pipeline.jobs || []).find((j) => j.url === decodedUrl);
    if (job) return job;
  }
  return null;
}

async function handleGetReview(res, jobUrl) {
  const resume = readMasterResume();
  const review = resume === null ? null : getCachedReview(decodeURIComponent(jobUrl), resumeHash(resume));
  if (!review) return sendJson(res, 404, { code: 'NO_REVIEW', error: 'No AI review for this job yet' });
  sendJson(res, 200, review);
}

async function handlePostReview(req, res, jobUrl) {
  const body = await readJsonBody(req);
  const decoded = decodeURIComponent(jobUrl);
  const job = (await findSavedJob(decoded)) || {
    url: decoded,
    company: body.company || '',
    title: body.title || '',
    description: body.description || '',
  };
  try {
    sendJson(res, 200, await reviewJob(job));
  } catch (err) {
    if (err.code && err.status) return sendJson(res, err.status, { code: err.code, error: err.message });
    throw err;
  }
}

async function handleTailor(req, res, jobUrl) {
  const body = await readJsonBody(req);
  const mode = body.mode || 'api'; // 'api' | 'manual'
  const decoded = decodeURIComponent(jobUrl);

  let job = await findSavedJob(decoded);
  if (!job) {
    job = {
      url: decoded,
      company: body.company || 'Unknown',
      title: body.title || 'Software Engineer',
      description: body.description || '',
    };
  }

  try {
    if (mode === 'manual' && !body.manualJson) {
      const { systemPrompt, jdText } = await buildSystemPrompt(job);
      return sendJson(res, 200, {
        mode: 'manual',
        status: 'prompt_ready',
        systemPrompt,
        jdText,
        instructions: 'Copy this prompt into any AI chat session, then paste back the structured JSON response.',
      });
    }
    let meta;
    if (mode === 'manual' && body.manualJson) {
      meta = await finalizeTailoredJob(job, body.manualJson);
    } else {
      meta = await tailorForJob(job);
    }
    sendJson(res, 200, { ok: true, meta });
  } catch (err) {
    if (err.code && err.status) return sendJson(res, err.status, { code: err.code, error: err.message });
    sendJson(res, 500, { error: err.message });
  }
}

async function handlePrep(req, res, jobUrl) {
  const body = await readJsonBody(req);
  if (!body.confirm) {
    return sendJson(res, 400, { error: 'Confirmation required. Assisted prep launches a local browser window and never submits automatically.' });
  }

  const decoded = decodeURIComponent(jobUrl);
  const job = (await findSavedJob(decoded)) || { url: decoded, company: 'Company', title: 'Role' };

  // Find tailored resume
  let meta = null;
  if (existsSync(GENERATED_DIR)) {
    const dirs = await readdir(GENERATED_DIR);
    for (const d of dirs) {
      const metaPath = join(GENERATED_DIR, d, 'meta.json');
      if (!existsSync(metaPath)) continue;
      try {
        const m = JSON.parse(await readFile(metaPath, 'utf8'));
        if (m.url === decoded) { meta = m; break; }
      } catch {}
    }
  }

  const { name: atsName, handler } = detectAtsHandler(job.url);
  const applyUrl = atsName === 'ashby' && handler.applicationUrl ? handler.applicationUrl(job.url) : job.url;

  try {
    const browser = await chromium.launch({ headless: false });
    const page = await browser.newPage();
    await page.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1500);

    const profile = await loadProfile();
    const resumePath = meta?.resumePdfPath;
    const coverPath = meta?.coverPdfPath;

    const { filled, needsReview } = await handler.fill(page, {
      profile,
      resumePath,
      coverLetterPath: coverPath,
    });

    // Mark as prepared in spreadsheet
    try {
      await STORE.patchRow(job.url, 'status', 'prepared');
    } catch {}

    sendJson(res, 200, {
      ok: true,
      ats: atsName,
      applyUrl,
      filled,
      needsReview,
      notice: 'The browser is open for your review. Complete custom questions and click Submit yourself!',
    });
  } catch (err) {
    sendJson(res, 500, { error: `Playwright prep failed: ${err.message}` });
  }
}

async function handleProfile(req, res) {
  const profilePath = join(ROOT, 'config/profile.yaml');
  if (req.method === 'GET') {
    const profile = await loadProfile();
    return sendJson(res, 200, { profile });
  }
  if (req.method === 'PUT') {
    const body = await readJsonBody(req);
    await writeFile(profilePath, yaml.dump(body.profile || body), 'utf8');
    return sendJson(res, 200, { ok: true, message: 'Profile updated' });
  }
}

async function handlePortfolio(req, res) {
  const portfolioPath = join(ROOT, 'config/portfolio.yaml');
  if (req.method === 'GET') {
    const portfolio = await loadYaml('config/portfolio.yaml');
    return sendJson(res, 200, { portfolio });
  }
  if (req.method === 'PUT') {
    const body = await readJsonBody(req);
    await writeFile(portfolioPath, yaml.dump(body.portfolio || body), 'utf8');
    return sendJson(res, 200, { ok: true, message: 'Portfolio facts updated' });
  }
}

async function handleResume(req, res) {
  const resumePath = join(ROOT, 'data/resume/resume.md');
  if (req.method === 'GET') {
    const content = existsSync(resumePath) ? await readFile(resumePath, 'utf8') : '';
    return sendJson(res, 200, { content });
  }
  if (req.method === 'PUT') {
    const body = await readJsonBody(req);
    await mkdir(dirname(resumePath), { recursive: true });
    await writeFile(resumePath, body.content || '', 'utf8');
    rescoreSavedJobs({ reason: 'resume' });
    return sendJson(res, 200, { ok: true, rescoring: true });
  }
}

async function handleScoring(req, res) {
  const scoringPath = join(ROOT, 'config/scoring.yaml');
  if (req.method === 'GET') {
    const scoring = await loadYaml('config/scoring.yaml').catch(() => ({
      thresholds: { apply_min: 65, high_confidence: 80, max_per_company: 3 },
    }));
    return sendJson(res, 200, { scoring });
  }
  if (req.method === 'PUT' || req.method === 'POST') {
    const body = await readJsonBody(req);
    const toSave = body.scoring || body;
    await writeFile(scoringPath, yaml.dump(toSave), 'utf8');
    return sendJson(res, 200, { ok: true, message: 'Scoring configuration updated' });
  }
}

async function handleApplications(req, res, url) {
  if (req.method === 'GET') {
    const exportFmt = url.searchParams.get('format');
    if (exportFmt) {
      const buffer = await STORE.export(exportFmt);
      sendCors(res);
      res.writeHead(200, {
        'Content-Type': exportFmt === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
        'Content-Disposition': `attachment; filename="applications.${exportFmt}"`,
      });
      return res.end(buffer);
    }

    const sheets = await STORE.loadApplications();
    const dailyLog = await STORE.getDailyLog();
    return sendJson(res, 200, { sheets, dailyLog });
  }

  if (req.method === 'PATCH') {
    const body = await readJsonBody(req);
    const { url: jobUrl, field, value, sheet } = body;
    try {
      const result = await STORE.patchRow(jobUrl, field, value, sheet || 'Applications');
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message });
    }
  }
}

async function handleDownload(url, res) {
  const filePath = url.searchParams.get('path');
  if (!filePath) return sendJson(res, 400, { error: 'Path parameter required' });

  const resolved = resolve(filePath);
  if (!isInside(GENERATED_DIR, resolved)) {
    return sendJson(res, 403, { error: 'Refusing to access files outside data/generated' });
  }
  if (!existsSync(resolved)) {
    return sendJson(res, 404, { error: 'File not found' });
  }

  const data = await readFile(resolved);
  sendCors(res);
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${basename(resolved)}"`,
    'Content-Length': data.length,
  });
  res.end(data);
}

// Job Hunt section: read-only. The /job-hunt skill (a Claude session) does all the writing.
async function handleJobHuntFile(res, kind, url) {
  const s = await jobHunt.status();
  // A CV is served only if it is one of the listed role CVs, so ?name= can't reach other files.
  const name = kind === 'cv' ? s.cv?.pdfs.find((f) => f === url.searchParams.get('name')) : s.initialized && jobHunt.TRACKER;
  const filePath = name && join(jobHunt.huntDir(), kind === 'cv' ? 'CV' : '', name);
  if (!filePath || !existsSync(filePath)) return sendJson(res, 404, { error: kind === 'cv' ? 'No CV built yet' : 'No tracker yet' });
  const data = await readFile(filePath);
  sendCors(res);
  res.writeHead(200, {
    'Content-Type': kind === 'cv' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `${kind === 'cv' ? 'inline' : 'attachment'}; filename="${name}"`,
    'Content-Length': data.length,
  });
  res.end(data);
}

async function handleProviderHealth(res) {
  const providers = await loadProviders();
  const results = [];

  for (const [name, provider] of providers) {
    const start = Date.now();
    let status = 'unknown';
    let latency = null;
    let error = null;

    try {
      // Simple check: providers with detect() or fetch() capability
      if (typeof provider.detect === 'function') {
        status = 'available';
      }
      latency = Date.now() - start;
    } catch (err) {
      status = 'error';
      error = err.message;
      latency = Date.now() - start;
    }

    results.push({ name, status, latency, error });
  }

  sendJson(res, 200, {
    providers: results,
    total: results.length,
    healthy: results.filter((p) => p.status === 'available').length,
    timestamp: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Server Entry
// ---------------------------------------------------------------------------

const server = createServer(async (req, res) => {
  const verdict = checkRequest(req.headers, ALLOWED_ORIGINS);
  if (!verdict.ok) {
    res.writeHead(verdict.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: verdict.reason }));
  }
  res.salvoOrigin = verdict.origin;
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') {
    sendCors(res);
    res.writeHead(204);
    return res.end();
  }

  try {
    if (url.pathname === '/api/health') return await handleHealth(res);
    if (url.pathname === '/api/scan' && req.method === 'POST') return await handleScan(req, res);
    if (url.pathname.startsWith('/api/scan/') && url.pathname.endsWith('/stream')) {
      const scanId = url.pathname.split('/')[3];
      return handleScanStream(req, res, scanId);
    }
    if (url.pathname === '/api/providers/health' && req.method === 'GET') return await handleProviderHealth(res);
    if (url.pathname === '/api/jobs' && req.method === 'GET') return await handleGetJobs(url, res);
    // Job actions are matched before the generic job route, which would swallow them.
    const action = url.pathname.match(/^\/api\/jobs\/(.+)\/(tailor|prep|review)$/);
    if (action) {
      const [, jobUrl, name] = action;
      if (name === 'review' && req.method === 'GET') return await handleGetReview(res, jobUrl);
      if (name === 'review' && req.method === 'POST') return await handlePostReview(req, res, jobUrl);
      if (name === 'tailor' && req.method === 'POST') return await handleTailor(req, res, jobUrl);
      if (name === 'prep' && req.method === 'POST') return await handlePrep(req, res, jobUrl);
      return sendJson(res, 405, { error: 'Method not allowed' });
    }
    if (url.pathname.startsWith('/api/jobs/')) {
      const id = url.pathname.replace('/api/jobs/', '');
      return await handleGetJobById(id, res);
    }
    if (url.pathname === '/api/profile') return await handleProfile(req, res);
    if (url.pathname === '/api/portfolio') return await handlePortfolio(req, res);
    if (url.pathname === '/api/resume') return await handleResume(req, res);
    if (url.pathname === '/api/scoring') return await handleScoring(req, res);
    if (url.pathname === '/api/rescore/status' && req.method === 'GET') return sendJson(res, 200, getRescoreStatus());
    if (url.pathname === '/api/applications') return await handleApplications(req, res, url);
    if (url.pathname === '/api/files/download') return await handleDownload(url, res);
    if (url.pathname === '/api/job-hunt' && req.method === 'GET') return sendJson(res, 200, await jobHunt.status());
    const huntFile = url.pathname.match(/^\/api\/job-hunt\/(cv|tracker)$/);
    if (huntFile && req.method === 'GET') return await handleJobHuntFile(res, huntFile[1], url);

    sendJson(res, 404, { error: 'Route not found' });
  } catch (err) {
    // Log the stack locally; never send it to the caller.
    console.error('[Salvo Engine]', err);
    sendJson(res, err.status || 500, { error: err.status ? err.message : 'Internal error' });
  }
});

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Salvo Engine] Server listening on http://127.0.0.1:${PORT}`);
  });
}

export { server };
