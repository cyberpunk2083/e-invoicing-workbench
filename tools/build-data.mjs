// Generates compact JSON reference data from the official artefacts in
// schemas/ (OASIS UBL 2.1 XSD) and schematron/cen/ (EN 16931 code lists).
// Output: data/ubl-structure.json, data/codelists-cen.json
import fs from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';

const XSD = 'http://www.w3.org/2001/XMLSchema';
const CCTS = 'urn:un:unece:uncefact:documentation:2';
const parse = (f) => new DOMParser().parseFromString(fs.readFileSync(f, 'utf8'), 'application/xml');
const els = (n, ns, ln) => Array.from(n.getElementsByTagNameNS(ns, ln));
const kidEls = (n) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);

function ccts(node, name) {
  const ann = kidEls(node).find((c) => c.localName === 'annotation');
  if (!ann) return '';
  const e = ann.getElementsByTagNameNS(CCTS, name)[0];
  return e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
}

const types = {};      // TypeName -> [{n, min, max, d}]
const elementType = {}; // 'cac:Party' -> 'PartyType'
const cbcType = {};     // 'cbc:ID' -> 'IdentifierType'
const typeDocs = {};
const udtBase = {};     // 'LineExtensionAmountType' -> 'AmountType'

function readSchema(file, prefix) {
  const doc = parse(file);
  const schema = doc.documentElement;
  for (const e of kidEls(schema).filter((x) => x.localName === 'element')) {
    const name = e.getAttribute('name');
    const type = e.getAttribute('type');
    if (prefix === 'cbc') cbcType[`cbc:${name}`] = type.replace(/^.*:/, '');
    else if (prefix === 'cac') elementType[`cac:${name}`] = type;
    else elementType[name] = type;
  }
  for (const ct of kidEls(schema).filter((x) => x.localName === 'complexType')) {
    const tn = ct.getAttribute('name');
    if (prefix === 'cbc') {
      const ext = els(ct, XSD, 'extension')[0];
      if (ext) udtBase[tn] = ext.getAttribute('base').replace(/^.*:/, '');
      continue;
    }
    const seq = els(ct, XSD, 'sequence')[0];
    if (!seq) continue;
    typeDocs[tn] = ccts(ct, 'Definition');
    types[tn] = kidEls(seq).filter((x) => x.localName === 'element').map((x) => {
      const ref = x.getAttribute('ref');
      const max = x.getAttribute('maxOccurs') || '1';
      return {
        n: ref.startsWith('cbc:') || ref.startsWith('cac:') || ref.startsWith('ext:') ? ref : `cac:${ref}`,
        min: +(x.getAttribute('minOccurs') || 1),
        max: max === 'unbounded' ? -1 : +max,
        d: ccts(x, 'Definition'),
      };
    });
  }
}

readSchema('schemas/UBL-CommonAggregateComponents-2.1.xsd', 'cac');
readSchema('schemas/UBL-CommonBasicComponents-2.1.xsd', 'cbc');
readSchema('schemas/UBL-Invoice-2.1.xsd', 'inv');
readSchema('schemas/UBL-CreditNote-2.1.xsd', 'cn');

// Keep only types reachable from the two root documents.
const reach = new Set();
const visit = (tn) => {
  if (!tn || reach.has(tn) || !types[tn]) return;
  reach.add(tn);
  for (const c of types[tn]) if (c.n.startsWith('cac:')) visit(elementType[c.n]);
};
visit('InvoiceType');
visit('CreditNoteType');
const outTypes = {};
for (const t of reach) outTypes[t] = types[t];
for (const k of Object.keys(cbcType)) cbcType[k] = udtBase[cbcType[k]] || cbcType[k];
const usedCac = {};
for (const [k, v] of Object.entries(elementType)) if (reach.has(v) && k.startsWith('cac:')) usedCac[k] = v;
const docs = {};
for (const t of reach) docs[t] = typeDocs[t];

fs.mkdirSync('data', { recursive: true });
const structure = { version: 'UBL 2.1 (OASIS, 2013-11-04)', roots: { Invoice: 'InvoiceType', CreditNote: 'CreditNoteType' }, types: outTypes, cac: usedCac, cbc: cbcType, typeDocs: docs };
fs.writeFileSync('data/ubl-structure.json', JSON.stringify(structure));
console.log(`ubl-structure.json: ${reach.size} aggregate types, ${Object.keys(cbcType).length} basic components, ${(fs.statSync('data/ubl-structure.json').size / 1024).toFixed(0)} KiB`);

