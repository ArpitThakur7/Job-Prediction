// Jooble — job search API across 60+ countries. Needs a free key
// (https://jooble.org/api/about): JOOBLE_API_KEY in engine/.env.
// Board-wide feed: explicit `provider: jooble`, with optional `query` and
// `location` (a city or country name). Apply links route through Jooble.
import 'dotenv/config';
import { fetchJsonWithRetry, toEpochMs, stripHtml, redact } from './_http.mjs';

const MAX_PAGES = 2;

export default {
  id: 'jooble',

  detect(entry) {
    return entry?.provider === 'jooble' ? { url: 'https://jooble.org/api' } : null;
  },

  async fetch(entry, ctx = {}) {
    const key = process.env.JOOBLE_API_KEY;
    if (!key) throw new Error('jooble: set JOOBLE_API_KEY in engine/.env');
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];

    for (let page = 1; page <= pages; page++) {
      let json;
      try {
        json = await fetchJsonWithRetry(`https://jooble.org/api/${encodeURIComponent(key)}`, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keywords: entry.query || '', location: entry.location || '', page: String(page) }),
        });
      } catch (err) {
        throw redact(err, key, encodeURIComponent(key));
      }
      const jobs = Array.isArray(json?.jobs) ? json.jobs : [];
      if (!jobs.length) break;
      for (const j of jobs) {
        if (!j?.title || !j?.link) continue;
        out.push({
          title: stripHtml(j.title),
          url: String(j.link),
          company: j.company || 'Unknown',
          location: j.location || '',
          description: stripHtml(j.snippet).slice(0, 4000),
          postedAt: toEpochMs(j.updated),
          source: 'jooble',
          ats: 'jooble',
        });
      }
    }
    return out;
  },
};
