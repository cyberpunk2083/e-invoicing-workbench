// Differential test: runs the official, pre-compiled EN 16931 XSLT through
// SaxonJS (the reference XSLT processor) and this project's own Schematron
// engine on the same documents, and compares the failed assertions.
// The documents are the official examples plus many randomly mutated
// variants (removed / duplicated elements, changed values and attributes),
// so that the rules fire in many different ways.
//
// SaxonJS is NOT a dependency of this project (it is proprietary, free to use).
// Install it outside the project and point SAXON_DIR at that folder:
//
//   mkdir ../saxon && cd ../saxon && npm i saxon-js xslt3
//   SAXON_DIR=../saxon node tools/differential.mjs cii 400
//
// Usage: node tools/differential.mjs <mode> [mutationsPerExample=40] [seed=1]
//   modes: ubl, cii (CEN EN 16931); xr-ubl, xr-cii (XRechnung); nl-ubl, nl-cii (SI-UBL 2.0 / NLCIUS);
//          fr-ubl, fr-cii (French CTC BR-FR). National modes compare only the rules of the national
//          rule set (the official Dutch XSLT also contains the CEN rules).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import '../tests/helpers.js';
import { parseXml, serialize, childElements } from '../src/core/xml.js';
import { compileSchematron, runSchematron } from '../src/schematron/schematron.js';

const [syntax = 'cii', perExample = '40', seedArg = '1'] = process.argv.slice(2);
const SAXON_DIR = process.env.SAXON_DIR;
if (!SAXON_DIR) { console.error('Set SAXON_DIR to a folder containing node_modules/saxon-js and xslt3 (see header).'); process.exit(2); }
const req = createRequire(path.resolve(SAXON_DIR) + '/');
const SaxonJS = req('saxon-js');

const V = 'vendor/eInvoicing-EN16931', N = 'schematron/national', FR = 'vendor/france-rfe/FNFE_RFE_INVOICE';
const XRT = { dir: 'vendor/xrechnung-testsuite/src/test' };
// Dutch rules only apply to SI-UBL 2.0 / NLCIUS documents (most only for Dutch suppliers): adapt the CEN examples.
const nlPrep = (doc) => {
  const set = (local, value, within) => {
    for (const e of Array.from(doc.getElementsByTagName('*'))) {
      if (e.localName !== local || (within && !ancestors(e).some((a) => a.localName === within))) continue;
      e.textContent = value;
    }
  };
  const ancestors = (e) => { const a = []; for (let p = e.parentNode; p && p.nodeType === 1; p = p.parentNode) a.push(p); return a; };
  set('CustomizationID', 'urn:cen.eu:en16931:2017#compliant#urn:fdc:nen.nl:nlcius:v1.0');
  set('IdentificationCode', 'NL', 'AccountingSupplierParty');
  for (const e of Array.from(doc.getElementsByTagName('*'))) {
    if (e.localName === 'GuidelineSpecifiedDocumentContextParameter') for (const c of childElements(e)) if (c.localName === 'ID') c.textContent = 'urn:cen.eu:en16931:2017#compliant#urn:fdc:nen.nl:nlcius:v1.0';
    if (e.localName === 'CountryID' && ancestors(e).some((a) => a.localName === 'SellerTradeParty')) e.textContent = 'NL';
  }
  return doc;
};
const cfg = {
  cii: { sch: process.env.SCH || 'schematron/cen/CEN-EN16931-CII.sch', xslt: `${V}/cii/xslt/EN16931-CII-validation.xslt`, samples: [{ dir: 'samples/cii', match: /\.xml$/ }] },
  ubl: { sch: process.env.SCH || 'schematron/cen/CEN-EN16931-UBL.sch', xslt: `${V}/ubl/xslt/EN16931-UBL-validation.xslt`, samples: [{ dir: 'samples', match: /^ubl-tc434-.*\.xml$/ }] },
  'xr-ubl': { sch: `${N}/XRechnung-UBL.sch`, xslt: 'vendor/xrechnung-schematron/release/schematron/ubl/XRechnung-UBL-validation.xsl', samples: [{ ...XRT, match: /_ubl\.xml$/ }] },
  'xr-cii': { sch: `${N}/XRechnung-CII.sch`, xslt: 'vendor/xrechnung-schematron/release/schematron/cii/XRechnung-CII-validation.xsl', samples: [{ ...XRT, match: /_uncefact\.xml$/ }] },
  'nl-ubl': { sch: `${N}/NLCIUS-UBL.sch`, xslt: 'vendor/nl-validation/xsl/si-ubl-2.0.xsl', samples: [{ dir: 'samples', match: /^ubl-tc434-.*\.xml$/ }], prep: nlPrep },
  'nl-cii': { sch: `${N}/NLCIUS-CII.sch`, xslt: 'vendor/nl-validation/xsl/nlcius-cii-1.0.xsl', samples: [{ dir: 'samples/cii', match: /\.xml$/ }], prep: nlPrep },
  'fr-ubl': { sch: `${N}/BR-FR-UBL.sch`, xslt: `${FR}/UBL/EN16931/2xslt/BR-FR-Flux2-Schematron-UBL.xslt`, samples: [{ dir: `${FR}/Z.example/TEST/UBL`, match: /\.xml$/ }] },
  'fr-cii': { sch: `${N}/BR-FR-CII.sch`, xslt: `${FR}/CII/EN16931/2xslt/BR-FR-Flux2-Schematron-CII.xslt`, samples: [{ dir: `${FR}/Z.example/TEST/CII`, match: /\.xml$/ }, { dir: `${FR}/Z.example/TEST/FX`, match: /\.xml$/ }] },
}[syntax];
if (!cfg) { console.error('unknown mode (see header)'); process.exit(2); }
// XSLT=path overrides the reference stylesheet, e.g. one compiled from the national rule file alone with the
// ISO Schematron skeleton (vendor/nl-validation/convert), because the official Dutch XSLT also embeds the CEN
// rules and a dynamic error in those stops the whole transformation.
if (process.env.XSLT) cfg.xslt = process.env.XSLT;
const national = !['ubl', 'cii'].includes(syntax);

