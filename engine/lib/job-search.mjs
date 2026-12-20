// Filters, sorts and pages the scanned jobs for the job feed. The scan keeps every
// fresh posting (no preferences asked up front), so a full scan holds 10k+ jobs:
// too many to send to the browser, so the feed's filters run here instead.

export const TOPICS = {
  ai: /python|pytorch|tensorflow|machine learning|\bml\b|\bai\b|llm|data scien/i,
  frontend: /react|frontend|front-end|next\.?js|typescript|vue|angular/i,
  backend: /backend|back-end|node|django|flask|fastapi|golang|\bjava\b|\bapi\b|postgres/i,
  data: /data engineer|analytics|\bsql\b|spark|airflow|dbt|warehouse/i,
  devops: /devops|kubernetes|\bk8s\b|aws|gcp|azure|terraform|\bsre\b/i,
};

const BUCKETS = 20;

// Boards write the same country many ways ("US Only", "US-CA-Santa-Clara", "London, UK").
const PLACE_ALIASES = {
  'united states': ['united states', 'usa', 'us'],
  'united kingdom': ['united kingdom', 'uk', 'england'],
};

/** Whole-word, case-blind match on the location field, so "India" never matches "Indianapolis". */
export function locationPattern(text) {
  const place = String(text || '').trim().toLowerCase();
  if (!place) return null;
  const words = (PLACE_ALIASES[place] || [place]).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(^|[^\\p{L}])(${words.join('|')})($|[^\\p{L}])`, 'iu');
}

export const jobScore = (j) =>
  typeof j.combinedScore === 'number' ? j.combinedScore : typeof j.score === 'number' ? Math.round((j.score / 5) * 100) : 0;
export const jobSource = (j) => String(j.source || j.ats || 'web').toLowerCase();
export const isRemote = (j) => /remote|anywhere|worldwide|wfh/i.test(j.location || '');
export const isEarlyCareer = (j) => !!j.isInternship || /\b(interns?(hip)?|junior|entry|graduate|trainee|apprentice)\b/i.test(j.title || '');
// Work mode and job type come from the title and location: few boards send them as fields.
export const isHybrid = (j) => /\bhybrid\b/i.test(`${j.location || ''} ${j.title || ''}`);
export function jobType(j) {
  const title = j.title || '';
  if (j.isInternship || /\binterns?(hip)?\b/i.test(title)) return 'internship';
  if (/\bpart[- ]?time\b/i.test(title)) return 'parttime';
  if (/\b(contract|contractor|freelance|fixed[- ]term|temporary|temp)\b/i.test(title)) return 'contract';
  return 'fulltime';
}
const DAY_MS = 86_400_000;
const words = (text) => String(text || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);

export const isSenior = (j) => /\b(senior|sr\.?|lead|principal|staff|architect|head of)\b/i.test(j.title || '');

/**
 * @param {object[]} all every scanned job
 * @param {object} o filters: query, location, workMode ('any'|'remote'|'hybrid'|'onsite'),
 *   level ('any'|'early'|'senior'), jobType ('any'|'fulltime'|'internship'|'contract'|'parttime'),
 *   postedWithin (days, 0 = any), company, exclude (comma-separated title words), topic, sources[], minFit, sort ('fit'|'newest'|'company'), page, limit,
 *   only[] (restrict to these urls: the saved list), hidden[] (dismissed urls), showHidden
 * @returns {{ jobs: object[], total: number, facets: { sources: [string, number][], histogram: number[], hiddenCount: number } }}
 */
export function searchJobs(all, o = {}) {
  const only = Array.isArray(o.only) ? new Set(o.only) : null;
  const hidden = new Set(Array.isArray(o.hidden) ? o.hidden : []);

  // The "market": all jobs (or the saved ones), before the rail's filters. Facets describe it.
  const base = all.filter((j) => !j.blocked && (!only || only.has(j.url)));
  const hiddenCount = base.filter((j) => hidden.has(j.url)).length;
  const market = o.showHidden ? base : base.filter((j) => !hidden.has(j.url));

  const histogram = new Array(BUCKETS).fill(0);
  const sourceCounts = new Map();
  for (const j of market) {
    histogram[Math.min(BUCKETS - 1, Math.floor(jobScore(j) / (100 / BUCKETS)))]++;
    sourceCounts.set(jobSource(j), (sourceCounts.get(jobSource(j)) || 0) + 1);
  }

  const query = String(o.query || '').trim().toLowerCase();
  const location = locationPattern(o.location);
  const sources = Array.isArray(o.sources) ? o.sources : [];
  const topic = TOPICS[o.topic];
  const minFit = Number(o.minFit) || 0;
  const company = String(o.company || '').trim().toLowerCase();
  const exclude = words(o.exclude);
  const since = Number(o.postedWithin) > 0 ? Date.now() - Number(o.postedWithin) * DAY_MS : 0;

  const matched = market.filter((j) => {
    if (jobScore(j) < minFit) return false;
    if (sources.length && !sources.includes(jobSource(j))) return false;
    if (o.level === 'early' && !isEarlyCareer(j)) return false;
    if (o.level === 'senior' && !isSenior(j)) return false;
    if (o.workMode === 'remote' && !isRemote(j)) return false;
    if (o.workMode === 'hybrid' && !isHybrid(j)) return false;
    if (o.workMode === 'onsite' && (isRemote(j) || isHybrid(j))) return false;
    if (o.jobType && o.jobType !== 'any' && jobType(j) !== o.jobType) return false;
    // A job with no posting date can't be shown as recent.
    if (since && !(j.postedAt >= since)) return false;
    if (company && !String(j.company || '').toLowerCase().includes(company)) return false;
    if (exclude.length && exclude.some((w) => String(j.title || '').toLowerCase().includes(w))) return false;
    if (location && !location.test(j.location || '')) return false;
    if (topic || query) {
      const text = `${j.title} ${j.company} ${j.location} ${j.description || ''} ${(j.reasons || []).join(' ')}`;
      if (topic && !topic.test(text)) return false;
      if (query && !text.toLowerCase().includes(query)) return false;
    }
    return true;
  });

  matched.sort((a, b) => {
    if (o.sort === 'newest') return (b.postedAt || 0) - (a.postedAt || 0);
    if (o.sort === 'company') return String(a.company || '').localeCompare(String(b.company || ''));
    return jobScore(b) - jobScore(a);
  });

  const limit = Math.max(1, Math.min(100, Number(o.limit) || 18));
  const page = Math.max(1, Number(o.page) || 1);
  return {
    jobs: matched.slice((page - 1) * limit, page * limit),
    total: matched.length,
    facets: {
      sources: [...sourceCounts.entries()].sort((a, b) => b[1] - a[1]),
      histogram,
      hiddenCount,
    },
  };
}
