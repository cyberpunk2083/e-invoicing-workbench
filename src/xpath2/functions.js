// XPath 2.0 / XQuery Functions and Operators – the subset needed by
// business-rule Schematron (EN 16931, Peppol BIS, national CIUS).
import {
  XPathError, XStr, XDbl, XDate, Dec, isNode, isNumeric, atomize, toStr, toDouble, cast, ebv,
  stringValue, localNameOf, sortDocOrder, valueCompare, typeName, parentOf,
} from './types.js';

const str = (s) => new XStr(s);
const one = (c, f) => { const a = atomize(f(c)); if (a.length > 1) throw new XPathError('XPTY0004', 'Expected at most one item'); return a[0]; };
const sArg = (c, f) => { if (!f) return toStr(c.item); const a = one(c, f); return a === undefined ? '' : toStr(a); };
const ctxOr = (c, f) => (f ? f(c) : c.item == null ? (() => { throw new XPathError('XPDY0002', 'No context item'); })() : [c.item]);

function numArg(c, f) {
  const a = one(c, f);
  if (a === undefined) return undefined;
  if (a instanceof XStr && a.untyped) return new XDbl(toDouble(a));
  if (!isNumeric(a)) throw new XPathError('XPTY0004', `Expected numeric argument, got ${typeName(a)}`);
  return a;
}

function toNumericForAgg(a) {
  if (a instanceof XStr && a.untyped) {
    const d = toDouble(a);
    if (Number.isNaN(d) && a.v.trim() !== 'NaN') throw new XPathError('FORG0001', `Cannot convert "${a.v}" to xs:double`);
    return new XDbl(d);
  }
  if (!isNumeric(a)) throw new XPathError('FORG0006', `Non-numeric value in aggregate: ${typeName(a)}`);
  return a;
}

function addNum(a, b) {
  if (a instanceof Dec && b instanceof Dec) return a.add(b);
  return new XDbl(toDouble(a) + toDouble(b));
}

/** Translate an XML Schema / XPath regex into a JavaScript RegExp. */
export function xsRegex(pattern, flags = '') {
  let p = pattern;
  // Character class subtraction is rare in business rules; \i \c name classes:
  p = p.replace(/\\i/g, '[A-Za-z_:\\u00C0-\\uFFFF]').replace(/\\c/g, '[A-Za-z0-9._:\\-\\u00B7\\u00C0-\\uFFFF]');
  p = p.replace(/\\p\{Is([A-Za-z]+)\}/g, (m, b) => `\\p{Script=${b}}`);
  let f = 'u';
  if (flags.includes('i')) f += 'i';
  if (flags.includes('m')) f += 'm';
  if (flags.includes('s')) f += 's';
  if (flags.includes('x')) p = p.replace(/\s+/g, '');
  try { return new RegExp(p, f); } catch { return new RegExp(p, f.replace('u', '')); }
}