// compile the official XSLT to a SaxonJS SEF once
const sef = path.join(SAXON_DIR, `${syntax}${process.env.XSLT ? '-' + path.basename(process.env.XSLT, path.extname(process.env.XSLT)) : ''}.sef.json`);
if (!fs.existsSync(sef) || fs.statSync(sef).mtimeMs < fs.statSync(cfg.xslt).mtimeMs) {
  console.log('Compiling official XSLT with xslt3 …');
  execFileSync(process.execPath, [req.resolve('xslt3/xslt3.js'), `-xsl:${path.resolve(cfg.xslt)}`, `-export:${sef}`, '-nogo', '-relocate:on'], { stdio: 'inherit' });
}
const sefJson = JSON.parse(fs.readFileSync(sef, 'utf8'));
const compiled = compileSchematron(parseXml(fs.readFileSync(cfg.sch, 'utf8')), {});
const ownIds = new Set(compiled.checks.map((c) => c.id));

// deterministic PRNG
let seed = +seedArg;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const VALUES = ['', 'X', '-1', '0', '100.123', '1.5', '20991231', '2099-12-31', 'ZZ', 'S', 'AE', 'E', 'O', 'Z', '380', '381', 'EUR', 'DE', '58', 'VAT', 'true'];

function allElements(doc) {
  const out = [];
  const walk = (e) => { out.push(e); for (const c of childElements(e)) walk(c); };
  walk(doc.documentElement);
  return out;
}
function mutate(doc) {
  const els = allElements(doc).slice(1);
  const n = 1 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const el = pick(els);
    if (!el || !el.parentNode) continue;
    const op = Math.floor(rnd() * 5);
    if (op === 0) el.parentNode.removeChild(el);
    else if (op === 1) el.parentNode.insertBefore(el.cloneNode(true), el.nextSibling);
    else if (op === 2 && !childElements(el).length) el.textContent = pick(VALUES);
    else if (op === 3 && el.attributes && el.attributes.length) {
      const a = el.attributes[Math.floor(rnd() * el.attributes.length)];
      if (!a.name.startsWith('xmlns')) { if (rnd() < 0.5) el.removeAttribute(a.name); else el.setAttribute(a.name, pick(VALUES)); }
    } else {
      // move a leaf value elsewhere: copy text from another leaf
      const leaves = els.filter((x) => !childElements(x).length);
      const a = pick(leaves), b = pick(leaves);
      if (a && b) a.textContent = b.textContent;
    }
  }
  return doc;
}

