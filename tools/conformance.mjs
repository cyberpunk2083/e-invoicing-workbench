// Conformance test: runs the official unit-test sets (vefa "testSet" format)
// shipped with the EN 16931 and Peppol BIS repositories against our
// JavaScript Schematron engine and reports the agreement rate.
//
// With no arguments it also runs the national suites:
//   * XRechnung (DE): the KoSIT XML-Mutate unit tests of xrechnung-schematron (tools/lib/xmute.mjs)
//   * positive suites: every official example must pass its national rule set without fatal
//     errors (XRechnung test suite business/technical cases, FNFE-MPE French examples)
//
// Usage: node tools/conformance.mjs <schematron.sch> <testDir> [<schematron.sch> <testDir> ...]
import fs from 'node:fs';
import path from 'node:path';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { compileSchematron, runSchematron } from '../src/schematron/schematron.js';
import { expandXmute } from './lib/xmute.mjs';

globalThis.DOMParser = DOMParser;
globalThis.XMLSerializer = XMLSerializer;
const VEFA = 'http://difi.no/xsd/vefa/validator/1.0';
const parse = (t) => new DOMParser({ onError: () => {} }).parseFromString(t, 'application/xml');

const args = process.argv.slice(2);
const verbose = args.includes('-v');
let pairs = args.filter((a) => a !== '-v');
const defaultRun = !pairs.length;
if (!pairs.length) {
  // default: all suites from vendor/ (see tools/fetch-sources.mjs)
  const V = 'vendor';
  const cen = 'schematron/cen/CEN-EN16931-UBL.sch', pep = 'schematron/peppol/PEPPOL-EN16931-UBL.sch';
  const cenCii = 'schematron/cen/CEN-EN16931-CII.sch', pepCii = 'schematron/peppol/PEPPOL-EN16931-CII.sch';
  const add = (sch, dir) => { if (fs.existsSync(sch) && fs.existsSync(dir)) pairs.push(sch, dir); };
  add(cen, `${V}/eInvoicing-EN16931/test/Invoice-unit-UBL`);
  add(cen, `${V}/eInvoicing-EN16931/test/CreditNote-unit-UBL`);
  add(cenCii, `${V}/eInvoicing-EN16931/test/cii`);
  if (fs.existsSync(`${V}/peppol-bis-invoice-3/rules`)) {
    for (const d of fs.readdirSync(`${V}/peppol-bis-invoice-3/rules`).filter((x) => /^unit-(UBL|CII)-/.test(x))) add(d.includes('CII') ? pepCii : pep, `${V}/peppol-bis-invoice-3/rules/${d}`);
  }
  if (!pairs.length) { console.error('No test suites found. Run: npm run fetch-sources'); process.exit(2); }
}
let grandPass = 0, grandFail = 0;
const failures = [];

