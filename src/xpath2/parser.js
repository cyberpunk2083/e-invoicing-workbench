// XPath 2.0 lexer and recursive-descent parser producing a plain-object AST.
// Covers the subset of XPath 2.0 used by EN 16931 / Peppol BIS Schematron rules
// (and most hand-written rules): paths with all axes, predicates, for/some/every,
// if/then/else, arithmetic, general/value/node comparisons, ranges, unions,
// cast/castable/instance of/treat, and function calls.
import { XPathError } from './types.js';

const NAME_START = /[A-Za-z_À-￿]/;
const NAME_CHAR = /[A-Za-z0-9_.\-·À-￿]/;

export function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(' && src[i + 1] === ':') { // comment, may nest
      let depth = 0;
      while (i < n) {
        if (src[i] === '(' && src[i + 1] === ':') { depth++; i += 2; continue; }
        if (src[i] === ':' && src[i + 1] === ')') { depth--; i += 2; if (depth === 0) break; continue; }
        i++;
      }
      continue;
    }
    const start = i;
    if (c === '"' || c === "'") {
      let s = '';
      i++;
      for (;;) {
        if (i >= n) throw new XPathError('XPST0003', 'Unterminated string literal');
        if (src[i] === c) {
          if (src[i + 1] === c) { s += c; i += 2; continue; }
          i++; break;
        }
        s += src[i++];
      }
      toks.push({ t: 'str', v: s, p: start });
      continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] || ''))) {
      const m = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
      const text = m[0];
      i += text.length;
      const kind = m[3] ? 'double' : (text.includes('.') ? 'decimal' : 'integer');
      toks.push({ t: 'num', v: text, kind, p: start });
      continue;
    }
    if (c === '$') {
      i++;
      while (i < n && /\s/.test(src[i])) i++;
      const nm = readQName();
      toks.push({ t: 'var', v: nm, p: start });
      continue;
    }
    if (NAME_START.test(c)) {
      const nm = readQName();
      toks.push({ t: 'name', v: nm, p: start });
      continue;
    }
    const two = src.substr(i, 2);
    if (['!=', '<=', '>=', '//', '::', '..', '<<', '>>'].includes(two)) { toks.push({ t: 'sym', v: two, p: start }); i += 2; continue; }
    if ('()[],@/|+-*=<>.?'.includes(c)) { toks.push({ t: 'sym', v: c, p: start }); i++; continue; }
    if (c === ':' ) { toks.push({ t: 'sym', v: c, p: start }); i++; continue; }
    throw new XPathError('XPST0003', `Unexpected character "${c}" at ${i}`);
  }
  toks.push({ t: 'eof', p: n });
  return toks;

  function readNC() {
    let s = '';
    while (i < n && NAME_CHAR.test(src[i])) s += src[i++];
    return s;
  }
  function readQName() {
    let nm = readNC();
    // prefix:local or prefix:*  (but not axis '::')
    if (src[i] === ':' && src[i + 1] !== ':' && (NAME_START.test(src[i + 1] || '') || src[i + 1] === '*')) {
      i++;
      if (src[i] === '*') { i++; nm += ':*'; } else nm += ':' + readNC();
    }
    return nm;
  }
}

const AXES = new Set(['child', 'descendant', 'descendant-or-self', 'self', 'parent', 'ancestor', 'ancestor-or-self',
  'attribute', 'following-sibling', 'preceding-sibling', 'following', 'preceding', 'namespace']);
const KIND_TESTS = new Set(['node', 'text', 'comment', 'processing-instruction', 'element', 'attribute', 'document-node', 'schema-element', 'schema-attribute', 'item']);
const OPERATOR_NAMES = new Set(['and', 'or', 'div', 'idiv', 'mod', 'eq', 'ne', 'lt', 'le', 'gt', 'ge', 'is', 'to', 'union', 'intersect', 'except', 'instance', 'treat', 'castable', 'cast', 'return', 'satisfies', 'then', 'else', 'in']);

