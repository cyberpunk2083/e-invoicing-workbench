// Empty values: invalid for numbers, dates and true/false (as in XML Schema), valid for text, in UBL and CII alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, json } from './helpers.js';
import { parseXml } from '../src/core/xml.js';
import { validateStructure, validateCiiStructure } from '../src/validation/structure.js';

const structure = json('data/ubl-structure.json');
const cii = json('data/cii-structure.json');
const ubl = read('samples/ubl-tc434-example1.xml');
const datatype = (issues) => issues.filter((i) => i.id === 'XSD-DATATYPE').map((i) => i.message);

test('UBL: empty amount, percent and date are schema errors', () => {
  const cases = [
    [ubl.replace(/(<cac:TaxSubtotal>[\s\S]*?<cbc:TaxAmount[^>]*>)[^<]*(<)/, '$1$2'), /cbc:TaxAmount is empty; it must be a decimal number/],
    [ubl.replace(/(<cac:TaxSubtotal>[\s\S]*?)<cbc:TaxAmount([^>]*)>[^<]*<\/cbc:TaxAmount>/, '$1<cbc:TaxAmount$2/>'), /cbc:TaxAmount is empty/],
    [ubl.replace(/(<cac:TaxSubtotal>[\s\S]*?<cbc:Percent>)[^<]*(<)/, '$1$2'), /cbc:Percent is empty/],
    [ubl.replace(/(<cbc:IssueDate>)[^<]*(<)/, '$1$2'), /cbc:IssueDate is empty; it must be an xs:date/],
  ];
  for (const [text, want] of cases) assert.ok(datatype(validateStructure(parseXml(text), structure)).some((m) => want.test(m)), String(want));
});

test('UBL: an empty text element is not a schema error (Peppol R008 reports it)', () => {
  const text = ubl.replace(/(<cac:PartyName>\s*<cbc:Name>)[^<]*(<)/, '$1$2');
  assert.deepEqual(datatype(validateStructure(parseXml(text), structure)), []);
});

test('the official examples have no data-type findings', () => {
  for (const f of ['samples/ubl-tc434-example1.xml', 'samples/ubl-tc434-example2.xml', 'samples/national/XRechnung-01.01a-UBL.xml']) {
    assert.deepEqual(datatype(validateStructure(parseXml(read(f)), structure)), [], f);
  }
});

test('CII: an empty amount is a schema error too', () => {
  const text = read('samples/cii/CII_example1.xml').replace(/(<ram:TaxBasisTotalAmount[^>]*>)[^<]*(<)/, '$1$2');
  assert.ok(datatype(validateCiiStructure(parseXml(text), cii)).length > 0);
});
