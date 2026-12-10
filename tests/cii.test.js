// Tests for CII support, batch validation, the ZIP reader and XPath error semantics.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { read, json, exists, ROOT } from './helpers.js';
import { parseXml, serialize } from '../src/core/xml.js';
import { evaluate } from '../src/xpath2/evaluator.js';
import { RuleSetRegistry, validateXml, customizationOf } from '../src/validation/engine.js';
import { validateCiiStructure } from '../src/validation/structure.js';
import { parseCiiInvoice, ciiDate } from '../src/invoice/cii-parser.js';
import { checkTotals } from '../src/invoice/calc.js';
import { generateUbl, modelFromInvoice } from '../src/invoice/generator.js';
import { listZip, isZip } from '../src/core/zip.js';
import { expandInputs, validateOne, ruleStats, summaryCsv, findingsCsv } from '../src/validation/batch.js';

const structure = json('data/ubl-structure.json');
const cii = json('data/cii-structure.json');
const registry = new RuleSetRegistry()
  .add({ id: 'cen', syntax: 'UBL', name: 'CEN UBL', text: read('schematron/cen/CEN-EN16931-UBL.sch') })
  .add({ id: 'cen-cii', syntax: 'CII', name: 'CEN CII', text: read('schematron/cen/CEN-EN16931-CII.sch') });
if (exists('schematron/peppol/PEPPOL-EN16931-CII.sch')) {
  registry.add({ id: 'peppol-cii', syntax: 'CII', name: 'Peppol CII', text: read('schematron/peppol/PEPPOL-EN16931-CII.sch'), appliesTo: (c) => /peppol\.eu|urn:peppol:/i.test(c) });
}
const opts = { registry, structure, ciiStructure: cii };
const ciiFiles = fs.readdirSync(`${ROOT}/samples/cii`).filter((f) => f.endsWith('.xml'));

test('all official CII examples pass the CII schema structure and the CEN CII rules', () => {
  assert.ok(ciiFiles.length >= 10);
  for (const f of ciiFiles) {
    const r = validateXml(read(`samples/cii/${f}`), opts);
    assert.equal(r.documentType.syntax, 'CII', f);
    assert.deepEqual(r.layers.map((l) => l.id).slice(0, 3), ['XML', 'CII-XSD', 'cen-cii'], f);
    assert.equal(r.counts.fatal, 0, `${f}: ${r.issues.map((i) => i.id).join(', ')}`);
    assert.equal(r.engineErrors.length, 0, f);
  }
});

test('UBL rule sets do not run on CII and vice versa', () => {
  const r = validateXml(read('samples/cii/CII_example1.xml'), opts);
  assert.ok(!r.layers.some((l) => l.id === 'cen'));
  const u = validateXml(read('samples/ubl-tc434-example1.xml'), opts);
  assert.ok(!u.layers.some((l) => l.id === 'cen-cii' || l.id === 'CII-XSD'));
  assert.ok(u.layers.some((l) => l.id === 'UBL-XSD'));
});

test('CII structure check finds missing, unexpected, misordered, fixed-attribute and datatype errors', () => {
  const doc = parseXml(read('samples/cii/CII_example5.xml'));
  const R = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100';
  const hdr = doc.getElementsByTagNameNS('urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100', 'ExchangedDocument')[0];
  const id = hdr.getElementsByTagNameNS(R, 'ID')[0];
  const typeCode = hdr.getElementsByTagNameNS(R, 'TypeCode')[0];
  hdr.removeChild(id);                                   // XSD-MISSING
  hdr.insertBefore(doc.createElementNS(R, 'ram:Bogus'), typeCode); // XSD-UNEXPECTED
  typeCode.setAttribute('listID', '9999');               // XSD-FIXED (fixed="1001")
  const amount = doc.getElementsByTagNameNS(R, 'LineTotalAmount')[0];
  amount.textContent = '12,50';                          // XSD-DATATYPE
  const ids = validateCiiStructure(doc, cii).map((i) => i.id);
  for (const want of ['XSD-MISSING', 'XSD-UNEXPECTED', 'XSD-FIXED', 'XSD-DATATYPE']) assert.ok(ids.includes(want), `${want} in ${ids}`);
  // and the CEN rules see the missing invoice number
  const r = validateXml(serialize(doc), opts);
  assert.ok(r.issues.some((i) => i.id === 'BR-02'));
});

