// XPath 2.0 data model: atomic values, node helpers, conversions and comparisons.
import { Dec } from '../core/decimal.js';

export class XPathError extends Error {
  constructor(code, msg) { super(`${code}: ${msg}`); this.code = code; }
}

/** xs:string / xs:untypedAtomic / xs:anyURI */
export class XStr {
  constructor(v, type = 'xs:string') { this.v = v; this.type = type; }
  get untyped() { return this.type === 'xs:untypedAtomic'; }
}
export class XDbl { constructor(v) { this.v = v; this.type = 'xs:double'; } }
export class XDate {
  constructor(v, type = 'xs:date') { this.v = v; this.type = type; }
}
// xs:integer and xs:decimal are represented by Dec (isInteger flag). Booleans are JS booleans.

export const isNode = (x) => x != null && typeof x === 'object' && typeof x.nodeType === 'number';
export const isNumeric = (x) => x instanceof Dec || x instanceof XDbl;

export function typeName(a) {
  if (typeof a === 'boolean') return 'xs:boolean';
  if (a instanceof Dec) return a.isInteger ? 'xs:integer' : 'xs:decimal';
  return a.type;
}

// ---------- nodes ----------
export const ELEMENT = 1, ATTRIBUTE = 2, TEXT = 3, CDATA = 4, PI = 7, COMMENT = 8, DOCUMENT = 9;

export function parentOf(n) {
  if (n.nodeType === ATTRIBUTE) return n.ownerElement || null;
  return n.parentNode || null;
}

export function stringValue(n) {
  switch (n.nodeType) {
    case ELEMENT:
    case DOCUMENT: {
      let out = '';
      const walk = (x) => {
        for (let c = x.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === TEXT || c.nodeType === CDATA) out += c.nodeValue;
          else if (c.nodeType === ELEMENT) walk(c);
        }
      };
      walk(n);
      return out;
    }
    default:
      return n.nodeValue ?? '';
  }
}

export function attributesOf(el) {
  const out = [];
  const attrs = el.attributes;
  if (!attrs) return out;
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs.item ? attrs.item(i) : attrs[i];
    const name = a.nodeName || a.name;
    if (name === 'xmlns' || name.startsWith('xmlns:')) continue;
    out.push(a);
  }
  return out;
}

export function localNameOf(n) {
  return n.localName || (n.nodeName || '').replace(/^.*:/, '');
}

// Document-order index, computed once per document.
const orderCache = new WeakMap();
export function docOrder(n) {
  const doc = n.nodeType === DOCUMENT ? n : (n.ownerDocument || (n.ownerElement && n.ownerElement.ownerDocument));
  let map = orderCache.get(doc);
  if (!map) {
    map = new Map();
    let i = 0;
    const walk = (x) => {
      map.set(x, i++);
      if (x.nodeType === ELEMENT) for (const a of attributesOf(x)) map.set(a, i++);
      for (let c = x.firstChild; c; c = c.nextSibling) walk(c);
    };
    walk(doc);
    orderCache.set(doc, map);
  }
  let idx = map.get(n);
  if (idx === undefined && n.nodeType === ATTRIBUTE) {
    // Some DOM implementations return fresh Attr objects; fall back to owner order.
    const own = map.get(n.ownerElement);
    idx = own === undefined ? 0 : own + 0.5;
  }
  return idx ?? 0;
}
export function invalidateOrder(doc) { orderCache.delete(doc); }