export function parse(src) {
  const toks = tokenize(src);
  let k = 0;
  const peek = (o = 0) => toks[k + o];
  const next = () => toks[k++];
  const isSym = (v, o = 0) => peek(o).t === 'sym' && peek(o).v === v;
  const isName = (v, o = 0) => peek(o).t === 'name' && peek(o).v === v;
  const expectSym = (v) => {
    if (!isSym(v)) throw err(`Expected "${v}"`);
    return next();
  };
  const expectName = (v) => {
    if (!isName(v)) throw err(`Expected "${v}"`);
    return next();
  };
  function err(msg) {
    const t = peek();
    return new XPathError('XPST0003', `${msg} at position ${t.p} near "${src.slice(t.p, t.p + 20)}"`);
  }

  const ast = parseExpr();
  if (peek().t !== 'eof') throw err('Unexpected token');
  return ast;

  function parseExpr() {
    const items = [parseExprSingle()];
    while (isSym(',')) { next(); items.push(parseExprSingle()); }
    return items.length === 1 ? items[0] : { type: 'seq', items };
  }

  function parseBindings(sepWord) {
    const binds = [];
    do {
      if (binds.length) next(); // ','
      const v = next();
      if (v.t !== 'var') throw err('Expected variable');
      expectName('in');
      binds.push({ name: v.v, expr: parseExprSingle() });
    } while (isSym(','));
    expectName(sepWord);
    return binds;
  }

  function parseExprSingle() {
    const t = peek();
    if (t.t === 'name' && peek(1).t === 'var') {
      if (t.v === 'for') { next(); const binds = parseBindings('return'); return { type: 'for', binds, ret: parseExprSingle() }; }
      if (t.v === 'some' || t.v === 'every') { next(); const binds = parseBindings('satisfies'); return { type: 'quant', kind: t.v, binds, test: parseExprSingle() }; }
    }
    if (t.t === 'name' && t.v === 'if' && isSym('(', 1)) {
      next(); next();
      const cond = parseExpr();
      expectSym(')');
      expectName('then');
      const thenE = parseExprSingle();
      expectName('else');
      return { type: 'if', cond, then: thenE, else: parseExprSingle() };
    }
    return parseOr();
  }

  function parseOr() {
    let l = parseAnd();
    while (isName('or')) { next(); l = { type: 'or', l, r: parseAnd() }; }
    return l;
  }
  function parseAnd() {
    let l = parseComparison();
    while (isName('and')) { next(); l = { type: 'and', l, r: parseComparison() }; }
    return l;
  }
  function parseComparison() {
    const l = parseRange();
    const t = peek();
    if (t.t === 'sym' && ['=', '!=', '<', '<=', '>', '>='].includes(t.v)) { next(); return { type: 'gcmp', op: t.v, l, r: parseRange() }; }
    if (t.t === 'sym' && (t.v === '<<' || t.v === '>>')) { next(); return { type: 'ncmp', op: t.v, l, r: parseRange() }; }
    if (t.t === 'name' && ['eq', 'ne', 'lt', 'le', 'gt', 'ge'].includes(t.v)) { next(); return { type: 'vcmp', op: t.v, l, r: parseRange() }; }
    if (t.t === 'name' && t.v === 'is') { next(); return { type: 'ncmp', op: 'is', l, r: parseRange() }; }
    return l;
  }
  function parseRange() {
    const l = parseAdditive();
    if (isName('to')) { next(); return { type: 'range', l, r: parseAdditive() }; }
    return l;
  }
  function parseAdditive() {
    let l = parseMultiplicative();
    while (isSym('+') || isSym('-')) { const op = next().v; l = { type: 'arith', op, l, r: parseMultiplicative() }; }
    return l;
  }
  function parseMultiplicative() {
    let l = parseUnion();
    for (;;) {
      if (isSym('*')) { next(); l = { type: 'arith', op: '*', l, r: parseUnion() }; continue; }
      const t = peek();
      if (t.t === 'name' && (t.v === 'div' || t.v === 'idiv' || t.v === 'mod')) { next(); l = { type: 'arith', op: t.v, l, r: parseUnion() }; continue; }
      return l;
    }
  }
  function parseUnion() {
    let l = parseIntersect();
    while (isSym('|') || isName('union')) { next(); l = { type: 'union', l, r: parseIntersect() }; }
    return l;
  }
  function parseIntersect() {
    let l = parseInstanceOf();
    while (isName('intersect') || isName('except')) { const op = next().v; l = { type: op, l, r: parseInstanceOf() }; }
    return l;
  }
  function parseInstanceOf() {
    const e = parseTreat();
    if (isName('instance') && isName('of', 1)) { next(); next(); return { type: 'instanceof', e, st: parseSequenceType() }; }
    return e;
  }
  function parseTreat() {
    const e = parseCastable();
    if (isName('treat') && isName('as', 1)) { next(); next(); parseSequenceType(); return e; }
    return e;
  }
  function parseCastable() {
    const e = parseCast();
    if (isName('castable') && isName('as', 1)) { next(); next(); return { type: 'castable', e, st: parseSingleType() }; }
    return e;
  }
  function parseCast() {
    const e = parseUnary();
    if (isName('cast') && isName('as', 1)) { next(); next(); return { type: 'cast', e, st: parseSingleType() }; }
    return e;
  }
  function parseSingleType() {
    const t = next();
    if (t.t !== 'name') throw err('Expected type name');
    let optional = false;
    if (isSym('?')) { next(); optional = true; }
    return { name: t.v, optional };
  }
  function parseSequenceType() {
    // empty-sequence() | ItemType OccurrenceIndicator?
    const t = next();
    if (t.t !== 'name') throw err('Expected sequence type');
    let item = { name: t.v };
    if (isSym('(')) {
      next();
      let arg = null;
      if (!isSym(')')) { const a = next(); arg = a.v; }
      expectSym(')');
      item = { kind: t.v, arg };
    }
    let occ = '';
    if (isSym('?') || isSym('*') || isSym('+')) occ = next().v;
    return { item, occ };
  }
  function parseUnary() {
    let neg = false, any = false;
    while (isSym('-') || isSym('+')) { any = true; if (next().v === '-') neg = !neg; }
    const e = parsePath();
    return any ? { type: 'unary', neg, e } : e;
  }

  function startsStep() {
    const t = peek();
    if (t.t === 'eof') return false;
    if (t.t === 'name') return !OPERATOR_NAMES.has(t.v) || isSym('(', 1) || isSym('::', 1);
    if (t.t === 'sym') return ['@', '.', '..', '*', '('].includes(t.v);
    return t.t === 'str' || t.t === 'num' || t.t === 'var';
  }

  function parsePath() {
    if (isSym('/')) {
      next();
      const steps = [];
      if (startsStep()) steps.push(...parseRelative());
      return { type: 'path', abs: true, steps };
    }
    if (isSym('//')) {
      next();
      return { type: 'path', abs: true, steps: [DOS, ...parseRelative()] };
    }
    const steps = parseRelative();
    if (steps.length === 1 && steps[0].type === 'filter' && steps[0].preds.length === 0) return steps[0].e;
    return { type: 'path', abs: false, steps };
  }

  function parseRelative() {
    const steps = [parseStep()];
    for (;;) {
      if (isSym('/')) { next(); steps.push(parseStep()); continue; }
      if (isSym('//')) { next(); steps.push(DOS, parseStep()); continue; }
      return steps;
    }
  }

  function parsePredicates() {
    const preds = [];
    while (isSym('[')) { next(); preds.push(parseExpr()); expectSym(']'); }
    return preds;
  }

  function parseStep() {
    const t = peek();
    // abbreviated steps
    if (isSym('..')) { next(); return { type: 'step', axis: 'parent', test: { kind: 'node' }, preds: parsePredicates() }; }
    if (isSym('@')) { next(); const test = parseNodeTest('attribute'); return { type: 'step', axis: 'attribute', test, preds: parsePredicates() }; }
    if (t.t === 'name' && isSym('::', 1) && AXES.has(t.v)) {
      next(); next();
      const test = parseNodeTest(t.v);
      return { type: 'step', axis: t.v, test, preds: parsePredicates() };
    }
    if (isSym('*') || (t.t === 'name' && !isSym('(', 1)) || (t.t === 'name' && isSym('(', 1) && KIND_TESTS.has(t.v))) {
      const test = parseNodeTest('child');
      const axis = test.kind === 'attribute' ? 'attribute' : 'child';
      return { type: 'step', axis, test, preds: parsePredicates() };
    }
    // filter expression
    const e = parsePrimary();
    return { type: 'filter', e, preds: parsePredicates() };
  }

  function parseNodeTest(axis) {
    const t = peek();
    if (isSym('*')) { next(); return { kind: 'name', ns: '*', local: '*' }; }
    if (t.t === 'name' && isSym('(', 1) && KIND_TESTS.has(t.v)) {
      next(); next();
      let arg = null;
      if (!isSym(')')) {
        const a = next();
        arg = a.t === 'sym' && a.v === '*' ? '*' : a.v;
        if (isSym(',')) { next(); next(); }
      }
      expectSym(')');
      return { kind: t.v === 'item' ? 'node' : t.v, arg };
    }
    if (t.t === 'name') {
      next();
      return nameTest(t.v);
    }
    // '*:local'
    throw err('Expected node test');
  }

  function nameTest(q) {
    if (q.endsWith(':*')) return { kind: 'name', prefix: q.slice(0, -2), local: '*' };
    const i = q.indexOf(':');
    if (i >= 0) return { kind: 'name', prefix: q.slice(0, i), local: q.slice(i + 1) };
    // '*:local' is lexed as sym '*' followed by ':' ... handled in parsePrimary fallback
    return { kind: 'name', prefix: null, local: q };
  }

  function parsePrimary() {
    const t = next();
    switch (t.t) {
      case 'str': return { type: 'lit', vtype: 'string', v: t.v };
      case 'num': return { type: 'lit', vtype: t.kind, v: t.v };
      case 'var': return { type: 'var', name: t.v };
      case 'sym':
        if (t.v === '(') {
          if (isSym(')')) { next(); return { type: 'seq', items: [] }; }
          const e = parseExpr();
          expectSym(')');
          return e;
        }
        if (t.v === '.') return { type: 'ctx' };
        break;
      case 'name':
        if (isSym('(')) {
          next();
          const args = [];
          if (!isSym(')')) {
            args.push(parseExprSingle());
            while (isSym(',')) { next(); args.push(parseExprSingle()); }
          }
          expectSym(')');
          return { type: 'call', name: t.v, args };
        }
        break;
    }
    k--;
    throw err('Unexpected token');
  }
}

const DOS = { type: 'step', axis: 'descendant-or-self', test: { kind: 'node' }, preds: [] };
