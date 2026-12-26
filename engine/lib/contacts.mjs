// Finds who hires at a company, from public pages only: emails in the job post,
// the company site's about, team and contact pages, and LinkedIn people-search
// links the user opens in their own session. Names come only from what a page
// states. Nothing is guessed: no made-up email patterns.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './config.mjs';
import { fetchText, BROWSER_LIKE_USER_AGENT } from '../providers/_http.mjs';
import { writeJsonAtomic } from './scoring.mjs';
import { extractJson } from './extract-json.mjs';

const cachePath = () => join(ROOT, 'data/contacts.json');
const PAGES = ['', '/about', '/about-us', '/team', '/our-team', '/company', '/leadership', '/people', '/contact', '/contact-us', '/careers'];
// Job boards, social sites and link shorteners: a link to one of these is not the company's own site.
const NOT_COMPANY = /(greenhouse|lever|ashbyhq|workday|myworkdayjobs|smartrecruiters|workable|recruitee|linkedin|indeed|glassdoor|google|facebook|twitter|youtube|instagram|github|wellfound|angel|simplify|unstop|jooble|adzuna|remoteok|remotive|himalayas|jobicy|weworkremotely|arbeitnow|ycombinator|bit\.ly|notion|medium)\.|(^|\.)x\.com$/i;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const HIRING_ROLE = /founder|\bceo\b|\bcto\b|\bcoo\b|chief|president|\bhr\b|human resources|people|talent|recruit|hiring|engineering manager|head of|director|\bvp\b/i;

export function extractEmails(text) {
  return [...new Set((String(text).match(EMAIL) || []).map((e) => e.toLowerCase().replace(/\.$/, '')))].filter(
    (e) => !/\.(png|jpe?g|gif|svg|webp|css|js)$/.test(e) && !/^(no-?reply|donotreply|privacy|abuse)@/.test(e) && !/sentry|wixpress|example\.|@\dx\./.test(e),
  );
}

export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** People a page declares in schema.org JSON-LD (Person, or an Organization's founder). */
export function jsonLdPeople(html) {
  const people = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const type = [].concat(node['@type'] || []);
    if (type.includes('Person') && typeof node.name === 'string') people.push({ name: node.name, role: node.jobTitle || '' });
    for (const f of [].concat(node.founder || [])) if (f?.name) people.push({ name: f.name, role: 'Founder' });
    Object.values(node).forEach(walk);
  };
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1]));
    } catch {}
  }
  return people;
}

const NAME = /^[A-Z][a-z'’-]+( [A-Z][a-z'’.-]+){1,2}$/;
const ROLE_START = /^(co-?founder|founder|ceo|cto|coo|cfo|chief|president|head of|vp|vice president|director|(senior |technical )?recruit|talent|hr\b|human resources|people|engineering manager)/i;
const NOT_NAME = /\b(Our|The|Meet|About|Team|Contact|Join|Read|More|Learn|Leadership|Careers?|Company|Board|Advisors?|Investors?|Founders?|Us)\b/;

/** Without AI: a name element right before a role element, the usual team-page layout ("Jane Doe" then "Co-founder & CEO"). */
export function adjacentPeople(html) {
  const parts = String(html)
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .split(/<[^>]+>/)
    .map((t) => htmlToText(t))
    .filter(Boolean);
  const people = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const [name, role] = [parts[i], parts[i + 1]];
    if (NAME.test(name) && !NOT_NAME.test(name) && role.length <= 60 && ROLE_START.test(role)) people.push({ name, role });
  }
  return people;
}

