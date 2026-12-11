// Tests for the national rule sets (XRechnung, NLCIUS, France CTC), their applicability,
// and the Schematron/XPath semantics they rely on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read, json } from './helpers.js';
import { parseXml } from '../src/core/xml.js';
import { evaluate } from '../src/xpath2/evaluator.js';
import { compileSchematron, runSchematron } from '../src/schematron/schematron.js';
import { RuleSetRegistry, validateXml } from '../src/validation/engine.js';
import { APPLIES, appliesFamily, partyCountries } from '../src/validation/applicability.js';
import { assembleSchematron } from '../tools/lib/sch-assemble.mjs';
import { expandXmute } from '../tools/lib/xmute.mjs';

const structure = json('data/ubl-structure.json');
const cii = json('data/cii-structure.json');
const registry = new RuleSetRegistry()
  .add({ id: 'cen', syntax: 'UBL', name: 'CEN UBL', text: read('schematron/cen/CEN-EN16931-UBL.sch') })
  .add({ id: 'cen-cii', syntax: 'CII', name: 'CEN CII', text: read('schematron/cen/CEN-EN16931-CII.sch') });
for (const [id, syntax, file] of [['xrechnung', 'UBL', 'XRechnung-UBL'], ['xrechnung-cii', 'CII', 'XRechnung-CII'], ['nlcius', 'UBL', 'NLCIUS-UBL'],
  ['nlcius-cii', 'CII', 'NLCIUS-CII'], ['fr-ctc', 'UBL', 'BR-FR-UBL'], ['fr-ctc-cii', 'CII', 'BR-FR-CII']]) {
  registry.add({ id, syntax, name: file, text: read(`schematron/national/${file}.sch`), appliesTo: APPLIES[appliesFamily(id)] });
}
const opts = { registry, structure, ciiStructure: cii };
const status = (r) => Object.fromEntries(r.layers.map((l) => [l.id, l.status]));

test('official national examples are valid and only their own national rule set runs', () => {
  const cases = {
    'XRechnung-01.01a-UBL.xml': 'xrechnung', 'XRechnung-01.01a-CII.xml': 'xrechnung-cii',
    'FR-UC1-EN16931-UBL.xml': 'fr-ctc', 'FR-UC1-EN16931-CII.xml': 'fr-ctc-cii',
  };
  for (const [f, set] of Object.entries(cases)) {
    const r = validateXml(read(`samples/national/${f}`), opts);
    assert.equal(r.counts.fatal, 0, `${f}: ${r.issues.filter((i) => i.flag === 'fatal').map((i) => i.id).join(', ')}`);
    assert.equal(r.engineErrors.length, 0, f);
    const st = status(r);
    assert.equal(st[set], 'passed', f);
    for (const other of ['xrechnung', 'nlcius', 'fr-ctc']) {
      const id = set.endsWith('-cii') ? `${other}-cii` : other;
      if (id !== set) assert.equal(st[id], 'skipped', `${f}: ${id}`);
    }
  }
});

test('national rule sets are skipped for plain EN 16931 invoices and the reason is reported', () => {
  const r = validateXml(read('samples/ubl-tc434-example1.xml'), opts);
  for (const id of ['xrechnung', 'nlcius', 'fr-ctc']) {
    const l = r.layers.find((x) => x.id === id);
    assert.equal(l.status, 'skipped');
    assert.match(l.error, /^skipped – /);
  }
  // autoSelect off: every enabled rule set runs
  const all = validateXml(read('samples/ubl-tc434-example1.xml'), { ...opts, autoSelect: false });
  assert.equal(status(all).xrechnung, 'failed');
});

test('applicability: BT-24 claims and French domestic invoices', () => {
  assert.equal(APPLIES.xrechnung('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0'), null);
  assert.equal(APPLIES.xrechnung('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0'), null);
  assert.equal(APPLIES.nlcius('urn:cen.eu:en16931:2017#compliant#urn:fdc:nen.nl:nlcius:v1.0'), null);
  assert.match(APPLIES.nlcius('urn:cen.eu:en16931:2017'), /does not claim/);
  assert.equal(APPLIES['fr-ctc']('urn:cen.eu:en16931:2017#conformant#urn.cpro.gouv.fr:1p0:extended-ctc-fr'), null);
  const fr = parseXml(read('samples/national/FR-UC1-EN16931-CII.xml'));
  assert.deepEqual(partyCountries(fr), { seller: 'FR', buyer: 'FR' });
  assert.equal(APPLIES['fr-ctc']('urn:cen.eu:en16931:2017', fr), null);
  const de = parseXml(read('samples/ubl-tc434-example1.xml'));
  assert.match(APPLIES['fr-ctc']('urn:cen.eu:en16931:2017', de), /not a French domestic invoice/);
  assert.equal(appliesFamily('cen'), null);
});