function saxonFired(xml) {
  let r;
  try { r = SaxonJS.transform({ stylesheetInternal: sefJson, sourceText: xml, destination: 'serialized' }, 'sync'); } catch (e) { return ['DYNAMIC-ERROR|' + (e.code || 'error')]; }
  const svrl = parseXml(r.principalResult);
  const out = [];
  const SVRL = 'http://purl.oclc.org/dsdl/svrl';
  for (const fa of [...Array.from(svrl.getElementsByTagNameNS(SVRL, 'failed-assert')), ...Array.from(svrl.getElementsByTagNameNS(SVRL, 'successful-report'))]) {
    // asserts without an id attribute carry it as "[ID]" at the start of the message (as in our engine)
    const id = fa.getAttribute('id') || (/^\s*\[([A-Za-z0-9-]+)\]/.exec(fa.textContent) || [])[1] || '';
    if (national && !ownIds.has(id)) continue;
    out.push(`${id}|${fa.getAttribute('flag') || 'error'}`);
  }
  return out.sort();
}
function oursFired(xml) {
  const r = runSchematron(compiled, parseXml(xml));
  const err = r.results.find((x) => x.engineError) || r.errors[0];
  if (err) return ['DYNAMIC-ERROR|' + ((err.message || '').match(/\b(XPTY\d+|FORG\d+|FOAR\d+|FOCA\d+|FORX\d+)\b/) || ['error'])[0]];
  return r.results.map((x) => `${x.id}|${x.flag}`).sort();
}

const docs = [];
const listXml = (dir, re) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listXml(path.join(dir, e.name), re).map((x) => path.join(e.name, x)) : (re.test(e.name) ? [e.name] : []))).sort();
for (const { dir, match } of cfg.samples) {
  for (const f of listXml(dir, match)) {
    let text = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '');
    if (cfg.prep) text = serialize(cfg.prep(parseXml(text)));
    docs.push({ name: f, xml: text });
    for (let i = 0; i < +perExample; i++) docs.push({ name: `${f}#m${i + 1}`, xml: serialize(mutate(parseXml(text))) });
  }
}

let agree = 0, differ = 0, assertions = 0, bothErrors = 0;
const ruleHits = new Map();
const diffs = [];
const t0 = Date.now();
for (const d of docs) {
  const a = saxonFired(d.xml), b = oursFired(d.xml);
  assertions += a.length;
  for (const x of a) ruleHits.set(x.split('|')[0], (ruleHits.get(x.split('|')[0]) || 0) + 1);
  const ae = a[0]?.startsWith('DYNAMIC-ERROR'), be = b[0]?.startsWith('DYNAMIC-ERROR');
  if (ae && be) { agree++; bothErrors++; } else if (a.join() === b.join()) agree++;
  else {
    if (process.env.DUMP && d.name === process.env.DUMP) {
      fs.writeFileSync('differential-dump.xml', d.xml);
      const r = runSchematron(compiled, parseXml(d.xml));
      console.log('dumped to differential-dump.xml; our engine errors:', JSON.stringify(r.errors.slice(0, 3)), r.results.filter((x) => x.engineError).slice(0, 3).map((x) => x.id + ': ' + x.message));
    }
    differ++; if (diffs.length < 20) diffs.push(`${d.name}\n   official: ${a.join(' ')}\n   ours:     ${b.join(' ')}`); }
}
console.log(`${syntax.toUpperCase()}: ${docs.length} documents (${docs.length / (+perExample + 1)} examples x ${perExample} mutations), ${assertions} failed assertions from the official XSLT, ${ruleHits.size} distinct rules fired`);
console.log(`identical results: ${agree} (of which ${bothErrors} where both processors stop with an XPath dynamic error), different: ${differ}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (diffs.length) console.log(diffs.join('\n'));
process.exitCode = differ ? 1 : 0;
