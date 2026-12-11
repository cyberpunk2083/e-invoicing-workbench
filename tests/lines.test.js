// Line numbers of findings must point at the element in the text the user sees (the original file).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { read, ROOT } from './helpers.js';
import { parseXml, unwrapSbdh, lineOf, lineRangeOf } from '../src/core/xml.js';

/** Elements whose reported line does not contain their start tag. */
function wrongLines(text, doc) {
  const lines = text.split('\n');
  const bad = [];
  const walk = (el) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      const ln = lineOf(c);
      if (!(lines[(ln || 0) - 1] || '').includes(`<${c.nodeName}`)) bad.push(`${c.nodeName} → line ${ln}`);
      // the element ends on the line of its end tag, or of the "/>" of an empty-element tag
      const r = lineRangeOf(c);
      const endText = lines[(r?.end || 0) - 1] || '';
      if (!r || r.end < r.start || !(endText.includes(`</${c.nodeName}`) || (!c.hasChildNodes() && endText.includes('/>')))) bad.push(`${c.nodeName} ends → line ${r?.end}`);
      walk(c);
    }
  };
  walk(doc);
  return bad;
}

const sbdh = (payload) => `<?xml version="1.0" encoding="UTF-8"?>
<StandardBusinessDocument xmlns="http://www.unece.org/cefact/namespaces/StandardBusinessDocumentHeader">
  <StandardBusinessDocumentHeader>
    <HeaderVersion>1.0</HeaderVersion>
    <Sender><Identifier Authority="iso6523-actorid-upis">0088:7315458756324</Identifier></Sender>
    <Receiver><Identifier Authority="iso6523-actorid-upis">0088:4598375937</Identifier></Receiver>
    <DocumentIdentification>
      <Standard>urn:oasis:names:specification:ubl:schema:xsd:Invoice-2</Standard>
      <TypeVersion>2.1</TypeVersion>
      <InstanceIdentifier>123</InstanceIdentifier>
      <Type>Invoice</Type>
    </DocumentIdentification>
  </StandardBusinessDocumentHeader>
${payload.replace(/^<\?xml[^>]*\?>\s*/, '')}
</StandardBusinessDocument>
`;

test('every element of every sample reports the line of its start tag', () => {
  const files = [
    ...fs.readdirSync(`${ROOT}/samples`).filter((f) => f.endsWith('.xml')).map((f) => `samples/${f}`),
    ...fs.readdirSync(`${ROOT}/samples/cii`).filter((f) => f.endsWith('.xml')).map((f) => `samples/cii/${f}`),
    ...fs.readdirSync(`${ROOT}/samples/national`).map((f) => `samples/national/${f}`),
  ];
  for (const f of files) {
    const text = read(f).replace(/^﻿/, '');
    assert.deepEqual(wrongLines(text, parseXml(text)).slice(0, 3), [], f);
  }
});

test('SBDH-wrapped invoices keep the line numbers of the original file', () => {
  for (const f of ['samples/ubl-tc434-example1.xml', 'samples/cii/CII_example1.xml']) {
    const text = sbdh(read(f));
    const doc = unwrapSbdh(parseXml(text));
    assert.notEqual(doc.documentElement.localName, 'StandardBusinessDocument');
    assert.deepEqual(wrongLines(text, doc).slice(0, 3), [], f);
  }
});

// All XML files of the official test suites (downloaded by npm run fetch-sources; CI always has them):
// as-is, wrapped in an SBDH envelope, and with CRLF line endings.
const vendorFiles = (() => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.xml$/i.test(e.name) ? [`${d}/${e.name}`] : []));
  return fs.existsSync(`${ROOT}/vendor`) ? walk(`${ROOT}/vendor`) : [];
})();
test('line numbers are right in every official test file (plain, SBDH-wrapped, CRLF)', { skip: !vendorFiles.length && 'vendor/ not fetched' }, () => {
  let files = 0;
  for (const f of vendorFiles) {
    const text = fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
    let doc; try { doc = parseXml(text); } catch { continue; }
    files++;
    assert.deepEqual(wrongLines(text, doc).slice(0, 3), [], f);
    const crlf = text.replace(/\r?\n/g, '\r\n');
    assert.deepEqual(wrongLines(crlf.replace(/\r/g, ''), parseXml(crlf)).slice(0, 3), [], `${f} (CRLF)`);
    if (/^(Invoice|CreditNote|CrossIndustryInvoice)$/.test(doc.documentElement.localName)) {
      const w = sbdh(text);
      assert.deepEqual(wrongLines(w, unwrapSbdh(parseXml(w))).slice(0, 3), [], `${f} (SBDH)`);
    }
  }
  assert.ok(files > 1000, `only ${files} files checked`);
});

test('comments, CDATA, processing instructions and multi-line tags do not shift line numbers', () => {
  const text = `<?xml version="1.0"?>
<!-- <a> in a comment
-->
<r a="x > y">
  <?pi <b> ?>
  <c><![CDATA[<d>
  </d>]]></c>
  <e
    f="1"/>
  <g>&lt;h&gt;</g>
</r>`;
  assert.deepEqual(wrongLines(text, parseXml(text)), []);
  const doc = parseXml(text);
  assert.equal(lineOf(doc.getElementsByTagName('e')[0]), 8);
  assert.equal(lineOf(doc.getElementsByTagName('g')[0]), 10);
  assert.deepEqual(lineRangeOf(doc.documentElement), { start: 4, end: 11 });
  assert.deepEqual(lineRangeOf(doc.getElementsByTagName('c')[0]), { start: 6, end: 7 });
  assert.deepEqual(lineRangeOf(doc.getElementsByTagName('e')[0]), { start: 8, end: 9 });
});
