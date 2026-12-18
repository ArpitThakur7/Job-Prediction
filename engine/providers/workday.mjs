// Workday — the job list behind every *.myworkdayjobs.com career site.
// careers_url: https://{tenant}.wd{N}.myworkdayjobs.com/[en-US/]{site}
// -> POST https://{tenant}.wd{N}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs
// Optional `query` narrows the search (big employers list thousands of roles).
import { fetchJsonWithRetry } from './_http.mjs';

const PAGE_SIZE = 20; // Workday rejects larger pages
const MAX_PAGES = 10;
const DAY_MS = 86_400_000;

export function parseSite(careersUrl) {
  let u;
  try {
    u = new URL(careersUrl);
  } catch {
    return null;
  }
  const host = u.hostname.match(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/i);
  if (u.protocol !== 'https:' || !host) return null;
  // Drop a leading locale segment such as en-US.
  const parts = u.pathname.split('/').filter(Boolean).filter((p, i) => !(i === 0 && /^[a-z]{2}-[A-Z]{2}$/.test(p)));
  const site = parts[0];
  if (!site || !/^[A-Za-z0-9_-]+$/.test(site)) return null;
  return { origin: u.origin, tenant: host[1], site };
}

// "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" / "Posted 30+ Days Ago"
export function postedOnToMs(text, now = Date.now()) {
  if (typeof text !== 'string') return undefined;
  if (/today/i.test(text)) return now;
  if (/yesterday/i.test(text)) return now - DAY_MS;
  const days = text.match(/(\d+)\+?\s+days?/i);
  return days ? now - Number(days[1]) * DAY_MS : undefined;
}

// A multi-site role says only "2 Locations"; its path (/job/US-CA-Santa-Clara/...)
// still names the first site, which the location filter needs.
export function workdayLocation(p) {
  const text = p.locationsText || '';
  if (!/^\d+\s+Locations?$/i.test(text)) return text;
  const first = (p.externalPath || '').match(/^\/job\/([^/]+)\//)?.[1];
  return first ? `${first.replace(/-/g, ' ')} (+ more, ${text})` : text;
}

export default {
  id: 'workday',

  detect(entry) {
    if (entry?.provider && entry.provider !== 'workday') return null;
    const s = parseSite(entry?.careers_url || '');
    return s ? { url: `${s.origin}/wday/cxs/${s.tenant}/${s.site}/jobs` } : null;
  },

  async fetch(entry, ctx = {}) {
    const s = parseSite(entry.careers_url || '');
    if (!s) throw new Error(`workday: cannot parse careers_url for ${entry.name}`);
    const api = `${s.origin}/wday/cxs/${s.tenant}/${s.site}/jobs`;
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];
    let total = 0;

    for (let page = 0; page < pages; page++) {
      const json = await fetchJsonWithRetry(api, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, searchText: entry.query || '', appliedFacets: {} }),
      });
      const postings = Array.isArray(json?.jobPostings) ? json.jobPostings : [];
      // Workday sends the real total only on the first page; later pages say 0.
      if (page === 0) total = json?.total ?? 0;

      for (const p of postings) {
        if (!p?.title || !p?.externalPath) continue;
        out.push({
          title: String(p.title),
          url: `${s.origin}/${s.site}${p.externalPath}`,
          company: entry.name,
          location: workdayLocation(p),
          // shortcut: the list has no job text; fetch {api minus /jobs}{externalPath} per job if scoring needs the JD.
          description: '',
          postedAt: postedOnToMs(p.postedOn),
          source: 'workday',
          ats: 'workday',
        });
      }
      if (postings.length < PAGE_SIZE || (page + 1) * PAGE_SIZE >= total) break;
    }
    return out;
  },
};
