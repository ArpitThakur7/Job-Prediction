// Jobicy — free public remote-jobs API, no key needed.
// Board-wide feed: explicit `provider: jobicy`. Optional `query` (a tag such as
// "developer") and `geo` (e.g. "europe", "india").
// Terms: credit Jobicy and send applicants to the original job URL, which we do.
import { fetchJsonWithRetry, toEpochMs, stripHtml } from './_http.mjs';

const FEED_URL = 'https://jobicy.com/api/jobs';
const MAX_PAGES = 2; // 100 jobs a page

export default {
  id: 'jobicy',

  detect(entry) {
    return entry?.provider === 'jobicy' ? { url: FEED_URL } : null;
  },

  async fetch(entry, ctx = {}) {
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];
    let cursor = null;

    for (let page = 0; page < pages; page++) {
      const params = new URLSearchParams({ count: '100' });
      if (entry.query) params.set('tag', entry.query);
      if (entry.geo) params.set('geo', entry.geo);
      if (cursor) params.set('cursor', cursor);
      const json = await fetchJsonWithRetry(`${FEED_URL}?${params}`, { redirect: 'error' });
      const jobs = Array.isArray(json?.jobs) ? json.jobs : [];

      for (const j of jobs) {
        if (!j?.jobTitle || !j?.url) continue;
        out.push({
          title: stripHtml(j.jobTitle),
          url: String(j.url),
          company: j.companyName || 'Unknown',
          location: `Remote (${j.jobGeo || 'Anywhere'})`,
          description: stripHtml(j.jobDescription || j.jobExcerpt).slice(0, 4000),
          postedAt: toEpochMs(j.pubDate),
          source: 'jobicy',
          ats: 'jobicy',
        });
      }
      if (!json?.hasMore || !json?.nextCursor) break;
      cursor = json.nextCursor;
    }
    return out;
  },
};
