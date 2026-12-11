// UBL 2.1 structural validation derived from the OASIS XSDs (data/ubl-structure.json).
// Browsers cannot run XML Schema validation natively, so this module checks the
// XSD content models that matter in practice: unknown elements, element order,
// minOccurs/maxOccurs, required attributes and the lexical form of the UBL
// unqualified data types (amounts, quantities, dates, indicators, numerics).
import { NS, nodePath, lineOf, childElements, directText, prefixedName } from '../core/xml.js';

const DEC = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
const DATE = /^\d{4}-\d{2}-\d{2}(Z|[+-]\d{2}:\d{2})?$/;
const TIME = /^\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

const CBC_TYPE_CHECKS = {
  AmountType: (v, el) => (!DEC.test(v.trim()) ? 'must be a decimal number' : !el.getAttribute('currencyID') ? 'requires the currencyID attribute' : null),
  QuantityType: (v) => (!DEC.test(v.trim()) ? 'must be a decimal number' : null),
  MeasureType: (v, el) => (!DEC.test(v.trim()) ? 'must be a decimal number' : !el.getAttribute('unitCode') ? 'requires the unitCode attribute' : null),
  NumericType: (v) => (!DEC.test(v.trim()) ? 'must be a decimal number' : null),
  PercentType: (v) => (!DEC.test(v.trim()) ? 'must be a decimal number' : null),
  RateType: (v) => (!DEC.test(v.trim()) ? 'must be a decimal number' : null),
  ValueType: (v) => (!DEC.test(v.trim()) ? 'must be a decimal number' : null),
  DateType: (v) => (!DATE.test(v.trim()) ? 'must be an xs:date (YYYY-MM-DD)' : null),
  TimeType: (v) => (!TIME.test(v.trim()) ? 'must be an xs:time (hh:mm:ss)' : null),
  IndicatorType: (v) => (!/^(true|false|1|0)$/.test(v.trim()) ? 'must be true or false' : null),
  BinaryObjectType: (v, el) => (!el.getAttribute('mimeCode') ? 'requires the mimeCode attribute' : null),
};

function cbcTypeFor(structure, name) {
  // e.g. "AmountType" or "LineExtensionAmountType" → data type suffix lookup
  // structure.cbc maps each basic component to its UDT base type, e.g. AmountType
  const t = structure.cbc[name];
  return t && CBC_TYPE_CHECKS[t] ? t : null;
}

function issue(el, id, message, flag = 'fatal') {
  return { layer: 'UBL-XSD', id, flag, message, location: nodePath(el), line: lineOf(el), node: el };
}

export function validateStructure(doc, structure) {
  const out = [];
  const root = doc.documentElement;
  const rootType = root.namespaceURI === NS.inv && root.localName === 'Invoice' ? structure.roots.Invoice
    : root.namespaceURI === NS.cn && root.localName === 'CreditNote' ? structure.roots.CreditNote : null;
  if (!rootType) {
    out.push(issue(root, 'XSD-ROOT', `Root element {${root.namespaceURI || ''}}${root.localName} is not a UBL 2.1 Invoice or CreditNote`));
    return out;
  }
  const checkEl = (el, typeName) => {
    const model = structure.types[typeName];
    if (!model) return;
    const kids = childElements(el);
    const index = new Map(model.map((m, i) => [m.n, i]));
    let lastPos = -1;
    const counts = new Map();
    for (const k of kids) {
      const name = prefixedName(k);
      if (k.namespaceURI !== NS.cac && k.namespaceURI !== NS.cbc && k.namespaceURI !== NS.ext) {
        out.push(issue(k, 'XSD-NAMESPACE', `Element ${k.nodeName} is in namespace "${k.namespaceURI || '(none)'}", which is not allowed inside ${prefixedName(el)}`));
        continue;
      }
      const pos = index.get(name);
      if (pos === undefined) {
        out.push(issue(k, 'XSD-UNEXPECTED', `Element ${name} is not allowed in ${prefixedName(el)} (${typeName})`));
        continue;
      }
      if (pos < lastPos) out.push(issue(k, 'XSD-ORDER', `Element ${name} is out of sequence in ${prefixedName(el)}; expected before ${model[lastPos].n}`));
      lastPos = Math.max(lastPos, pos);
      counts.set(name, (counts.get(name) || 0) + 1);
      if (k.namespaceURI === NS.cac) checkEl(k, structure.cac[name]);
      else if (k.namespaceURI === NS.cbc) {
        if (childElements(k).length) out.push(issue(k, 'XSD-CONTENT', `Basic component ${name} must not contain child elements`));
        const t = cbcTypeFor(structure, name);
        if (t) {
          // Only number, date, time, true/false and binary types are checked here. An empty value is invalid for
          // all of them except binary objects (an empty text or code is schema-valid; Peppol R008 reports those).
          const v = directText(k);
          const err = CBC_TYPE_CHECKS[t](v, k);
          if (err) out.push(issue(k, 'XSD-DATATYPE', v.trim() === '' ? `${name} is empty; it ${err} (${t})` : `${name} = "${v.trim().slice(0, 40)}" ${err} (${t})`));
        }
      }
    }
    for (const m of model) {
      const c = counts.get(m.n) || 0;
      if (c < m.min) out.push(issue(el, 'XSD-MISSING', `Required element ${m.n} is missing in ${prefixedName(el)}`));
      if (m.max !== -1 && c > m.max) out.push(issue(el, 'XSD-CARDINALITY', `Element ${m.n} occurs ${c} times in ${prefixedName(el)}; maximum is ${m.max}`));
    }
  };
  checkEl(root, rootType);
  return out;
}

/** Allowed child elements of an element path, for the UBL reference / generator. */
export function childrenOf(structure, typeName) {
  return structure.types[typeName] || [];
}

