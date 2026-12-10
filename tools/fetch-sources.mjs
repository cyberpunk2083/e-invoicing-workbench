// Downloads the official upstream artefacts used by the build (development time
// only – the finished application never accesses the network).
//
//   vendor/peppol-bis-invoice-3/   OpenPeppol BIS Billing 3.0 (rules, unit tests)
//   vendor/eInvoicing-EN16931/     CEN/TC 434 validation artefacts (EUPL-1.2)
//   vendor/ubl-2.1/                OASIS UBL 2.1 XSD
//
// Then copies the rule files into schematron/ and schemas/.
// Requires Node 18+ (global fetch) and the system "tar" command.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'vendor');
fs.mkdirSync(vendor, { recursive: true });

const REPOS = [
  { name: 'peppol-bis-invoice-3', url: 'https://codeload.github.com/OpenPEPPOL/peppol-bis-invoice-3/tar.gz/refs/heads/master' },
  { name: 'eInvoicing-EN16931', url: 'https://codeload.github.com/ConnectingEurope/eInvoicing-EN16931/tar.gz/refs/heads/master' },
];
const UBL = 'https://docs.oasis-open.org/ubl/os-UBL-2.1/xsd/';
const UBL_FILES = ['common/UBL-CommonAggregateComponents-2.1.xsd', 'common/UBL-CommonBasicComponents-2.1.xsd', 'maindoc/UBL-Invoice-2.1.xsd', 'maindoc/UBL-CreditNote-2.1.xsd'];

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

for (const repo of REPOS) {
  const dir = path.join(vendor, repo.name);
  const tgz = path.join(vendor, `${repo.name}.tar.gz`);
  console.log(`Downloading ${repo.name} …`);
  fs.writeFileSync(tgz, await get(repo.url));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // relative paths: GNU tar would read "C:\..." as a remote host
  execFileSync('tar', ['-xzf', path.basename(tgz), '-C', repo.name, '--strip-components=1'], { cwd: vendor });
  fs.rmSync(tgz);
}
fs.mkdirSync(path.join(vendor, 'ubl-2.1'), { recursive: true });
for (const f of UBL_FILES) {
  console.log(`Downloading UBL ${path.basename(f)} …`);
  fs.writeFileSync(path.join(vendor, 'ubl-2.1', path.basename(f)), await get(UBL + f));
}

const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); console.log(`  ${path.relative(root, to)}`); };
console.log('Copying artefacts:');
copy(path.join(vendor, 'peppol-bis-invoice-3/rules/sch/CEN-EN16931-UBL.sch'), path.join(root, 'schematron/cen/CEN-EN16931-UBL.sch'));
copy(path.join(vendor, 'peppol-bis-invoice-3/rules/sch/PEPPOL-EN16931-UBL.sch'), path.join(root, 'schematron/peppol/PEPPOL-EN16931-UBL.sch'));
for (const f of UBL_FILES) copy(path.join(vendor, 'ubl-2.1', path.basename(f)), path.join(root, 'schemas', path.basename(f)));
for (const f of fs.readdirSync(path.join(vendor, 'eInvoicing-EN16931/ubl/examples')).filter((x) => /^ubl-tc434-.*\.xml$/.test(x))) {
  copy(path.join(vendor, 'eInvoicing-EN16931/ubl/examples', f), path.join(root, 'samples', f));
}
console.log('Done. Next: npm run build-data && npm run conformance && npm run build');