// ---- code lists from the CEN Schematron (EN16931-UBL-codes) ----
const sch = fs.readFileSync('schematron/cen/CEN-EN16931-UBL.sch', 'utf8');
const schDoc = new DOMParser().parseFromString(sch, 'application/xml');
const lists = [];
for (const a of els(schDoc, 'http://purl.oclc.org/dsdl/schematron', 'assert')) {
  const id = a.getAttribute('id');
  if (!/^BR-CL-\d+/.test(id)) continue;
  const test = a.getAttribute('test');
  const rule = a.parentNode;
  const sets = [...test.matchAll(/contains\('\s([^']+)\s'/g)].map((m) => m[1].trim().split(/\s+/));
  if (!sets.length) continue;
  const codes = Array.from(new Set(sets.flat()));
  lists.push({ rule: id, context: rule.getAttribute('context'), message: a.textContent.replace(/\s+/g, ' ').trim(), codes });
}
fs.writeFileSync('data/codelists-cen.json', JSON.stringify(lists));
console.log(`codelists-cen.json: ${lists.length} code-list rules, ${lists.reduce((s, l) => s + l.codes.length, 0)} codes`);

// ---- UN/CEFACT CII D16B structure (uncoupled code lists) ----
// Generic content model: every complex type is either a sequence/choice of
// child elements or a "leaf" with a simple base type and attributes.
{
  const CII_FILES = {
    rsm: 'schemas/cii/CrossIndustryInvoice_100pD16B.xsd',
    ram: 'schemas/cii/CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B.xsd',
    udt: 'schemas/cii/CrossIndustryInvoice_UnqualifiedDataType_100pD16B.xsd',
    qdt: 'schemas/cii/CrossIndustryInvoice_QualifiedDataType_100pD16B.xsd',
  };
  const simple = {}; // 'qdt:FooContentType' -> 'token'
  const ctypes = {}; // 'ram:FooType' -> model
  const docs = Object.fromEntries(Object.entries(CII_FILES).map(([p, f]) => [p, parse(f)]));
  const q = (prefix, ref) => (ref.includes(':') ? ref : `${prefix}:${ref}`);
  for (const [p, d] of Object.entries(docs)) {
    for (const st of kidEls(d.documentElement).filter((x) => x.localName === 'simpleType')) {
      const r = els(st, XSD, 'restriction')[0];
      simple[`${p}:${st.getAttribute('name')}`] = r ? r.getAttribute('base') : 'xsd:string';
    }
  }
  const baseKind = (b) => {
    for (let i = 0; i < 10 && b && !b.startsWith('xsd:'); i++) b = simple[b];
    return (b || 'xsd:string').replace('xsd:', '');
  };
  function model(p, ct, name) {
    const kids = kidEls(ct);
    const group = kids.find((x) => x.localName === 'sequence' || x.localName === 'choice');
    if (group) {
      const items = kidEls(group).filter((x) => x.localName === 'element').map((x) => {
        const max = x.getAttribute('maxOccurs') || '1';
        const n = x.getAttribute('name');
        let t = x.getAttribute('type');
        if (!t) { // anonymous type
          const inner = kidEls(x).find((c) => c.localName === 'complexType');
          t = `${name}/${n}`;
          if (inner) ctypes[t] = model(p, inner, t);
          else ctypes[t] = { k: 'leaf', b: 'string', a: {} };
        } else if (t.startsWith('xsd:')) {
          const leaf = `xsd:${t.slice(4)}`;
          ctypes[leaf] = { k: 'leaf', b: t.slice(4), a: {} };
          t = leaf;
        }
        return { n: `${p}:${n}`, t, min: +(x.getAttribute('minOccurs') || 1), max: max === 'unbounded' ? -1 : +max };
      });
      return { k: group.localName === 'choice' ? 'choice' : 'seq', c: items };
    }
    const sc = kids.find((x) => x.localName === 'simpleContent');
    const ext = sc && kidEls(sc).find((x) => x.localName === 'extension' || x.localName === 'restriction');
    const a = {};
    if (ext) {
      for (const at of kidEls(ext).filter((x) => x.localName === 'attribute')) {
        const o = {};
        if (at.getAttribute('fixed')) o.fixed = at.getAttribute('fixed');
        if (at.getAttribute('use') === 'required') o.req = 1;
        a[at.getAttribute('name')] = o;
      }
    }
    return { k: 'leaf', b: ext ? baseKind(q(p, ext.getAttribute('base'))) : 'string', a };
  }
  for (const [p, d] of Object.entries(docs)) {
    for (const ct of kidEls(d.documentElement).filter((x) => x.localName === 'complexType')) {
      const name = `${p}:${ct.getAttribute('name')}`;
      ctypes[name] = model(p, ct, name);
    }
  }
  // keep reachable types only
  const reach = new Set();
  const visit = (t) => { if (!t || reach.has(t) || !ctypes[t]) return; reach.add(t); for (const c of ctypes[t].c || []) visit(c.t); };
  visit('rsm:CrossIndustryInvoiceType');
  const out = {};
  for (const t of reach) out[t] = ctypes[t];
  const missing = [...reach].flatMap((t) => (ctypes[t].c || []).filter((c) => !ctypes[c.t]).map((c) => c.t));
  if (missing.length) throw new Error(`CII structure: unresolved types ${[...new Set(missing)].join(', ')}`);
  const cii = { version: 'UN/CEFACT CII D16B (SCRDM subset, uncoupled code lists)', root: { n: 'rsm:CrossIndustryInvoice', t: 'rsm:CrossIndustryInvoiceType' }, types: out };
  fs.writeFileSync('data/cii-structure.json', JSON.stringify(cii));
  console.log(`cii-structure.json: ${reach.size} types, ${(fs.statSync('data/cii-structure.json').size / 1024).toFixed(0)} KiB`);
}
