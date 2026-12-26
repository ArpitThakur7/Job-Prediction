// The full post behind a saved job, from the board's own public API. Scans often
// keep only a line or two of text, which is too little to score or write from.
import { fetchJson, stripHtml } from '../providers/_http.mjs';
import { detectAts } from './ats/index.mjs';

/** @typedef {{ id: string, label: string, type: 'text'|'textarea'|'select'|'multi'|'file', options: string[], required: boolean }} Question */

const GREENHOUSE_TYPES = { input_text: 'text', textarea: 'textarea', input_file: 'file', multi_value_single_select: 'select', multi_value_multi_select: 'multi' };

const greenhouseQuestion = ({ label, required, fields: [field] }) => ({
  id: field.name,
  label: String(label).replace(/\s+/g, ' ').trim().replace(/[\s*✱]+$/, ''),
  type: GREENHOUSE_TYPES[field.type] || 'text',
  options: (field.values || []).map((v) => String(v.label).replace(/\s+/g, ' ').trim()),
  required: Boolean(required),
});

const readers = {
  async greenhouse(job, get) {
    const u = new URL(job.url);
    const inPath = u.pathname.match(/^\/(?:embed\/)?([^/]+)\/jobs\/(\d+)/);
    const board = inPath?.[1] || job.board || u.searchParams.get('for');
    const id = inPath?.[2] || u.searchParams.get('gh_jid') || u.searchParams.get('token');
    const d = await get(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${id}?questions=true`);
    return { description: stripHtml(d.content), questions: (d.questions || []).filter((q) => q.fields?.length).map(greenhouseQuestion) };
  },
  async lever(job, get) {
    const u = new URL(job.url);
    const [site, id] = u.pathname.split('/').filter(Boolean);
    const d = await get(`https://api.${u.hostname.includes('.eu.') ? 'eu.' : ''}lever.co/v0/postings/${site}/${id}`);
    const parts = [d.descriptionPlain, ...(d.lists || []).map((l) => `${l.text} ${stripHtml(l.content)}`), d.additionalPlain];
    return { description: parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), questions: null };
  },
  async ashby(job, get) {
    const [org, id] = new URL(job.url).pathname.split('/').filter(Boolean);
    const post = (await get(`https://api.ashbyhq.com/posting-api/job-board/${org}`)).jobs?.find((j) => j.id === id);
    if (!post) throw new Error('HTTP 404: the post has left its board');
    return { description: post.descriptionPlain || '', questions: null };
  },
};

/** `questions` is null when the board's API doesn't list them (Lever and Ashby): read the form instead. */
export async function readPosting(job, { get = fetchJson } = {}) {
  const saved = { description: job.description || '', closed: false, questions: null };
  const reader = readers[detectAts(job).name];
  if (!reader) return saved;
  try {
    const post = await reader(job, get);
    return { ...post, description: post.description || saved.description, closed: false };
  } catch (err) {
    return { ...saved, closed: /HTTP 404/.test(err.message) };
  }
}