/** Company sites to try: a non-job-board link in the post first, then <name>.com/.io/.ai/.co/.in. */
export function candidateSites(job) {
  const sites = [];
  for (const m of String(job.description || '').matchAll(/https?:\/\/[^\s)"'<>\]]+/gi)) {
    try {
      const u = new URL(m[0]);
      if (!NOT_COMPANY.test(u.hostname)) sites.push(u.origin);
    } catch {}
  }
  const slug = String(job.company || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|corporation|co|gmbh|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (slug.length >= 2) for (const tld of ['com', 'io', 'ai', 'co', 'in']) sites.push(`https://${slug}.${tld}`);
  if (/.ai$/.test(slug)) sites.push(`https://${slug.slice(0, -2)}.ai`); // "Snorkel AI" -> snorkel.ai
  return [...new Set(sites)];
}

const get = (url) => fetchText(url, { timeoutMs: 12000, userAgent: BROWSER_LIKE_USER_AGENT });

async function findSite(job) {
  // The page must name the company, so a parked or unrelated domain isn't taken for it.
  const word = String(job.company || '').toLowerCase().split(/\W+/).find((w) => w.length >= 3) || '';
  for (const origin of candidateSites(job)) {
    const html = await get(origin).catch(() => '');
    if (html && word && html.toLowerCase().includes(word)) return origin;
  }
  return null;
}

// Who to reach first: the people who run hiring, then founders, then engineering leads.
const rolePriority = (role) =>
  [/recruit|talent|\bhr\b|human resources|people/i, /founder|\bceo\b|\bcto\b/i, /engineering|technology|data|product/i].findIndex((re) => re.test(role)) + 1 || 9;

const linkedinSearch = (q) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;

function searchLinks(job) {
  const company = job.company || '';
  const team = String(job.title || '')
    .replace(/\b(senior|sr|junior|jr|lead|staff|principal|intern(ship)?|trainee|graduate|new grad|summer|fall|spring|winter|i{1,3}|20\d\d|\d+)\b/gi, ' ')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [
    { label: 'Recruiters and talent team', url: linkedinSearch(`${company} recruiter OR "talent acquisition"`) },
    { label: 'HR and people team', url: linkedinSearch(`${company} HR OR "human resources" OR "people operations"`) },
    { label: 'Founders and leadership', url: linkedinSearch(`${company} founder OR CEO OR CTO`) },
    { label: team ? `Hiring manager (${team})` : 'Hiring manager', url: linkedinSearch(`${company} ${team} manager OR head OR lead`) },
  ];
}

async function aiPeople(company, pages) {
  let provider;
  try {
    provider = (await import('../tailor.mjs')).selectProvider();
  } catch {
    return null; // no AI key: JSON-LD names only
  }
  const system =
    `List the people these pages from ${company}'s website name with a role there that matters for hiring: ` +
    'founders, CEO, CTO and other executives, HR, people, talent and recruiting staff, and engineering heads or managers. ' +
    'Use only names and roles the text states. Never guess or complete a name. ' +
    'Reply with JSON only: {"people":[{"name":"","role":"","page":""}]}, or {"people":[]} if none.';
  const text = pages.map((p) => `PAGE ${p.url}\n${p.text.slice(0, 5000)}`).join('\n\n');
  const parsed = extractJson(await provider.generateWithRetry(system, text, { retries: 2 }));
  return (parsed.people || []).filter((p) => p?.name && text.includes(p.name)); // drop any name the pages don't contain
}

async function readCache() {
  try {
    return JSON.parse(await readFile(cachePath(), 'utf8'));
  } catch {
    return {};
  }
}

/** Contacts for a job's company: cached per company; `refresh` looks again. */
export async function findContacts(job, { refresh = false } = {}) {
  const key = String(job.company || '').trim().toLowerCase();
  if (!key) throw Object.assign(new Error('This job has no company name'), { status: 400 });
  const cache = await readCache();
  let found = !refresh && cache[key];

  if (!found) {
    const emails = new Map(extractEmails(job.description).map((e) => [e, 'job post']));
    const people = [];
    const website = await findSite(job);
    let aiUsed = false;
    if (website) {
      const pages = (await Promise.all(PAGES.map(async (path) => ({ url: website + path, html: await get(website + path).catch(() => '') })))).filter((p) => p.html);
      // Only the company's own addresses: team pages also quote partners' and people's personal emails.
      const domain = new URL(website).hostname.replace(/^www\./, '');
      const own = (e) => e.endsWith(`@${domain}`) || e.endsWith(`.${domain}`);
      for (const p of pages) {
        for (const m of p.html.matchAll(/mailto:([^"'?>\s]+)/gi)) for (const e of extractEmails(decodeURIComponent(m[1]))) if (own(e) && !emails.has(e)) emails.set(e, p.url);
        for (const e of extractEmails(htmlToText(p.html))) if (own(e) && !emails.has(e)) emails.set(e, p.url);
        for (const person of jsonLdPeople(p.html)) people.push({ ...person, source: p.url });
        for (const person of adjacentPeople(p.html)) people.push({ ...person, source: p.url });
      }
      const withRoles = pages.map((p) => ({ url: p.url, text: htmlToText(p.html) })).filter((p) => HIRING_ROLE.test(p.text));
      const fromAi = withRoles.length ? await aiPeople(job.company, withRoles).catch((err) => (console.warn('[contacts] AI step failed:', err.message), null)) : null;
      if (fromAi) {
        aiUsed = true;
        for (const p of fromAi) people.push({ name: p.name, role: p.role || '', source: p.page || website });
      }
    }
    const seen = new Set();
    found = {
      company: job.company,
      website,
      emails: [...emails].slice(0, 12).map(([email, source]) => ({ email, source })),
      people: people
        .filter((p) => !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase()))
        .sort((a, b) => rolePriority(a.role) - rolePriority(b.role))
        .slice(0, 20),
      aiUsed,
      foundAt: new Date().toISOString(),
    };
    // No site found is often a slow or flaky site: leave it out of the cache so the next look tries again.
    if (website) await writeJsonAtomic(cachePath(), { ...(await readCache()), [key]: found });
  }

  return {
    ...found,
    people: found.people.map((p) => ({ ...p, linkedin: linkedinSearch(`${p.name} ${job.company}`) })),
    searchLinks: searchLinks(job),
  };
}

