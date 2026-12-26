// The agent's side of auto-apply. Claude Code, Antigravity or any other coding agent runs these
// from the project folder (AGENTS.md says when). It writes drafts; it never opens or sends a form.
//
//   node engine/apply.mjs start          pick jobs and queue them for writing
//   node engine/apply.mjs next           the prompt file to read and the draft file to write
//   node engine/apply.mjs done <slug>    check that draft and move the job on
//   node engine/apply.mjs skip <slug>    leave a job out; auto-apply won't pick it again
//   node engine/apply.mjs status         one line per job
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './lib/config.mjs';

const BASE = `http://127.0.0.1:${process.env.FLETCH_ENGINE_PORT || 4173}/api/autopilot`;
const stop = (message) => { throw new Error(message); };

async function call(route, body) {
  const options = body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(`${BASE}/${route}`, options).catch(() => stop("Fletch isn't running. Ask the user to start run.bat, then try again."));
  const data = await res.json();
  return res.ok ? data : stop(data.error || `HTTP ${res.status}`);
}

const plural = (n) => `${n} ${n === 1 ? 'job' : 'jobs'}`;
const REASON = { closed: 'closed', 'below-score': 'scored lower on the full post', experience: 'asks for experience' };

async function findItem(slug = '') {
  if (!/^[\w-]+$/.test(slug)) stop(`"${slug}" is not a job slug. "next" prints it.`);
  return (await call('status')).items.find((i) => i.slug === slug) || stop(`No job "${slug}" in this run.`);
}

const commands = {
  async start() {
    let run = await call('run', { confirm: true, writer: 'agent' });
    // Reading posts and forms takes up to a few minutes; the run goes on in the engine if this stops waiting.
    const picking = () => run.selecting || run.items.some((i) => i.state === 'queued');
    for (let i = 0; picking() && i < 300; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      run = await call('status');
    }
    if (picking()) return console.log('Still reading job posts. Run "status" in a minute.');
    if (run.error) stop(run.error);
    for (const s of run.skipped) console.log(`Skipped ${s.title} at ${s.company}: ${REASON[s.reason]}`);
    console.log(`${plural(run.items.filter((i) => i.state === 'writing').length)} to write.`);
  },
  async next() {
    const { packet } = await call('next', {});
    if (!packet) return console.log('Nothing left to write.');
    console.log(`${packet.title} at ${packet.company}\nslug: ${packet.slug}\nread: ${packet.promptPath}\nwrite: ${packet.draftPath}`);
  },
  async done(slug) {
    const item = await findItem(slug);
    const text = await readFile(join(ROOT, 'data/queue', slug, 'draft.json'), 'utf8').catch(() => stop('There is no draft.json for this job yet.'));
    let draft;
    try {
      draft = JSON.parse(text);
    } catch (err) {
      stop(`draft.json is not valid JSON: ${err.message}`);
    }
    const r = await call('draft', { url: item.url, draft });
    for (const v of r.violations) console.log(`Removed: ${v}`);
    console.log(r.ask ? `ok. ${r.ask} ${r.ask === 1 ? 'question waits' : 'questions wait'} for the user.` : 'ok. The form is opening.');
  },
  async skip(slug) {
    await call('skip', { url: (await findItem(slug)).url });
    console.log('Skipped.');
  },
  async status() {
    const { items } = await call('status');
    if (!items.length) console.log('No run yet.');
    for (const i of items) console.log(`${i.state.padEnd(9)} ${i.score}  ${i.title} at ${i.company}${i.error ? `  (${i.error})` : ''}`);
  },
};

const [name, ...args] = process.argv.slice(2);
if (!commands[name]) {
  console.log('Usage: node engine/apply.mjs start | next | done <slug> | skip <slug> | status');
  process.exitCode = 1;
} else {
  await commands[name](...args).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
