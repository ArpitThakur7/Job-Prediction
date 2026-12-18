// Adzuna — job search API across ~20 countries. Needs a free developer key
// (https://developer.adzuna.com): ADZUNA_APP_ID and ADZUNA_APP_KEY in engine/.env.
// Free tier: 250 requests a day. Board-wide feed: explicit `provider: adzuna`,
// with `country` (two-letter code: in, gb, us, de, ...) and optional `query`.
import 'dotenv/config';
import { fetchJsonWithRetry, toEpochMs, stripHtml, redact } from './_http.mjs';

const MAX_PAGES = 2; // 50 jobs a page

export default {
  id: 'adzuna',

  detect(entry) {
    return entry?.provider === 'adzuna' ? { url: 'https://api.adzuna.com/v1/api/jobs' } : null;
  },

  async fetch(entry, ctx = {}) {
    const { ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key } = process.env;
    if (!id || !key) throw new Error('adzuna: set ADZUNA_APP_ID and ADZUNA_APP_KEY in engine/.env');
    const country = String(entry.country || 'in').toLowerCase();
    if (!/^[a-z]{2}$/.test(country)) throw new Error(`adzuna: bad country "${country}"`);
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];

    for (let page = 1; page <= pages; page++) {
      const params = new URLSearchParams({ app_id: id, app_key: key, results_per_page: '50', sort_by: 'date' });
      if (entry.query) params.set('what', entry.query);
      if (entry.where) params.set('where', entry.where);
      let json;
      try {
        json = await fetchJsonWithRetry(
          `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params}`,
          { redirect: 'error' },
        );
      } catch (err) {
        throw redact(err, id, key);
      }
      const results = Array.isArray(json?.results) ? json.results : [];
      for (const j of results) {
        if (!j?.title || !j?.redirect_url) continue;
        out.push({
          title: stripHtml(j.title),
          url: String(j.redirect_url),
          company: j.company?.display_name || 'Unknown',
          location: j.location?.display_name || country.toUpperCase(),
          description: stripHtml(j.description).slice(0, 4000),
          postedAt: toEpochMs(j.created),
          source: 'adzuna',
          ats: 'adzuna',
        });
      }
      if (results.length < 50) break;
    }
    return out;
  },
};