// ---------------------------------------------------------------------------
// UN/CEFACT CII D16B structure (data/cii-structure.json, from the CEN-distributed
// SCRDM subset XSD with uncoupled code lists). Generic content-model checker:
// sequences, choices, cardinality, unknown elements and attributes, fixed
// attribute values and the lexical form of decimal / boolean / date values.
const CII_NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
};
const CII_PREFIX = Object.fromEntries(Object.entries(CII_NS).map(([p, u]) => [u, p]));
const LEX = {
  decimal: (v) => DEC.test(v) || 'must be a decimal number',
  boolean: (v) => /^(true|false|1|0)$/.test(v) || 'must be true or false',
  date: (v) => DATE.test(v) || 'must be an xs:date (YYYY-MM-DD)',
  base64Binary: (v) => /^[A-Za-z0-9+/=\s]*$/.test(v) || 'must be base64 data',
};
const SKIP_ATTR_NS = new Set(['http://www.w3.org/2000/xmlns/', 'http://www.w3.org/2001/XMLSchema-instance', 'http://www.w3.org/XML/1998/namespace']);

function ciiIssue(el, id, message) {
  return { layer: 'CII-XSD', id, flag: 'fatal', message, location: nodePath(el), line: lineOf(el), node: el };
}
const qn = (el) => `${CII_PREFIX[el.namespaceURI] || el.namespaceURI || ''}:${el.localName}`;

export function validateCiiStructure(doc, cii) {
  const out = [];
  const root = doc.documentElement;
  if (qn(root) !== cii.root.n) {
    out.push(ciiIssue(root, 'XSD-ROOT', `Root element ${root.nodeName} is not rsm:CrossIndustryInvoice`));
    return out;
  }
  const check = (el, typeName) => {
    const m = cii.types[typeName];
    if (!m) return;
    const kids = childElements(el);
    if (m.k === 'leaf') {
      for (const a of Array.from(el.attributes || [])) {
        if (SKIP_ATTR_NS.has(a.namespaceURI) || a.name.startsWith('xmlns')) continue;
        const def = m.a[a.localName || a.name];
        if (!def || a.namespaceURI) out.push(ciiIssue(el, 'XSD-ATTRIBUTE', `Attribute ${a.name} is not allowed on ${qn(el)}`));
        else if (def.fixed !== undefined && a.value !== def.fixed) out.push(ciiIssue(el, 'XSD-FIXED', `Attribute ${a.name} of ${qn(el)} must be "${def.fixed}", found "${a.value}"`));
      }
      for (const [n, def] of Object.entries(m.a)) if (def.req && !el.hasAttribute(n)) out.push(ciiIssue(el, 'XSD-MISSING', `Required attribute ${n} is missing on ${qn(el)}`));
      if (kids.length) { out.push(ciiIssue(kids[0], 'XSD-CONTENT', `${qn(el)} must not contain child elements`)); return; }
      const lex = LEX[m.b];
      const v = directText(el).trim();
      const r = lex ? lex(v) : true;
      if (r !== true) out.push(ciiIssue(el, 'XSD-DATATYPE', `${qn(el)} = "${v.slice(0, 40)}" ${r}`));
      return;
    }
    for (const a of Array.from(el.attributes || [])) {
      if (SKIP_ATTR_NS.has(a.namespaceURI) || a.name.startsWith('xmlns')) continue;
      out.push(ciiIssue(el, 'XSD-ATTRIBUTE', `Attribute ${a.name} is not allowed on ${qn(el)}`));
    }
    const nonWs = Array.from(el.childNodes).some((c) => (c.nodeType === 3 || c.nodeType === 4) && c.nodeValue.trim());
    if (nonWs) out.push(ciiIssue(el, 'XSD-CONTENT', `${qn(el)} must not contain text, only child elements`));
    const index = new Map(m.c.map((c, i) => [c.n, i]));
    const counts = new Map();
    let lastPos = -1;
    for (const k of kids) {
      const name = qn(k);
      const pos = index.get(name);
      if (pos === undefined) {
        out.push(ciiIssue(k, 'XSD-UNEXPECTED', `Element ${k.nodeName} is not allowed in ${qn(el)}`));
        continue;
      }
      if (m.k === 'seq' && pos < lastPos) out.push(ciiIssue(k, 'XSD-ORDER', `Element ${name} is out of sequence in ${qn(el)}; expected before ${m.c[lastPos].n}`));
      lastPos = Math.max(lastPos, pos);
      counts.set(name, (counts.get(name) || 0) + 1);
      check(k, m.c[pos].t);
    }
    if (m.k === 'choice') {
      const used = [...counts.keys()];
      if (used.length === 0) out.push(ciiIssue(el, 'XSD-MISSING', `${qn(el)} requires one of ${m.c.map((c) => c.n).join(', ')}`));
      if (used.length > 1) out.push(ciiIssue(el, 'XSD-CARDINALITY', `${qn(el)} allows only one of ${used.join(', ')}`));
      for (const c of m.c) { const n = counts.get(c.n) || 0; if (c.max !== -1 && n > c.max) out.push(ciiIssue(el, 'XSD-CARDINALITY', `Element ${c.n} occurs ${n} times in ${qn(el)}; maximum is ${c.max}`)); }
      return;
    }
    for (const c of m.c) {
      const n = counts.get(c.n) || 0;
      if (n < c.min) out.push(ciiIssue(el, 'XSD-MISSING', `Required element ${c.n} is missing in ${qn(el)}`));
      if (c.max !== -1 && n > c.max) out.push(ciiIssue(el, 'XSD-CARDINALITY', `Element ${c.n} occurs ${n} times in ${qn(el)}; maximum is ${c.max}`));
    }
  };
  check(root, cii.root.t);
  return out;
}
