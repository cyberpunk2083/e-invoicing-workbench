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
          const v = directText(k);
          const err = v.trim() === '' && t !== 'BinaryObjectType' ? null : CBC_TYPE_CHECKS[t](v, k);
          if (err) out.push(issue(k, 'XSD-DATATYPE', `${name} = "${v.trim().slice(0, 40)}" ${err} (${t})`));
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
