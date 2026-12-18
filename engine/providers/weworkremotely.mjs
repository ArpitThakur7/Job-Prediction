// We Work Remotely — public RSS feed, remote-only.
// Board-wide feed: explicit `provider: weworkremotely`. Optional `category`
// (a WWR category slug, e.g. remote-full-stack-programming-jobs); without it,
// the all-jobs feed. Terms: attribute links back to WWR, which the job URL is.
import { fetchTextWithRetry, toEpochMs, stripHtml } from './_http.mjs';

const BASE = 'https://weworkremotely.com';

function feedUrl(entry) {
  const cat = entry.category && /^[a-z0-9-]+$/.test(entry.category) ? entry.category : null;
  return cat ? `${BASE}/categories/${cat}.rss` : `${BASE}/remote-jobs.rss`;
}

function tag(item, name) {
  const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
}

// shortcut: regex RSS parsing, fine for WWR's flat feed; use an XML parser if the feed gains nesting.
export function parseFeed(xml) {
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || [])
    .map((item) => {
      // Titles read "Company: Role".
      const raw = stripHtml(tag(item, 'title'));
      const cut = raw.indexOf(': ');
      const company = cut > 0 ? raw.slice(0, cut) : 'Unknown';
      const title = cut > 0 ? raw.slice(cut + 2) : raw;
      const url = stripHtml(tag(item, 'guid') || tag(item, 'link'));
      if (!title || !url.startsWith(BASE)) return null;
      return {
        title,
        url,
        company,
        location: `Remote (${stripHtml(tag(item, 'region')) || 'Anywhere'})`,
        description: stripHtml(tag(item, 'description')).slice(0, 4000),
        postedAt: toEpochMs(tag(item, 'pubDate')),
        source: 'weworkremotely',
        ats: 'weworkremotely',
      };
    })
    .filter(Boolean);
}

export default {
  id: 'weworkremotely',

  detect(entry) {
    return entry?.provider === 'weworkremotely' ? { url: feedUrl(entry) } : null;
  },

  async fetch(entry) {
    const xml = await fetchTextWithRetry(feedUrl(entry), {
      redirect: 'error',
      accept: 'application/rss+xml, application/xml, text/xml',
    });
    return parseFeed(xml);
  },
};
