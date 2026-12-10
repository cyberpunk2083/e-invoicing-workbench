// Downloads the official upstream artefacts used by the build (development time
// only – the finished application never accesses the network).
// The exact upstream commits are pinned in sources.json.
//
//   vendor/peppol-bis-invoice-3/   OpenPeppol BIS Billing 3.0 (rules, unit tests)
//   vendor/eInvoicing-EN16931/     CEN/TC 434 validation artefacts (EUPL-1.2)
//   vendor/ubl-2.1/                OASIS UBL 2.1 XSD
//
// Then copies the rule files, schemas and examples into schematron/, schemas/ and samples/.
// Requires Node 18+ (global fetch) and the system "tar" command.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'vendor');
const sources = JSON.parse(fs.readFileSync(path.join(root, 'sources.json'), 'utf8'));
fs.mkdirSync(vendor, { recursive: true });

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

for (const repo of sources.repos) {
  const dir = path.join(vendor, repo.name);
  const tgz = path.join(vendor, `${repo.name}.tar.gz`);
  console.log(`Downloading ${repo.github} ${repo.version} (${repo.commit.slice(0, 10)}) …`);
  fs.writeFileSync(tgz, await get(`https://codeload.github.com/${repo.github}/tar.gz/${repo.commit}`));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // relative paths: GNU tar would read "C:\..." as a remote host
  execFileSync('tar', ['-xzf', path.basename(tgz), '-C', repo.name, '--strip-components=1'], { cwd: vendor });
  fs.rmSync(tgz);
  fs.writeFileSync(path.join(dir, '.source-commit'), repo.commit);
}
fs.mkdirSync(path.join(vendor, 'ubl-2.1'), { recursive: true });
for (const f of sources.ubl.files) {
  console.log(`Downloading UBL ${path.basename(f)} …`);
  fs.writeFileSync(path.join(vendor, 'ubl-2.1', path.basename(f)), await get(sources.ubl.base + f));
}

const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); console.log(`  ${path.relative(root, to)}`); };
console.log('Copying artefacts:');
for (const repo of sources.repos) {
  for (const [from, to] of Object.entries(repo.files || {})) copy(path.join(vendor, repo.name, from), path.join(root, to));
  for (const d of repo.dirs || []) {
    const re = new RegExp(d.match);
    for (const f of fs.readdirSync(path.join(vendor, repo.name, d.from)).filter((x) => re.test(x))) {
      copy(path.join(vendor, repo.name, d.from, f), path.join(root, d.to, f));
    }
  }
}
for (const f of sources.ubl.files) copy(path.join(vendor, 'ubl-2.1', path.basename(f)), path.join(root, 'schemas', path.basename(f)));
console.log('Done. Next: npm run build-data && npm run conformance && npm run build');