test('national rules report errors: XRechnung BR-DE-15, NLCIUS BR-NL-1, France BR-FR-03', () => {
  const de = read('samples/national/XRechnung-01.01a-UBL.xml').replace(/<cbc:BuyerReference>[^<]*<\/cbc:BuyerReference>/, '');
  assert.ok(validateXml(de, opts).issues.some((i) => i.id === 'BR-DE-15' && i.flag === 'fatal'));
  const nl = read('samples/ubl-tc434-example1.xml')
    .replace(/<cbc:CustomizationID>[^<]*</, '<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:nen.nl:nlcius:v1.0<')
    .replace(/(<cac:AccountingSupplierParty>[\s\S]*?<cbc:IdentificationCode>)[A-Z]{2}/, '$1NL');
  const rn = validateXml(nl, opts);
  assert.equal(status(rn).nlcius, 'failed');
  assert.ok(rn.issues.some((i) => i.id === 'BR-NL-1' && i.flag === 'fatal'));
  const fr = read('samples/national/FR-UC1-EN16931-UBL.xml').replace(/<cbc:IssueDate>[^<]*</, '<cbc:IssueDate>1999-01-01<');
  assert.ok(validateXml(fr, opts).issues.some((i) => i.id === 'BR-FR-03_BT-2'));
});

test('pattern-level lets are global and XSLT functions see global variables (XRechnung style)', () => {
  const sch = `<schema xmlns="http://purl.oclc.org/dsdl/schematron" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:f="urn:f" queryBinding="xslt2">
    <ns prefix="f" uri="urn:f"/>
    <xsl:function name="f:ok" as="xs:boolean" xmlns:xs="http://www.w3.org/2001/XMLSchema"><xsl:param name="v"/><xsl:sequence select="matches($v, $RE)"/></xsl:function>
    <pattern id="vars"><let name="RE" value="'^[0-9]+$'"/><let name="WANT" value="'42'"/></pattern>
    <pattern id="p"><rule context="/r"><assert id="A" test=". = $WANT">a</assert><assert id="B" test="f:ok(string(.))">b</assert></rule></pattern>
  </schema>`;
  const c = compileSchematron(parseXml(sch));
  assert.deepEqual(runSchematron(c, parseXml('<r>42</r>')).results.map((x) => x.id), []);
  const bad = runSchematron(c, parseXml('<r>4x</r>'));
  assert.deepEqual(bad.results.map((x) => x.id).sort(), ['A', 'B']);
  assert.equal(bad.errors.length, 0);
});

test('fn:string() with more than one item is XPTY0004 (as in Saxon)', () => {
  const doc = parseXml('<r><a>1</a><a>2</a></r>');
  assert.throws(() => evaluate('string(/r/a)', doc), /XPTY0004/);
  assert.equal(evaluate('string(/r/a[1])', doc)[0].v, '1');
  assert.equal(evaluate('string(/r/b)', doc)[0].v, '');
});

test('Schematron assembler inlines includes and drops excluded (CEN) files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sch-'));
  fs.mkdirSync(path.join(dir, 'CenPC434'));
  fs.writeFileSync(path.join(dir, 'main.sch'), '<schema xmlns="http://purl.oclc.org/dsdl/schematron"><include href="CenPC434/cen.sch"/><include href="nl.sch"/></schema>');
  fs.writeFileSync(path.join(dir, 'CenPC434/cen.sch'), '<pattern xmlns="http://purl.oclc.org/dsdl/schematron" id="cen"/>');
  fs.writeFileSync(path.join(dir, 'nl.sch'), '<pattern xmlns="http://purl.oclc.org/dsdl/schematron" id="nl"><rule context="/"><assert test="true()" id="X">x</assert></rule></pattern>');
  const r = assembleSchematron(path.join(dir, 'main.sch'), { exclude: /CenPC434\//, header: 'test' });
  assert.deepEqual(r.included, ['nl.sch']);
  assert.deepEqual(r.excluded, ['CenPC434/cen.sch']);
  assert.match(r.xml, /<pattern [^>]*id="nl"/);
  assert.doesNotMatch(r.xml, /id="cen"|<include/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('XML-Mutate runner expands identity, remove, empty and code (element and attribute)', () => {
  const v = expandXmute(`<r>
    <?xmute mutator="identity" id="i" schematron-valid="s:A"?>
    <?xmute mutator="remove" id="rm" schematron-invalid="s:A"?>
    <?xmute mutator="empty" id="e" attribute="x" schematron-invalid="s:B"?>
    <?xmute mutator="code" id="c" values="1, 2" schematron-invalid="s:A,s:B"?>
    <a x="y">v</a></r>`);
  assert.deepEqual(v.map((x) => x.id), ['i', 'rm', 'e', 'c#1', 'c#2']);
  const a = (k) => v[k].doc.getElementsByTagName('a')[0];
  assert.equal(a(0).textContent, 'v');
  assert.equal(a(1), undefined);
  assert.equal(a(2).getAttribute('x'), '');
  assert.equal(a(4).textContent, '2');
  assert.deepEqual(v[3].invalid, [{ set: 's', id: 'A' }, { set: 's', id: 'B' }]);
});