export const BUILTINS = {
  // ---- context ----
  position: { min: 0, fn: (c) => [Dec.int(c.pos)] },
  last: { min: 0, fn: (c) => [Dec.int(c.size)] },
  'current-date': { min: 0, fn: () => [new XDate(new Date().toISOString().slice(0, 10))] },
  'current-dateTime': { min: 0, fn: () => [new XDate(new Date().toISOString(), 'xs:dateTime')] },

  // ---- boolean ----
  true: { min: 0, fn: () => [true] },
  false: { min: 0, fn: () => [false] },
  not: { min: 1, fn: (c, [a]) => [!ebv(a(c))] },
  boolean: { min: 1, fn: (c, [a]) => [ebv(a(c))] },

  // ---- sequences ----
  exists: { min: 1, fn: (c, [a]) => [a(c).length > 0] },
  empty: { min: 1, fn: (c, [a]) => [a(c).length === 0] },
  count: { min: 1, fn: (c, [a]) => [Dec.int(a(c).length)] },
  data: { min: 1, fn: (c, [a]) => atomize(a(c)) },
  reverse: { min: 1, fn: (c, [a]) => a(c).slice().reverse() },
  'distinct-values': {
    min: 1, max: 2, fn: (c, [a]) => {
      const out = [];
      for (let v of atomize(a(c))) {
        if (v instanceof XStr && v.untyped) v = new XStr(v.v);
        if (!out.some((o) => { try { return valueCompare('eq', o, v); } catch { return false; } })) out.push(v);
      }
      return out;
    },
  },
  'index-of': {
    min: 2, max: 3, fn: (c, [a, b]) => {
      const t = one(c, b);
      const out = [];
      atomize(a(c)).forEach((v, i) => { try { if (valueCompare('eq', v, t)) out.push(Dec.int(i + 1)); } catch { /* incomparable */ } });
      return out;
    },
  },
  subsequence: {
    min: 2, max: 3, fn: (c, [a, s, l]) => {
      const seq = a(c);
      const start = Math.round(toDouble(numArg(c, s)));
      const len = l ? Math.round(toDouble(numArg(c, l))) : Infinity;
      return seq.filter((_, i) => i + 1 >= start && i + 1 < start + len);
    },
  },
  'insert-before': { min: 3, fn: (c, [a, p, b]) => { const s = a(c); const i = Math.max(0, toDouble(numArg(c, p)) - 1); return [...s.slice(0, i), ...b(c), ...s.slice(i)]; } },
  remove: { min: 2, fn: (c, [a, p]) => { const i = toDouble(numArg(c, p)); return a(c).filter((_, k) => k + 1 !== i); } },
  'exactly-one': { min: 1, fn: (c, [a]) => { const r = a(c); if (r.length !== 1) throw new XPathError('FORG0005', 'exactly-one() called with a sequence of length ' + r.length); return r; } },
  'zero-or-one': { min: 1, fn: (c, [a]) => { const r = a(c); if (r.length > 1) throw new XPathError('FORG0003', 'zero-or-one() called with more than one item'); return r; } },
  'one-or-more': { min: 1, fn: (c, [a]) => { const r = a(c); if (!r.length) throw new XPathError('FORG0004', 'one-or-more() called with empty sequence'); return r; } },
  'deep-equal': { min: 2, max: 3, fn: (c, [a, b]) => { const x = atomize(a(c)).map(toStr), y = atomize(b(c)).map(toStr); return [x.length === y.length && x.every((v, i) => v === y[i])]; } },

  // ---- aggregates ----
  sum: {
    min: 1, max: 2, fn: (c, [a, z]) => {
      const vals = atomize(a(c));
      if (!vals.length) return z ? z(c) : [Dec.int(0)];
      let acc = toNumericForAgg(vals[0]);
      for (let i = 1; i < vals.length; i++) acc = addNum(acc, toNumericForAgg(vals[i]));
      return [acc];
    },
  },
  avg: {
    min: 1, fn: (c, [a]) => {
      const vals = atomize(a(c));
      if (!vals.length) return [];
      let acc = toNumericForAgg(vals[0]);
      for (let i = 1; i < vals.length; i++) acc = addNum(acc, toNumericForAgg(vals[i]));
      return [acc instanceof Dec ? acc.div(Dec.int(vals.length)) : new XDbl(acc.v / vals.length)];
    },
  },
  min: { min: 1, max: 2, fn: (c, [a]) => minmax(atomize(a(c)), -1) },
  max: { min: 1, max: 2, fn: (c, [a]) => minmax(atomize(a(c)), 1) },

  // ---- numeric ----
  number: {
    min: 0, max: 1, fn: (c, [a]) => {
      const v = a ? atomize(a(c)) : atomize([c.item]);
      if (!v.length) return [new XDbl(NaN)];
      return [new XDbl(toDouble(v[0]))];
    },
  },
  abs: { min: 1, fn: (c, [a]) => { const v = numArg(c, a); if (v === undefined) return []; return [v instanceof Dec ? v.abs() : new XDbl(Math.abs(v.v))]; } },
  floor: { min: 1, fn: (c, [a]) => { const v = numArg(c, a); if (v === undefined) return []; return [v instanceof Dec ? v.floor() : new XDbl(Math.floor(v.v))]; } },
  ceiling: { min: 1, fn: (c, [a]) => { const v = numArg(c, a); if (v === undefined) return []; return [v instanceof Dec ? v.ceiling() : new XDbl(Math.ceil(v.v))]; } },
  round: {
    min: 1, max: 2, fn: (c, [a, p]) => {
      const v = numArg(c, a);
      if (v === undefined) return [];
      const prec = p ? toDouble(numArg(c, p)) : 0;
      if (v instanceof Dec) return [v.round(prec)];
      const f = 10 ** prec;
      return [new XDbl(Math.floor(v.v * f + 0.5) / f)];
    },
  },
  'round-half-to-even': {
    min: 1, max: 2, fn: (c, [a, p]) => {
      const v = numArg(c, a);
      if (v === undefined) return [];
      const prec = p ? toDouble(numArg(c, p)) : 0;
      if (v instanceof Dec) return [v.roundHalfEven(prec)];
      const d = Dec.fromNumber(v.v);
      return [new XDbl(d ? d.roundHalfEven(prec).toNumber() : v.v)];
    },
  },

  // ---- strings ----
  // fn:string($arg as item()?): more than one item is a type error (XPTY0004), as in Saxon
  string: { min: 0, max: 1, fn: (c, [a]) => {
    if (!a) { if (c.item == null) throw new XPathError('XPDY0002', 'No context item'); return [str(toStr(c.item))]; }
    const r = a(c);
    if (r.length > 1) throw new XPathError('XPTY0004', `string() expects at most one item, got ${r.length}`);
    return [str(r.length ? toStr(r[0]) : '')];
  } },
  concat: { min: 2, max: Infinity, fn: (c, args) => [str(args.map((f) => sArg(c, f)).join(''))] },
  'string-join': { min: 1, max: 2, fn: (c, [a, s]) => [str(atomize(a(c)).map(toStr).join(s ? sArg(c, s) : ''))] },
  'string-length': { min: 0, max: 1, fn: (c, [a]) => [Dec.int([...sArg(c, a)].length)] },
  'normalize-space': { min: 0, max: 1, fn: (c, [a]) => [str(sArg(c, a).replace(/[\s]+/g, ' ').trim())] },
  'upper-case': { min: 1, fn: (c, [a]) => [str(sArg(c, a).toUpperCase())] },
  'lower-case': { min: 1, fn: (c, [a]) => [str(sArg(c, a).toLowerCase())] },
  contains: { min: 2, max: 3, fn: (c, [a, b]) => [sArg(c, a).includes(sArg(c, b))] },
  'starts-with': { min: 2, max: 3, fn: (c, [a, b]) => [sArg(c, a).startsWith(sArg(c, b))] },
  'ends-with': { min: 2, max: 3, fn: (c, [a, b]) => [sArg(c, a).endsWith(sArg(c, b))] },
  'substring-before': { min: 2, max: 3, fn: (c, [a, b]) => { const s = sArg(c, a), t = sArg(c, b); const i = s.indexOf(t); return [str(i < 0 ? '' : s.slice(0, i))]; } },
  'substring-after': { min: 2, max: 3, fn: (c, [a, b]) => { const s = sArg(c, a), t = sArg(c, b); const i = s.indexOf(t); return [str(i < 0 ? '' : s.slice(i + t.length))]; } },
  substring: {
    min: 2, max: 3, fn: (c, [a, s, l]) => {
      const chars = [...sArg(c, a)];
      const start = toDouble(numArg(c, s));
      const rs = roundXP(start);
      const len = l ? roundXP(toDouble(numArg(c, l))) : Infinity;
      let out = '';
      for (let i = 1; i <= chars.length; i++) if (i >= rs && i < rs + len) out += chars[i - 1];
      return [str(out)];
    },
  },
  translate: {
    min: 3, fn: (c, [a, b, d]) => {
      const s = sArg(c, a), from = [...sArg(c, b)], to = [...sArg(c, d)];
      let out = '';
      for (const ch of s) { const i = from.indexOf(ch); if (i < 0) out += ch; else if (i < to.length) out += to[i]; }
      return [str(out)];
    },
  },
  'string-to-codepoints': { min: 1, fn: (c, [a]) => [...sArg(c, a)].map((ch) => Dec.int(ch.codePointAt(0))) },
  'codepoints-to-string': { min: 1, fn: (c, [a]) => [str(atomize(a(c)).map((v) => String.fromCodePoint(toDouble(v))).join(''))] },
  matches: { min: 2, max: 3, fn: (c, [a, p, f]) => [xsRegex(sArg(c, p), f ? sArg(c, f) : '').test(sArg(c, a))] },
  replace: {
    min: 3, max: 4, fn: (c, [a, p, r, f]) => {
      const re = xsRegex(sArg(c, p), f ? sArg(c, f) : '');
      const g = new RegExp(re.source, re.flags + 'g');
      return [str(sArg(c, a).replace(g, sArg(c, r).replace(/\\\$/g, '$$$$')))];
    },
  },
  tokenize: {
    min: 1, max: 3, fn: (c, [a, p, f]) => {
      const s = sArg(c, a);
      if (!p) return s.trim() ? s.trim().split(/\s+/).map(str) : [];
      if (s === '') return [];
      const re = xsRegex(sArg(c, p), f ? sArg(c, f) : '');
      return s.split(new RegExp(re.source, re.flags + 'g')).map(str);
    },
  },
  'format-integer': { min: 2, max: 3, fn: (c, [a, p]) => { const v = numArg(c, a); if (v === undefined) return [str('')]; const pic = sArg(c, p); const n = String(Math.trunc(toDouble(v))); return [str(/^0+$/.test(pic) ? n.padStart(pic.length, '0') : n)]; } },
  'format-number': { min: 2, max: 3, fn: (c, [a, p]) => { const v = toDouble(numArg(c, a)); const pic = sArg(c, p); const dec = (pic.split('.')[1] || '').length; return [str(v.toFixed(dec))]; } },
  'compare': { min: 2, max: 3, fn: (c, [a, b]) => { const x = sArg(c, a), y = sArg(c, b); return [Dec.int(x < y ? -1 : x > y ? 1 : 0)]; } },
  'escape-html-uri': { min: 1, fn: (c, [a]) => [str(encodeURI(sArg(c, a)))] },
  'encode-for-uri': { min: 1, fn: (c, [a]) => [str(encodeURIComponent(sArg(c, a)))] },

  // ---- nodes ----
  name: { min: 0, max: 1, fn: (c, [a]) => { const n = ctxOr(c, a)[0]; return [str(n ? (n.nodeName && n.nodeType !== 3 && n.nodeType !== 9 ? n.nodeName : '') : '')]; } },
  'local-name': { min: 0, max: 1, fn: (c, [a]) => { const n = ctxOr(c, a)[0]; return [str(n && (n.nodeType === 1 || n.nodeType === 2) ? localNameOf(n) : '')]; } },
  'namespace-uri': { min: 0, max: 1, fn: (c, [a]) => { const n = ctxOr(c, a)[0]; return [new XStr(n ? n.namespaceURI || '' : '', 'xs:anyURI')]; } },
  root: { min: 0, max: 1, fn: (c, [a]) => { let n = ctxOr(c, a)[0]; if (!n) return []; for (let p = parentOf(n); p; p = parentOf(p)) n = p; return [n]; } },
  'node-name': { min: 1, fn: (c, [a]) => { const n = a(c)[0]; return n ? [str(n.nodeName)] : []; } },
  text: { min: 0, fn: (c) => (c.item && isNode(c.item) ? sortDocOrder(Array.from(c.item.childNodes || []).filter((x) => x.nodeType === 3 || x.nodeType === 4)) : []) },
  'string-value': { min: 1, fn: (c, [a]) => a(c).map((n) => str(isNode(n) ? stringValue(n) : toStr(n))) },

  // ---- dates ----
  'year-from-date': { min: 1, fn: (c, [a]) => { const v = one(c, a); return v ? [Dec.int(parseInt(cast(v, 'xs:date').v, 10))] : []; } },
  'month-from-date': { min: 1, fn: (c, [a]) => { const v = one(c, a); return v ? [Dec.int(parseInt(cast(v, 'xs:date').v.split('-')[1], 10))] : []; } },
  'day-from-date': { min: 1, fn: (c, [a]) => { const v = one(c, a); return v ? [Dec.int(parseInt(cast(v, 'xs:date').v.split('-')[2], 10))] : []; } },
};

function roundXP(x) { return Math.floor(x + 0.5); }

function minmax(vals, dir) {
  if (!vals.length) return [];
  const conv = vals.map((v) => (v instanceof XStr && v.untyped ? new XDbl(toDouble(v)) : v));
  let best = conv[0];
  for (const v of conv.slice(1)) if (valueCompare(dir > 0 ? 'gt' : 'lt', v, best)) best = v;
  return [best];
}

export { str };
