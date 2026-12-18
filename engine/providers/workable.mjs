// Workable — public job widget API, one entry per account slug.
// careers_url: https://apply.workable.com/{slug}
// -> https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true
import { fetchJsonWithRetry, toEpochMs, stripHtml } from './_http.mjs';

function slugOf(entry) {
  const slug = entry.slug || (entry.careers_url || '').match(/apply\.workable\.com\/([^/?#]+)/)?.[1];
  return slug && /^[A-Za-z0-9_-]+$/.test(slug) ? slug : null;
}

export default {
  id: 'workable',

  detect(entry) {
    if (entry?.provider && entry.provider !== 'workable') return null;
    if (!entry?.provider && !/workable\.com/.test(entry?.careers_url || '')) return null;
    const slug = slugOf(entry);
    return slug ? { url: `https://apply.workable.com/api/v1/widget/accounts/${slug}` } : null;
  },

  async fetch(entry) {
    const slug = slugOf(entry);
    if (!slug) throw new Error(`workable: cannot derive account slug for ${entry.name}`);
    const json = await fetchJsonWithRetry(
      `https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`,
      { redirect: 'error' },
    );
    const jobs = Array.isArray(json?.jobs) ? json.jobs : [];

    return jobs
      .map((j) => {
        const url = j?.shortlink || j?.url;
        if (!j?.title || !url) return null;
        return {
          title: String(j.title),
          url: String(url),
          company: entry.name || json.name,
          location: [[j.city, j.country].filter(Boolean).join(', '), j.telecommuting ? 'Remote' : '']
            .filter(Boolean)
            .join(' · '),
          description: stripHtml(j.description).slice(0, 4000),
          postedAt: toEpochMs(j.published_on || j.created_at),
          source: 'workable',
          ats: 'workable',
        };
      })
      .filter(Boolean);
  },
};
