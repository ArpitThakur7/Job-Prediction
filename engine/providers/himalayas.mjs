// Himalayas — free public remote-jobs API, no key needed.
// Board-wide feed: explicit `provider: himalayas`. Optional `query` (keywords)
// and `country` (ISO code or name; includes worldwide roles open to it).
// Terms: link back to Himalayas and keep the original apply links, which we do.
import { fetchJsonWithRetry, stripHtml } from './_http.mjs';

const SEARCH_URL = 'https://himalayas.app/jobs/api/search';
const MAX_PAGES = 5; // 20 jobs a page

export default {
  id: 'himalayas',

  detect(entry) {
    return entry?.provider === 'himalayas' ? { url: SEARCH_URL } : null;
  },

  async fetch(entry, ctx = {}) {
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const seen = new Set();
    const out = [];

    for (let page = 1; page <= pages; page++) {
      const params = new URLSearchParams({ sort: 'recent', page: String(page) });
      if (entry.query) params.set('q', entry.query);
      if (entry.country) params.set('country', entry.country);
      const json = await fetchJsonWithRetry(`${SEARCH_URL}?${params}`, { redirect: 'error' });
      const jobs = Array.isArray(json?.jobs) ? json.jobs : [];
      // Docs: pages can be short before the end, so only an empty page stops the walk.
      if (!jobs.length) break;

      for (const j of jobs) {
        const url = j?.applicationLink || j?.guid;
        const key = j?.guid || url;
        if (!j?.title || !url || seen.has(key)) continue;
        seen.add(key);
        const where = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
          ? j.locationRestrictions.join(', ')
          : 'Worldwide';
        out.push({
          title: String(j.title),
          url: String(url),
          company: j.companyName || 'Unknown',
          location: `Remote (${where})`,
          description: stripHtml(j.description || j.excerpt).slice(0, 4000),
          postedAt: j.pubDate ? j.pubDate * 1000 : undefined,
          source: 'himalayas',
          ats: 'himalayas',
        });
      }
    }
    return out;
  },
};
