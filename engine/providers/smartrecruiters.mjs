// SmartRecruiters — public postings API, one entry per company identifier.
// https://api.smartrecruiters.com/v1/companies/{id}/postings (paged, 100 max)
// careers_url: https://jobs.smartrecruiters.com/{id} or careers.smartrecruiters.com/{id}
import { fetchJsonWithRetry, toEpochMs } from './_http.mjs';

const MAX_PAGES = 5; // 100 postings a page; big employers (Bosch) list thousands

function companyId(entry) {
  const id = entry.slug || (entry.careers_url || '').match(/(?:jobs|careers)\.smartrecruiters\.com\/([^/?#]+)/)?.[1];
  return id && /^[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

export default {
  id: 'smartrecruiters',

  detect(entry) {
    if (entry?.provider && entry.provider !== 'smartrecruiters') return null;
    if (!entry?.provider && !/smartrecruiters\.com/.test(entry?.careers_url || '')) return null;
    const id = companyId(entry);
    return id ? { url: `https://api.smartrecruiters.com/v1/companies/${id}/postings` } : null;
  },

  async fetch(entry, ctx = {}) {
    const id = companyId(entry);
    if (!id) throw new Error(`smartrecruiters: cannot derive company id for ${entry.name}`);
    const pages = ctx.maxPages ?? entry.max_pages ?? MAX_PAGES;
    const out = [];

    for (let page = 0; page < pages; page++) {
      const url = `https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=100&offset=${page * 100}`;
      const json = await fetchJsonWithRetry(url, { redirect: 'error' });
      const postings = Array.isArray(json?.content) ? json.content : [];

      for (const p of postings) {
        if (!p?.name || !p?.id) continue;
        const loc = p.location || {};
        const place = (loc.fullLocation || [loc.city, loc.country].filter(Boolean).join(', ')).replace(/(,\s*)+,/g, ',');
        const location = [place, loc.remote ? 'Remote' : '']
          .filter(Boolean)
          .join(' · ');
        out.push({
          title: String(p.name),
          url: `https://jobs.smartrecruiters.com/${id}/${p.id}`,
          company: entry.name || p.company?.name,
          location,
          // shortcut: the list endpoint has no job text, only labels; fetch /postings/{id} per job if scoring needs the full JD.
          description: [p.function?.label, p.experienceLevel?.label, p.typeOfEmployment?.label, p.industry?.label]
            .filter(Boolean)
            .join(' · '),
          postedAt: toEpochMs(p.releasedDate),
          source: 'smartrecruiters',
          ats: 'smartrecruiters',
        });
      }
      if (postings.length < 100 || (page + 1) * 100 >= (json?.totalFound ?? 0)) break;
    }
    return out;
  },
};
