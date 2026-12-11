// XML utilities: parsing with error reporting, line mapping, pretty printing,
// XPath-like location paths and namespace helpers. Works with the browser DOM
// and with @xmldom/xmldom (used by the Node test-suite).

export const NS = {
  inv: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  cn: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  ext: 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
  sch: 'http://purl.oclc.org/dsdl/schematron',
  xsd: 'http://www.w3.org/2001/XMLSchema',
  cii: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
};

export const PREFIX_FOR = {
  [NS.cac]: 'cac', [NS.cbc]: 'cbc', [NS.ext]: 'ext', [NS.inv]: '', [NS.cn]: '',
};

const lineIndex = new WeakMap();

export class XmlParseError extends Error {
  constructor(message, line, column) { super(message); this.line = line; this.column = column; }
}

/** Parse XML text. Throws XmlParseError with line/column if not well-formed. */
export function parseXml(text, { DOMParserImpl } = {}) {
  const Impl = DOMParserImpl || globalThis.DOMParser;
  if (!Impl) throw new Error('No DOMParser available');
  const src = String(text).replace(/^\uFEFF/, '');
  // Entity declarations are refused: e-invoices (UBL, CII) and Schematron never need them, and they are what
  // "billion laughs" / external-entity attacks rely on. Only the DOCTYPE in the prolog can declare entities.
  const root = src.search(/<[A-Za-z_]/); // first start tag; declarations ("<!") and comments don't match
  const prolog = root < 0 ? src : src.slice(0, root);
  if (/<!DOCTYPE/i.test(prolog) && /<!ENTITY/i.test(prolog)) {
    throw new XmlParseError('The document declares XML entities in its DOCTYPE. This is not allowed in e-invoices and is refused for safety.', null, null);
  }
  let errorMsg = null;
  let doc;
  try {
    const parser = new Impl({ onError: (level, msg) => { if (level !== 'warning' && !errorMsg) errorMsg = String(msg); } });
    doc = parser.parseFromString(src, 'application/xml');
  } catch (e) {
    errorMsg = e.message;
  }
  if (!errorMsg && doc) {
    const pe = doc.getElementsByTagName('parsererror')[0];
    // Chrome/Safari wrap the message in "This page contains the following errors: … Below is a rendering …"
    if (pe) errorMsg = pe.textContent.replace(/^This page contains the following errors:\s*/i, '').replace(/Below is a rendering of the page up to the first error\.?\s*$/i, '').trim();
  }
  if (!errorMsg && (!doc || !doc.documentElement)) errorMsg = 'Document has no root element';
  if (errorMsg) {
    const m = /line(?: number)?[\s:]*(\d+)(?:[^\d]+(?:column|col)[\s:]*(\d+))?/i.exec(errorMsg);
    throw new XmlParseError(errorMsg.replace(/\s+/g, ' ').trim(), m ? +m[1] : null, m && m[2] ? +m[2] : null);
  }
  lineIndex.set(doc, buildLineIndex(src));
  return doc;
}

/**
 * Scan raw XML for elements, in document order: the line of each start tag (start) and the line on which the
 * element ends (end: its end tag, or the end of an empty-element tag "<x/>").
 */
function buildLineIndex(src) {
  const start = [], end = [], open = [];
  let line = 1;
  // End (exclusive) of the construct starting at i that ends with `marker`; the end of the text if unterminated.
  const endOf = (i, marker) => { const k = src.indexOf(marker, i + 1); return k < 0 ? src.length : k + marker.length; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') { line++; continue; }
    if (ch !== '<') continue;
    const nx = src[i + 1];
    // Comments, CDATA, declarations and processing instructions are skipped whole: their content may contain "<".
    if (nx === '!' || nx === '?') {
      const stop = nx === '?' ? endOf(i, '?>') : src.startsWith('<!--', i) ? endOf(i, '-->') : src.startsWith('<![CDATA[', i) ? endOf(i, ']]>') : endOf(i, '>');
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      i = stop - 1;
      continue;
    }
    if (nx === '/') { // end tag
      const stop = endOf(i, '>');
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      if (open.length) end[open.pop()] = line;
      i = stop - 1;
      continue;
    }
    // start tag: find its closing ">" outside attribute values ("'>'" is allowed inside them)
    const n = start.length;
    start.push(line);
    let j = i + 1, quote = null;
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '\n') line++;
      else if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    if (src[j - 1] === '/') end[n] = line; else open.push(n);
    i = j;
  }
  return { start, end };
}

/** 1-based source line of an element (or of an attribute's owner element). */
export function lineOf(node) {
  return lineRangeOf(node)?.start ?? null;
}

/** 1-based lines on which an element (or an attribute's owner element) starts and ends, or null. */
export function lineRangeOf(node) {
  if (!node) return null;
  const el = node.nodeType === 2 ? node.ownerElement : node.nodeType === 1 ? node : node.parentNode;
  if (!el || el.nodeType !== 1) return null;
  const doc = el.ownerDocument;
  const idx = lineIndex.get(doc);
  if (!idx) return null;
  const k = elementOrdinal(doc, el);
  if (k < 0 || idx.start[k] == null) return null;
  return { start: idx.start[k], end: idx.end[k] ?? idx.start[k] };
}

/** Position of an element among all elements of its document, in document order (-1 if not found). */
function elementOrdinal(doc, el) {
  let i = 0, found = -1;
  const walk = (x) => {
    for (let c = x.firstChild; c && found < 0; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c === el) { found = i; return; }
      i++;
      walk(c);
    }
  };
  walk(doc);
  return found;
}

