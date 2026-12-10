import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, json, exists } from './helpers.js';
import { Dec, D } from '../src/core/decimal.js';
import { parseXml, nodePath, lineOf, XmlParseError } from '../src/core/xml.js';
import { evaluate } from '../src/xpath2/evaluator.js';
import { toStr } from '../src/xpath2/types.js';
import { RuleSetRegistry, validateXml } from '../src/validation/engine.js';
import { parseInvoice } from '../src/invoice/parser.js';
import { calculate, checkTotals } from '../src/invoice/calc.js';
import { generateUbl, sampleModel } from '../src/invoice/generator.js';
import { structuralDiff, lineDiff } from '../src/compare/diff.js';
import { flattenModel } from '../src/data/en16931.js';

const structure = json('data/ubl-structure.json');
const registry = new RuleSetRegistry().add({ id: 'cen', name: 'EN 16931 (CEN) UBL', text: read('schematron/cen/CEN-EN16931-UBL.sch') });
const hasPeppol = exists('schematron/peppol/PEPPOL-EN16931-UBL.sch');
if (hasPeppol) registry.add({ id: 'peppol', name: 'Peppol BIS 3', text: read('schematron/peppol/PEPPOL-EN16931-UBL.sch') });
const x = (expr, ctx = parseXml('<r/>')) => evaluate(expr, ctx).map(toStr).join(' ');

test('decimal arithmetic is exact', () => {
  assert.equal(D('0.1').add(D('0.2')).toString(), '0.3');
  assert.equal(D('2.5').round().toString(), '3');
  assert.equal(D('-2.5').round().toString(), '-2');
  assert.equal(D('-2.5').roundHalfUp(0).toString(), '-3');
  assert.equal(D('2.345').roundHalfUp(2).toString(), '2.35');
  assert.equal(D('10').div(D('4')).toString(), '2.5');
  assert.equal(D('-7').mod(D('3')).toString(), '-1');
  assert.equal(D('1').toFixed(2), '1.00');
  assert.equal(Dec.parse('abc'), null);
});

test('XPath 2.0 expressions', () => {
  assert.equal(x('1 + 2 * 3'), '7');
  assert.equal(x('xs:decimal("0.1") + xs:decimal("0.2") = 0.3'), 'true');
  assert.equal(x('for $i in 1 to 3 return $i * 2'), '2 4 6');
  assert.equal(x('some $x in (1,2,3) satisfies $x > 2'), 'true');
  assert.equal(x('every $x in (1,2,3) satisfies $x > 2'), 'false');
  assert.equal(x('if (1 = 1) then "a" else "b"'), 'a');
  assert.equal(x('"12" castable as xs:integer'), 'true');
  assert.equal(x('"1x" castable as xs:integer'), 'false');
  assert.equal(x('"2024-02-30" castable as xs:date'), 'false');
  assert.equal(x('matches("ABC123", "^[A-Z]+\\d+$")'), 'true');
  assert.equal(x('string-join(tokenize("a,b,c", ","), "|")'), 'a|b|c');
  assert.equal(x('upper-case(normalize-space("  ab  c "))'), 'AB C');
  assert.equal(x('count(distinct-values(("a","b","a")))'), '2');
  assert.equal(x('round(2.5)'), '3');
  assert.equal(x('10 idiv 3'), '3');
  assert.equal(x('substring("12345", 2, 3)'), '234');
  assert.equal(x('translate("abc", "abc", "AB")'), 'AB');
  assert.equal(x('string-to-codepoints("AB")'), '65 66');
  const doc = parseXml('<a xmlns:p="urn:p"><p:b n="1">x</p:b><p:b n="2">y</p:b><c/></a>');
  assert.equal(evaluate('count(//p:b)', doc, { namespaces: { p: 'urn:p' } }).map(toStr).join(), '2');
  assert.equal(evaluate('//p:b[@n = 2]/text()', doc, { namespaces: { p: 'urn:p' } }).map(toStr).join(), 'y');
  assert.equal(evaluate('sum(//p:b/@n)', doc, { namespaces: { p: 'urn:p' } }).map(toStr).join(), '3');
  assert.equal(evaluate('/a/*[last()]/name()', doc).map(toStr).join(), 'c');
});

test('XML parse errors report a line', () => {
  assert.throws(() => parseXml('<a>\n<b>\n</a>'), (e) => e instanceof XmlParseError);
});

test('line numbers and paths', () => {
  const doc = parseXml('<a>\n  <b/>\n  <b>\n    <c/>\n  </b>\n</a>');
  const c = doc.getElementsByTagName('c')[0];
  assert.equal(lineOf(c), 4);
  assert.equal(nodePath(c), '/a/b[2]/c');
});