test('CII parser reads the business model', () => {
  const inv = parseCiiInvoice(parseXml(read('samples/cii/CII_example5.xml')));
  assert.equal(inv.syntax, 'CII');
  assert.equal(inv.id, 'TOSL110');
  assert.equal(inv.issueDate, '2013-04-10');
  assert.equal(inv.currency, 'DKK');
  assert.equal(inv.seller.name, 'SellerCompany');
  assert.equal(inv.buyer.name, 'Buyercompany ltd');
  assert.equal(inv.lines.length, 3);
  assert.equal(inv.totals.payable, '2337.5');
  assert.ok(inv.vatBreakdown.length >= 2);
  assert.equal(checkTotals(inv).diffs.length, 0);
  assert.equal(ciiDate('20130410'), '2013-04-10');
  assert.equal(customizationOf(parseXml(read('samples/cii/CII_example5.xml'))), 'urn:cen.eu:en16931:2017');
});

test('CII invoices convert to UBL that passes all UBL layers', () => {
  for (const f of ['CII_example4.xml', 'CII_example5.xml', 'CII_example7.xml']) {
    const inv = parseCiiInvoice(parseXml(read(`samples/cii/${f}`)));
    const { xml } = generateUbl(modelFromInvoice(inv), structure);
    const r = validateXml(xml, opts);
    assert.equal(r.documentType.syntax, 'UBL');
    assert.equal(r.counts.fatal, 0, `${f}: ${r.issues.filter((i) => i.flag === 'fatal').map((i) => `${i.id} ${i.message}`).join(' | ')}`);
  }
});

test('XPath: untyped value compared with a number raises FORG0001 like Saxon', () => {
  const d = parseXml('<r><a>X</a><b>2</b></r>');
  assert.throws(() => evaluate('/r/a > 1', d), /FORG0001/);
  assert.equal(evaluate('/r/b > 1', d)[0], true);
  assert.throws(() => evaluate('/r/a + 1', d), /FORG0001/);
});

test('Schematron: an error in a rule context predicate means "no match" (XSLT 2.0 5.5.3)', () => {
  const sch = `<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2"><pattern>
    <rule context="//item[@v = 1]"><assert id="T1" test="false()">numeric item</assert></rule>
  </pattern></schema>`;
  const reg = new RuleSetRegistry().add({ id: 't', name: 't', text: sch });
  const r = validateXml('<items><item v="1"/><item v="X"/><item v="1"/></items>', { registry: reg });
  // UBL/CII only: so call the compiled rule set directly
  const compiled = reg.compile('t');
  return import('../src/schematron/schematron.js').then(({ runSchematron }) => {
    const out = runSchematron(compiled, parseXml('<items><item v="1"/><item v="X"/><item v="1"/></items>'));
    assert.equal(out.errors.length, 0);
    assert.equal(out.results.filter((x) => x.id === 'T1').length, 2);
    assert.ok(r.issues.some((i) => i.id === 'DOC-TYPE'));
  });
});

// ---- ZIP and batch ----
function makeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const { name, text, store } of entries) {
    const data = Buffer.from(text, 'utf8');
    const comp = store ? data : zlib.deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x800, 8); cen.writeUInt16LE(store ? 0 : 8, 10);
    cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, comp);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

test('ZIP reader extracts stored and deflated entries', async () => {
  const zip = makeZip([{ name: 'a/one.xml', text: '<a>1</a>' }, { name: 'two.xml', text: '<b>ü</b>', store: true }, { name: 'readme.txt', text: 'x' }]);
  assert.ok(isZip(zip));
  const entries = listZip(zip);
  assert.deepEqual(entries.map((e) => e.name), ['a/one.xml', 'two.xml', 'readme.txt']);
  assert.equal(new TextDecoder().decode(await entries[0].read()), '<a>1</a>');
  assert.equal(new TextDecoder().decode(await entries[1].read()), '<b>ü</b>');
});

test('batch validation over files and a ZIP archive', async () => {
  const zip = makeZip([{ name: 'cii.xml', text: read('samples/cii/CII_example1.xml') }, { name: 'bad.xml', text: '<Invoice><x>' }]);
  const docs = await expandInputs([
    { name: 'ubl.xml', bytes: new TextEncoder().encode(read('samples/ubl-tc434-example2.xml')) },
    { name: 'invoices.zip', bytes: zip },
  ]);
  assert.deepEqual(docs.map((d) => d.name), ['ubl.xml', 'invoices.zip/cii.xml', 'invoices.zip/bad.xml']);
  const rows = docs.map((d) => validateOne(d, opts));
  assert.deepEqual(rows.map((r) => r.status), ['valid', 'valid', 'malformed']);
  assert.equal(rows[1].id, '12115118');
  assert.equal(rows[1].currency, 'EUR');
  assert.ok(ruleStats(rows).some((s) => s.id === 'XML-WELLFORMED' && s.files === 1));
  assert.equal(summaryCsv(rows).split('\r\n').length, 4);
  assert.ok(findingsCsv(rows).includes('XML-WELLFORMED'));
});
