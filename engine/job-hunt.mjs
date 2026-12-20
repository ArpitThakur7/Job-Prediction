// Job Hunt section CLI, used by the /job-hunt skill and the site's /job-hunt page.
//   node job-hunt.mjs init
//   node job-hunt.mjs log "<step>" "<✅|❌|⚠️>" "[note]"
//   node job-hunt.mjs add <job.json | ->        one job object or an array (keys = tracker columns, plus "jd")
//   node job-hunt.mjs update <#> <fields.json | ->
//   node job-hunt.mjs status [--json]
//   node job-hunt.mjs cv-build [Name_CV_Role.tex]  rebuild that .tex, or CV/cv.json -> <First>_<Last>_CV.tex; old PDF to versions/
//   node job-hunt.mjs cv-feedback "<request>" "<what changed>"
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as hunt from './lib/job-hunt.mjs';

const readJson = async (src) => JSON.parse(src === '-' ? await new Promise((res) => {
  let s = '';
  process.stdin.on('data', (d) => { s += d; }).on('end', () => res(s));
}) : await readFile(src, 'utf8'));

async function main([cmd, ...args]) {
  switch (cmd) {
    case 'init':
      return console.log(`Job Hunt folder ready: ${await hunt.init()}`);
    case 'log':
      await hunt.appendLog(args[0], args[1], args[2]);
      return console.log('logged');
    case 'add': {
      const jobs = [].concat(await readJson(args[0]));
      for (const job of jobs) {
        const r = await hunt.addJob(job);
        console.log(`${r.added ? 'added' : 'already tracked'} #${r.row} ${job.Company} — ${job.Role}`);
      }
      return;
    }
    case 'update':
      return console.log(JSON.stringify(await hunt.updateJob(args[0], await readJson(args[1])), null, 2));
    case 'status': {
      const s = await hunt.status();
      if (args.includes('--json')) return console.log(JSON.stringify(s));
      if (!s.initialized) return console.log('Not set up yet: run `node job-hunt.mjs init`.');
      console.log(`Tracked ${s.summary.total}, applied ${s.summary.applied}`);
      return console.log(JSON.stringify({ byPortal: s.summary.byPortal, byStatus: s.summary.byStatus }, null, 2));
    }
    case 'cv-build': {
      const r = await hunt.cvBuild(args[0]);
      if (r.versioned) console.log(`previous PDF kept as CV/versions/${r.versioned}`);
      console.log(`built ${r.pdf} (${r.pageCount ?? '?'} page${r.pageCount === 1 ? '' : 's'})`);
      if (r.overLimit) console.log('WARNING: over the page limit (1 page under 8 years, 2 otherwise): cut the oldest or least relevant bullets.');
      return;
    }
    case 'cv-feedback':
      await hunt.cvFeedback(args[0], args[1]);
      return console.log('logged');
    default:
      console.log(await readFile(new URL(import.meta.url), 'utf8').then((t) => t.split('\n').filter((l) => l.startsWith('//')).join('\n')));
      process.exitCode = cmd ? 1 : 0;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