for (let i = 0; i < pairs.length; i += 2) {
  const schFile = pairs[i], dir = pairs[i + 1];
  const compiled = compileSchematron(parse(fs.readFileSync(schFile, 'utf8')), { sourceName: path.basename(schFile) });
  if (compiled.issues.length) console.log(`  compile issues in ${path.basename(schFile)}:`, compiled.issues.slice(0, 10));
  let pass = 0, fail = 0;
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.xml'));
  const t0 = Date.now();
  for (const f of files) {
    const ts = parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const tests = Array.from(ts.getElementsByTagNameNS(VEFA, 'test'));
    tests.forEach((test, ti) => {
      const assertEl = Array.from(test.childNodes).find((c) => c.nodeType === 1 && c.localName === 'assert');
      const docEl = Array.from(test.childNodes).find((c) => c.nodeType === 1 && c.namespaceURI !== VEFA);
      if (!assertEl || !docEl) return;
      const expectations = Array.from(assertEl.childNodes).filter((c) => c.nodeType === 1 && ['success', 'error', 'warning', 'fatal'].includes(c.localName))
        .map((c) => ({ kind: c.localName, id: c.textContent.trim(), number: c.getAttribute('number') }));
      if (!expectations.length) return;
      const doc = parse(new XMLSerializer().serializeToString(docEl));
      const ids = new Set(expectations.map((e) => e.id));
      let res;
      try { res = runSchematron(compiled, doc, { onlyIds: ids }); } catch (e) { fail++; failures.push(`${f}#${ti + 1}: engine crash ${e.message}`); return; }
      for (const e of expectations) {
        const hits = res.results.filter((r) => r.id === e.id);
        let ok;
        if (e.kind === 'success') ok = hits.length === 0;
        else {
          const wantFlag = e.kind === 'warning' ? 'warning' : 'fatal';
          const matching = hits.filter((h) => h.flag === wantFlag && !h.engineError);
          ok = e.number ? matching.length === +e.number : matching.length > 0;
        }
        if (ok) pass++;
        else {
          fail++;
          failures.push(`${path.basename(dir)}/${f}#${ti + 1}: expected ${e.kind} ${e.id}${e.number ? ' x' + e.number : ''}, got ${hits.length ? hits.map((h) => h.flag + (h.engineError ? '(engine: ' + h.message + ')' : '')).join(',') : 'none'}`);
        }
      }
    });
  }
  console.log(`${path.basename(schFile)} vs ${path.basename(dir)}: ${pass} passed, ${fail} failed (${files.length} files, ${Date.now() - t0} ms)`);
  grandPass += pass; grandFail += fail;
}
const extraSuites = [];
if (defaultRun) {
  const compileFile = (f) => compileSchematron(parse(fs.readFileSync(f, 'utf8')), { sourceName: path.basename(f) });
  const listXml = (dir, re = /\.xml$/i) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listXml(path.join(dir, e.name), re) : (re.test(e.name) ? [path.join(dir, e.name)] : []))).sort();

  // XRechnung: KoSIT XML-Mutate unit tests
  const XR = 'vendor/xrechnung-schematron/test/instances';
  if (fs.existsSync(XR) && fs.existsSync('schematron/national/XRechnung-UBL.sch')) {
    const sets = { xrubl: compileFile('schematron/national/XRechnung-UBL.sch'), xrcii: compileFile('schematron/national/XRechnung-CII.sch') };
    for (const sub of ['ubl-inv', 'ubl-cn', 'cii']) {
      let pass = 0, fail = 0;
      const t0 = Date.now();
      const files = listXml(path.join(XR, sub));
      for (const f of files) {
        for (const v of expandXmute(fs.readFileSync(f, 'utf8'))) {
          if (v.unsupported) { fail++; failures.push(`xrechnung/${sub}/${path.basename(f)} ${v.id}: unsupported mutator ${v.unsupported}`); continue; }
          const cache = new Map();
          const run = (set) => { if (!cache.has(set)) cache.set(set, runSchematron(sets[set], v.doc)); return cache.get(set); };
          for (const [list, want] of [[v.valid, false], [v.invalid, true]]) {
            for (const r of list) {
              const set = sets[r.set] ? r.set : (sub === 'cii' ? 'xrcii' : 'xrubl');
              const res = run(set);
              const err = res.results.find((x) => x.id === r.id && x.engineError);
              const fired = res.results.some((x) => x.id === r.id && !x.engineError);
              if (!err && fired === want) pass++;
              else {
                fail++;
                failures.push(`xrechnung/${sub}/${path.basename(f)} [${v.id}]: expected ${r.id} ${want ? 'to fire' : 'not to fire'}, ${err ? `engine error: ${err.message}` : (fired ? 'it fired' : 'it did not')}`);
              }
            }
          }
        }
      }
      console.log(`XRechnung-${sub === 'cii' ? 'CII' : 'UBL'}.sch vs xrechnung-schematron/test/${sub} (XML-Mutate): ${pass} passed, ${fail} failed (${files.length} files, ${Date.now() - t0} ms)`);
      grandPass += pass; grandFail += fail; extraSuites.push(`xrechnung-${sub}`);
    }
  }

  // Positive suites: official example invoices must not trigger fatal errors of their national rule set.
  const FR = 'vendor/france-rfe/FNFE_RFE_INVOICE/Z.example/TEST';
  const positive = [
    ['XRechnung-UBL.sch', 'vendor/xrechnung-testsuite/src/test', /_ubl\.xml$/i, 'xrechnung-testsuite (UBL)'],
    ['XRechnung-CII.sch', 'vendor/xrechnung-testsuite/src/test', /_uncefact\.xml$/i, 'xrechnung-testsuite (CII)'],
    ['BR-FR-UBL.sch', `${FR}/UBL`, /\.xml$/i, 'FNFE-MPE examples (UBL)'],
    ['BR-FR-CII.sch', `${FR}/CII`, /\.xml$/i, 'FNFE-MPE examples (CII)'],
    ['BR-FR-CII.sch', `${FR}/FX`, /\.xml$/i, 'FNFE-MPE examples (Factur-X)'],
  ];
  for (const [sch, dir, re, label] of positive) {
    const schFile = path.join('schematron/national', sch);
    if (!fs.existsSync(dir) || !fs.existsSync(schFile)) continue;
    const compiled = compileFile(schFile);
    let pass = 0, fail = 0;
    const t0 = Date.now();
    const files = listXml(dir, re);
    for (const f of files) {
      const res = runSchematron(compiled, parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')));
      const bad = res.results.filter((x) => x.flag === 'fatal' || x.engineError);
      if (!bad.length && !res.errors.length) pass++;
      else {
        fail++;
        failures.push(`${label}/${path.relative(dir, f)}: ${[...new Set(bad.map((x) => x.id + (x.engineError ? ` (engine: ${x.message})` : '')))].join(', ')} ${res.errors.map((e) => e.message).join('; ')}`);
      }
    }
    console.log(`${sch} vs ${label}: ${pass} passed, ${fail} failed (${files.length} valid examples, ${Date.now() - t0} ms)`);
    grandPass += pass; grandFail += fail; extraSuites.push(label);
  }
}
const agreement = `${(100 * grandPass / Math.max(1, grandPass + grandFail)).toFixed(2)}%`;
console.log(`TOTAL: ${grandPass} passed, ${grandFail} failed, agreement ${agreement}`);
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/conformance.json', JSON.stringify({ passed: grandPass, failed: grandFail, total: grandPass + grandFail, agreement, suites: [...pairs.filter((_, i) => i % 2).map((d) => path.basename(d)), ...extraSuites], date: new Date().toISOString().slice(0, 10) }, null, 2));
if (failures.length) console.log((verbose ? failures : failures.slice(0, 40)).join('\n'));
process.exitCode = grandFail ? 1 : 0;