export function sortDocOrder(nodes) {
  const uniq = Array.from(new Set(nodes));
  if (uniq.length < 2) return uniq;
  return uniq.map((n) => [docOrder(n), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

// ---------- atomization & conversion ----------
export function atomize(seq) {
  const out = [];
  for (const it of seq) out.push(isNode(it) ? new XStr(stringValue(it), 'xs:untypedAtomic') : it);
  return out;
}

export function toStr(a) {
  if (a == null) return '';
  if (isNode(a)) return stringValue(a);
  if (typeof a === 'boolean') return a ? 'true' : 'false';
  if (a instanceof Dec) return a.toString();
  if (a instanceof XDbl) return formatDouble(a.v);
  return String(a.v);
}

export function formatDouble(v) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'INF';
  if (v === -Infinity) return '-INF';
  if (v === 0) return Object.is(v, -0) ? '-0' : '0';
  const abs = Math.abs(v);
  if (abs >= 1e-6 && abs < 1e6) {
    let s = String(v);
    if (/e/.test(s)) s = v.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }
  // Canonical E notation, e.g. 1.0E6
  let [m, e] = v.toExponential().split('e');
  if (!m.includes('.')) m += '.0';
  return `${m}E${parseInt(e, 10)}`;
}

export function toDouble(a) {
  if (a instanceof XDbl) return a.v;
  if (a instanceof Dec) return a.toNumber();
  if (typeof a === 'boolean') return a ? 1 : 0;
  const s = toStr(a).trim();
  if (s === 'INF') return Infinity;
  if (s === '-INF') return -Infinity;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) return NaN;
  return Number(s);
}

const DATE_RE = /^(-?\d{4,})-(\d{2})-(\d{2})(Z|[+-]\d{2}:\d{2})?$/;
export function validDate(s) {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d <= dim;
}

/** Cast an atomic value to a target atomic type. Throws on failure. */
export function cast(a, type) {
  const s = () => toStr(a).trim();
  switch (type) {
    case 'xs:string': return new XStr(toStr(a));
    case 'xs:untypedAtomic': return new XStr(toStr(a), 'xs:untypedAtomic');
    case 'xs:anyURI': return new XStr(s(), 'xs:anyURI');
    case 'xs:normalizedString': case 'xs:token': return new XStr(toStr(a).replace(/\s+/g, ' ').trim());
    case 'xs:boolean': {
      if (typeof a === 'boolean') return a;
      if (isNumeric(a)) { const d = toDouble(a); return !(d === 0 || Number.isNaN(d)); }
      const v = s();
      if (v === 'true' || v === '1') return true;
      if (v === 'false' || v === '0') return false;
      throw new XPathError('FORG0001', `Cannot cast "${v}" to xs:boolean`);
    }
    case 'xs:decimal': {
      if (a instanceof Dec) return new Dec(a.u, a.s, false);
      if (typeof a === 'boolean') return Dec.int(a ? 1 : 0);
      if (a instanceof XDbl) {
        const d = Dec.fromNumber(a.v);
        if (!d) throw new XPathError('FOCA0002', 'Cannot cast non-finite double to xs:decimal');
        return d;
      }
      const d = Dec.parse(s());
      if (!d) throw new XPathError('FORG0001', `Cannot cast "${s()}" to xs:decimal`);
      return d;
    }
    case 'xs:integer': case 'xs:int': case 'xs:long': case 'xs:short': case 'xs:nonNegativeInteger': case 'xs:positiveInteger': {
      if (a instanceof Dec) { const t = a.sign() < 0 ? a.ceiling() : a.floor(); return new Dec(t.u, 0, true); }
      if (typeof a === 'boolean') return Dec.int(a ? 1 : 0);
      if (a instanceof XDbl) {
        if (!Number.isFinite(a.v)) throw new XPathError('FOCA0002', 'Cannot cast to xs:integer');
        return Dec.fromNumber(Math.trunc(a.v), true);
      }
      const d = Dec.parse(s(), true);
      if (!d) throw new XPathError('FORG0001', `Cannot cast "${s()}" to xs:integer`);
      return d;
    }
    case 'xs:double': case 'xs:float': {
      if (typeof a === 'boolean') return new XDbl(a ? 1 : 0);
      if (isNumeric(a)) return new XDbl(toDouble(a));
      const v = s();
      const d = toDouble(a);
      if (Number.isNaN(d) && v !== 'NaN') throw new XPathError('FORG0001', `Cannot cast "${v}" to xs:double`);
      return new XDbl(d);
    }
    case 'xs:date': {
      if (a instanceof XDate && a.type === 'xs:date') return a;
      const v = s();
      if (!validDate(v)) throw new XPathError('FORG0001', `Cannot cast "${v}" to xs:date`);
      return new XDate(v, 'xs:date');
    }
    case 'xs:dateTime': {
      const v = s();
      if (!/^-?\d{4,}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/.test(v)) throw new XPathError('FORG0001', `Cannot cast "${v}" to xs:dateTime`);
      return new XDate(v, 'xs:dateTime');
    }
    case 'xs:time': {
      const v = s();
      if (!/^\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/.test(v)) throw new XPathError('FORG0001', `Cannot cast "${v}" to xs:time`);
      return new XDate(v, 'xs:time');
    }
    default:
      throw new XPathError('XPST0051', `Unsupported cast target ${type}`);
  }
}

export function castable(a, type) {
  try { cast(a, type); return true; } catch { return false; }
}

// ---------- comparisons ----------
function cmpAtomic(a, b) {
  // returns -1/0/1 or NaN for incomparable numbers
  if (isNumeric(a) && isNumeric(b)) {
    if (a instanceof Dec && b instanceof Dec) return a.cmp(b);
    const x = toDouble(a), y = toDouble(b);
    if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') return a === b ? 0 : a ? 1 : -1;
  if (a instanceof XDate && b instanceof XDate) return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
  if (a instanceof XStr && b instanceof XStr) return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
  throw new XPathError('XPTY0004', `Cannot compare ${typeName(a)} with ${typeName(b)}`);
}

function testCmp(op, c) {
  if (Number.isNaN(c)) return op === 'ne' ;
  switch (op) {
    case 'eq': return c === 0;
    case 'ne': return c !== 0;
    case 'lt': return c < 0;
    case 'le': return c <= 0;
    case 'gt': return c > 0;
    case 'ge': return c >= 0;
  }
  return false;
}

export function valueCompare(op, a, b) {
  if (a instanceof XStr && a.untyped) a = new XStr(a.v);
  if (b instanceof XStr && b.untyped) b = new XStr(b.v);
  return testCmp(op, cmpAtomic(a, b));
}

const GEN = { '=': 'eq', '!=': 'ne', '<': 'lt', '<=': 'le', '>': 'gt', '>=': 'ge' };
// untypedAtomic compared with a number is cast to xs:double; an invalid
// lexical form is a dynamic error (FORG0001), exactly as in XPath 2.0 / Saxon.
export function untypedToDouble(x) {
  const v = toDouble(x);
  if (Number.isNaN(v) && toStr(x).trim() !== 'NaN') throw new XPathError('FORG0001', `Cannot convert "${toStr(x).slice(0, 40)}" to xs:double for comparison`);
  return new XDbl(v);
}

export function generalCompare(op, left, right) {
  const vop = GEN[op];
  const L = atomize(left), R = atomize(right);
  for (let a of L) {
    for (let b of R) {
      let x = a, y = b;
      if (x instanceof XStr && x.untyped) {
        if (isNumeric(y)) x = untypedToDouble(x);
        else if (y instanceof XStr) x = new XStr(x.v);
        else x = cast(x, typeName(y));
      }
      if (y instanceof XStr && y.untyped) {
        if (isNumeric(x)) y = untypedToDouble(y);
        else if (x instanceof XStr) y = new XStr(y.v);
        else y = cast(y, typeName(x));
      }
      if (testCmp(vop, cmpAtomic(x, y))) return true;
    }
  }
  return false;
}

export function ebv(seq) {
  if (seq.length === 0) return false;
  const f = seq[0];
  if (isNode(f)) return true;
  if (seq.length > 1) throw new XPathError('FORG0006', 'Effective boolean value of a sequence of several atomic values');
  if (typeof f === 'boolean') return f;
  if (f instanceof XStr) return f.v.length > 0;
  if (f instanceof Dec) return !f.isZero();
  if (f instanceof XDbl) return !(f.v === 0 || Number.isNaN(f.v));
  throw new XPathError('FORG0006', `Effective boolean value not defined for ${typeName(f)}`);
}

export { Dec };
