// Checks whether newer versions of the official rule artefacts exist upstream.
// For every repository pinned in sources.json it reports the latest release /
// tag and commit, and compares each embedded rule file with the upstream copy.
//
//   node tools/check-updates.mjs                 human-readable report
//   node tools/check-updates.mjs --report out.md also write a Markdown report
//
// Uses the public GitHub API (set GITHUB_TOKEN to avoid the anonymous rate limit).
// In GitHub Actions it sets the step output "updates=true|false".
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = JSON.parse(fs.readFileSync(path.join(root, 'sources.json'), 'utf8'));
const args = process.argv.slice(2);
const reportFile = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;
const headers = { 'User-Agent': 'e-invoicing-workbench-update-check', Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function api(p) {
  const r = await fetch(`https://api.github.com/${p}`, { headers });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub API ${p}: HTTP ${r.status}`);
  return r.json();
}
async function raw(repo, ref, file) {
  const r = await fetch(`https://raw.githubusercontent.com/${repo}/${ref}/${file.split('/').map(encodeURIComponent).join('/')}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${repo}@${ref}:${file}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const short = (s) => s.slice(0, 10);
const schVersion = (buf) => (/Schematron version ([\d.]+)/.exec(buf.toString('utf8')) || [])[1] || (/<!--\s*([^-]*version[^-]*)-->/i.exec(buf.toString('utf8')) || [])[1] || '';

const md = ['# Rule artefact update check', '', `Checked ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC against the versions pinned in \`sources.json\`.`, ''];
let updates = false;

for (const repo of sources.repos) {
  const [head, release, tags] = await Promise.all([api(`repos/${repo.github}/commits/HEAD`), api(`repos/${repo.github}/releases/latest`), api(`repos/${repo.github}/tags?per_page=5`)]);
  const latestCommit = head?.sha || '';
  const newCommits = latestCommit && latestCommit !== repo.commit;
  console.log(`\n${repo.github}`);
  console.log(`  pinned : ${repo.version} (${short(repo.commit)})`);
  console.log(`  latest : release ${release?.tag_name || '–'}, tags ${(tags || []).map((t) => t.name).join(', ') || '–'}, HEAD ${short(latestCommit)} (${head?.commit?.committer?.date?.slice(0, 10) || '?'})`);
  md.push(`## ${repo.github}`, '', `| | |`, `|---|---|`, `| Pinned | ${repo.version} (\`${short(repo.commit)}\`) |`,
    `| Latest release | ${release?.tag_name || '–'}${release?.published_at ? ` (${release.published_at.slice(0, 10)})` : ''} |`,
    `| Latest commit | \`${short(latestCommit)}\` (${head?.commit?.committer?.date?.slice(0, 10) || '?'}) |`, '');
  if (release?.tag_name && release.tag_name !== repo.version) { updates = true; md.push(`New release **${release.tag_name}** is available (pinned: ${repo.version}).`, ''); }

  // Files under release/ come from the pinned release download (repo.asset), not from the repository tree;
  // assembled rule files (repo.assemble) are covered by the release comparison above.
  const files = Object.entries(repo.files || {}).filter(([from]) => !(repo.asset && from.startsWith('release/')));
  if (files.length) {
    md.push('| Rule file | Status |', '|---|---|');
    for (const [from, to] of files) {
      const local = path.join(root, to);
      const upstream = await raw(repo.github, latestCommit || repo.commit, from);
      let status;
      if (!upstream) status = 'removed upstream';
      else if (!fs.existsSync(local)) status = `not present locally (run npm run fetch-sources) – upstream ${schVersion(upstream) || 'present'}`;
      else if (sha(fs.readFileSync(local)) === sha(upstream)) status = 'up to date';
      else { status = `CHANGED upstream: local ${schVersion(fs.readFileSync(local)) || '?'} → upstream ${schVersion(upstream) || '?'}`; updates = true; }
      console.log(`  ${from}: ${status}`);
      md.push(`| \`${from}\` | ${status} |`);
    }
    md.push('');
  }
  if (newCommits && !updates) md.push(`There are newer commits than the pinned one, but the embedded rule files are unchanged.`, '');
}

md.push(updates
  ? '**Updates are available.** To upgrade: set `commit` (and `version`) in `sources.json`, then run `npm run fetch-sources && npm run build-data && npm run conformance && npm test && npm run build`, review the differences and publish a new release.'
  : 'Everything is up to date.');
console.log(`\n${updates ? 'UPDATES AVAILABLE' : 'Up to date'}`);
if (reportFile) fs.writeFileSync(reportFile, md.join('\n') + '\n');
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `updates=${updates}\n`);