const countElements = (n) => { let k = 0; for (let c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) k += 1 + countElements(c); return k; };

export function prefixedName(n) {
  const ln = n.localName || n.nodeName.replace(/^.*:/, '');
  const p = PREFIX_FOR[n.namespaceURI];
  if (p === undefined) return n.prefix ? `${n.prefix}:${ln}` : ln;
  return p ? `${p}:${ln}` : ln;
}

/** XPath-like location of a node, e.g. /Invoice/cac:InvoiceLine[2]/cbc:ID */
export function nodePath(node) {
  if (!node) return '';
  if (node.nodeType === 9) return '/';
  if (node.nodeType === 2) return nodePath(node.ownerElement) + '/@' + node.nodeName;
  if (node.nodeType !== 1) return nodePath(node.parentNode) + (node.nodeType === 3 ? '/text()' : '');
  const parts = [];
  let n = node;
  while (n && n.nodeType === 1) {
    let idx = 1, total = 0;
    for (let s = n.parentNode && n.parentNode.firstChild; s; s = s.nextSibling) {
      if (s.nodeType === 1 && s.localName === n.localName && s.namespaceURI === n.namespaceURI) {
        total++;
        if (s === n) idx = total;
      }
    }
    parts.unshift(prefixedName(n) + (total > 1 ? `[${idx}]` : ''));
    n = n.parentNode;
  }
  return '/' + parts.join('/');
}

export function childElements(el) {
  const out = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c);
  return out;
}

export function directText(el) {
  let s = '';
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 || c.nodeType === 4) s += c.nodeValue;
  return s;
}

export function escapeXml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Pretty print a DOM document/element with 2-space indentation, preserving mixed content. */
export function prettyPrint(node, indent = '  ') {
  const out = [];
  const doc = node.nodeType === 9 ? node : null;
  if (doc) out.push('<?xml version="1.0" encoding="UTF-8"?>');
  const write = (n, depth) => {
    const pad = indent.repeat(depth);
    if (n.nodeType === 1) {
      const attrs = Array.from(n.attributes).map((a) => ` ${a.nodeName}="${escapeXml(a.nodeValue)}"`).join('');
      const kids = Array.from(n.childNodes).filter((c) => !(c.nodeType === 3 && !c.nodeValue.trim()));
      if (!kids.length) { out.push(`${pad}<${n.nodeName}${attrs}/>`); return; }
      if (kids.every((c) => c.nodeType === 3 || c.nodeType === 4)) {
        out.push(`${pad}<${n.nodeName}${attrs}>${kids.map((c) => (c.nodeType === 4 ? `<![CDATA[${c.nodeValue}]]>` : escapeXml(c.nodeValue).replace(/&quot;/g, '"'))).join('')}</${n.nodeName}>`);
        return;
      }
      out.push(`${pad}<${n.nodeName}${attrs}>`);
      for (const c of kids) write(c, depth + 1);
      out.push(`${pad}</${n.nodeName}>`);
    } else if (n.nodeType === 3) out.push(pad + escapeXml(n.nodeValue.trim()).replace(/&quot;/g, '"'));
    else if (n.nodeType === 4) out.push(`${pad}<![CDATA[${n.nodeValue}]]>`);
    else if (n.nodeType === 8) out.push(`${pad}<!--${n.nodeValue}-->`);
    else if (n.nodeType === 7) out.push(`${pad}<?${n.nodeName} ${n.nodeValue}?>`);
    else if (n.nodeType === 9) for (const c of Array.from(n.childNodes)) write(c, depth);
  };
  write(node, 0);
  return out.join('\n') + '\n';
}

/** Detect the document type of an e-invoice root element. */
export function detectDocumentType(doc) {
  const r = doc.documentElement;
  const ln = r.localName;
  const ns = r.namespaceURI;
  if (ns === NS.inv && ln === 'Invoice') return { syntax: 'UBL', type: 'Invoice', label: 'UBL 2.1 Invoice' };
  if (ns === NS.cn && ln === 'CreditNote') return { syntax: 'UBL', type: 'CreditNote', label: 'UBL 2.1 CreditNote' };
  if (ns === NS.cii && ln === 'CrossIndustryInvoice') return { syntax: 'CII', type: 'Invoice', label: 'UN/CEFACT CII D16B' };
  if (ns === NS.sch && ln === 'schema') return { syntax: 'Schematron', type: 'schema', label: 'ISO Schematron' };
  if (ln === 'StandardBusinessDocument') return { syntax: 'SBDH', type: 'envelope', label: 'SBDH envelope' };
  return { syntax: 'XML', type: ln, label: `XML (${ln})` };
}

/** If the document is wrapped in an SBDH, return the inner invoice element as a new document. */
export function unwrapSbdh(doc) {
  if (doc.documentElement.localName !== 'StandardBusinessDocument') return doc;
  for (const c of childElements(doc.documentElement)) {
    if (c.localName === 'Invoice' || c.localName === 'CreditNote' || c.localName === 'CrossIndustryInvoice') {
      const inner = parseXml(serialize(c));
      // Keep the line numbers of the original file (envelope included), which is what the user sees:
      // the inner document has the same elements in the same order, starting at the payload element.
      const idx = lineIndex.get(doc);
      if (idx) {
        const start = elementOrdinal(doc, c);
        const n = countElements(inner);
        if (start >= 0) lineIndex.set(inner, { start: idx.start.slice(start, start + n), end: idx.end.slice(start, start + n) });
      }
      return inner;
    }
  }
  return doc;
}

export function serialize(node) {
  const S = globalThis.XMLSerializer;
  if (S) return new S().serializeToString(node);
  return node.toString();
}
