// Recruitee — public offers API, one entry per company subdomain.
// careers_url: https://{slug}.recruitee.com  ->  https://{slug}.recruitee.com/api/offers/
import { fetchJsonWithRetry, toEpochMs, stripHtml } from './_http.mjs';

function slugOf(entry) {
  const slug = entry.slug || (entry.careers_url || '').match(/^https:\/\/([a-z0-9-]+)\.recruitee\.com/i)?.[1];
  return slug && /^[a-z0-9-]+$/i.test(slug) ? slug.toLowerCase() : null;
}

export default {
  id: 'recruitee',

  detect(entry) {
    if (entry?.provider && entry.provider !== 'recruitee') return null;
    if (!entry?.provider && !/recruitee\.com/.test(entry?.careers_url || '')) return null;
    const slug = slugOf(entry);
    return slug ? { url: `https://${slug}.recruitee.com/api/offers/` } : null;
  },

  async fetch(entry) {
    const slug = slugOf(entry);
    if (!slug) throw new Error(`recruitee: cannot derive subdomain for ${entry.name}`);
    const json = await fetchJsonWithRetry(`https://${slug}.recruitee.com/api/offers/`, { redirect: 'error' });
    const offers = Array.isArray(json?.offers) ? json.offers : [];

    return offers
      .map((o) => {
        if (!o?.title || !o?.careers_url) return null;
        return {
          title: String(o.title),
          url: String(o.careers_url),
          company: entry.name || o.company_name,
          location: [o.location, o.remote ? 'Remote' : o.hybrid ? 'Hybrid' : ''].filter(Boolean).join(' · '),
          description: stripHtml(`${o.description || ''} ${o.requirements || ''}`).slice(0, 4000),
          postedAt: toEpochMs(o.published_at),
          source: 'recruitee',
          ats: 'recruitee',
        };
      })
      .filter(Boolean);
  },
};