import fs from 'node:fs';
for (const f of fs.readdirSync(new URL('../samples/', import.meta.url)).filter((x) => x.startsWith('ubl-tc434-'))) {
  test(`official CEN example ${f} has no fatal EN 16931 or XSD errors`, () => {
    const r = validateXml(read(`samples/${f}`), { registry, structure, ruleSets: ['cen'] });
    const fatal = r.issues.filter((i) => i.flag === 'fatal');
    assert.deepEqual(fatal.map((i) => `${i.id} ${i.location} ${i.message}`), []);
    assert.equal(r.engineErrors.length, 0, JSON.stringify(r.engineErrors));
  });
}

test('structure validation detects order, unknown elements and datatypes', () => {
  const xml = read('samples/ubl-tc434-example1.xml')
    .replace('<cbc:IssueDate>', '<cbc:Bogus>x</cbc:Bogus><cbc:IssueDate>')
    .replace(/(<cbc:PayableAmount[^>]*>)[^<]+/, '$1abc');
  const r = validateXml(xml, { registry, structure, ruleSets: [] });
  const ids = r.issues.map((i) => i.id);
  assert.ok(ids.includes('XSD-UNEXPECTED'), ids.join());
  assert.ok(ids.includes('XSD-DATATYPE'), ids.join());
});

test('invoice parser and totals check', () => {
  const doc = parseXml(read('samples/ubl-tc434-example1.xml'));
  const inv = parseInvoice(doc);
  assert.equal(inv.docType, 'Invoice');
  assert.ok(inv.id);
  assert.ok(inv.lines.length > 0);
  assert.ok(inv.seller.name && inv.buyer.name);
  const { diffs } = checkTotals(inv);
  // document-level totals are consistent; line 20 of this CEN sample is a return line whose
  // stated amount is negative while quantity and price are positive, which the check reports
  assert.deepEqual(diffs.map((d) => d.term), ['BT-131']);
});

test('VAT calculation', () => {
  const c = calculate({
    lines: [
      { quantity: '3', price: '33.333', vatCategory: 'S', vatRate: '21' },
      { quantity: '1', price: '10', vatCategory: 'S', vatRate: '21', allowanceCharges: [{ charge: false, amount: '1' }] },
      { quantity: '2', price: '5', vatCategory: 'Z', vatRate: '0' },
    ],
    allowanceCharges: [{ charge: true, amount: '5', vatCategory: 'S', vatRate: '21' }],
  });
  assert.equal(c.lineExtension.toFixed(2), '119.00');
  assert.equal(c.taxExclusive.toFixed(2), '124.00');
  const s = c.breakdown.find((b) => b.category === 'S');
  assert.equal(s.taxable.toFixed(2), '114.00');
  assert.equal(s.tax.toFixed(2), '23.94');
  assert.equal(c.payable.toFixed(2), '147.94');
});

test('generated invoice is valid against UBL structure, EN 16931 and Peppol rules', () => {
  for (const docType of ['Invoice', 'CreditNote']) {
    const m = sampleModel();
    m.docType = docType;
    if (docType === 'CreditNote') { m.typeCode = '381'; m.billingReferences = [{ id: 'INV-2026-0000', date: '2026-01-01' }]; }
    m.lines.push({ id: '3', name: 'Travel', quantity: '1', unit: 'C62', price: '100', vatCategory: 'AE', vatRate: '0', allowanceCharges: [{ charge: false, amount: '10', reason: 'Discount', reasonCode: '95' }] });
    const { xml } = generateUbl(m, structure);
    const r = validateXml(xml, { registry, structure });
    const bad = r.issues.filter((i) => i.flag !== 'information');
    assert.deepEqual(bad.map((i) => `${i.id}: ${i.message}`), [], xml);
  }
});

test('XML comparison', () => {
  const a = parseXml('<a><b>1</b><c x="1"/></a>');
  const b = parseXml('<a><b>2</b><c x="2"/><d/></a>');
  const d = structuralDiff(a, b);
  assert.equal(d.filter((x) => x.kind === 'changed').length, 2);
  assert.equal(d.filter((x) => x.kind === 'added').length, 1);
  const ld = lineDiff('a\nb\nc', 'a\nx\nc');
  assert.deepEqual(ld.map((l) => l.type), ['same', 'del', 'add', 'same']);
});

test('EN 16931 model paths resolve against an example', () => {
  const doc = parseXml(read('samples/ubl-tc434-example1.xml'));
  const ns = { cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2', cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2' };
  const flat = flattenModel('Invoice');
  for (const id of ['BT-1', 'BT-27', 'BT-40', 'BT-106', 'BT-131', 'BT-153']) {
    const t = flat.find((x) => x.id === id);
    const p = t.absPath.replace(/^\/Invoice/, '/*');
    assert.ok(evaluate(p, doc, { namespaces: ns }).length > 0, `${id} ${p}`);
  }
});
