// Arbeitnow — free public job API (Europe-heavy, plus remote), no key needed.
// Board-wide feed: explicit `provider: arbeitnow`. Set `remote_only: true` to
// keep only remote roles. Terms ask for a link back, which the job URL is.
import { fetchJsonWithRetry, stripHtml } from './_http.mjs';

const FEED_URL = 'https://www.arbeitnow.com/api/job-board-api';
const MAX_PAGES = 1; // 300 jobs a page; the feed refreshes hourly

export default {
  id: 'arbeitnow',

  detect(entry) {
    return entry?.provider === 'arbeitnow' ? { url: FEED_URL } : null;
  },

  async fetch(entry, ctx = {}) {
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];

    for (let page = 1; page <= pages; page++) {
      const json = await fetchJsonWithRetry(`${FEED_URL}?page=${page}`, { redirect: 'error' });
      const jobs = Array.isArray(json?.data) ? json.data : [];
      for (const j of jobs) {
        if (!j?.title || !j?.url) continue;
        if (entry.remote_only && !j.remote) continue;
        const location = [j.location, j.remote ? 'Remote' : ''].filter(Boolean).join(' · ');
        out.push({
          title: String(j.title),
          url: String(j.url),
          company: j.company_name || 'Unknown',
          location,
          description: stripHtml(j.description).slice(0, 4000),
          postedAt: j.created_at ? j.created_at * 1000 : undefined,
          source: 'arbeitnow',
          ats: 'arbeitnow',
        });
      }
      if (!json?.links?.next) break;
    }
    return out;
  },
};
