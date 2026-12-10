// XPath 2.0 evaluator: compiles the AST from parser.js into closures and
// evaluates them over any W3C-DOM-compatible document (browser DOM or xmldom).
import { parse } from './parser.js';
import {
  XPathError, XStr, XDbl, XDate, Dec, isNode, isNumeric, atomize, toStr, toDouble, cast, castable,
  valueCompare, generalCompare, ebv, sortDocOrder, docOrder, parentOf, attributesOf, localNameOf, typeName,
  ELEMENT, ATTRIBUTE, TEXT, CDATA, PI, COMMENT, DOCUMENT,
  untypedToDouble,
} from './types.js';
import { BUILTINS } from './functions.js';

const FN_NS_PREFIXES = new Set(['fn', 'xs', '']);

/**
 * Static environment:
 *  namespaces: { prefix: uri }
 *  functions:  { 'prefix:name': { arity|params, impl(env, args) } }  (user functions)
 */
export class XPathEnv {
  constructor({ namespaces = {}, functions = {} } = {}) {
    this.namespaces = { xml: 'http://www.w3.org/XML/1998/namespace', ...namespaces };
    this.functions = functions;
    this.cache = new Map();
  }
  compile(expr) {
    let c = this.cache.get(expr);
    if (!c) {
      const ast = parse(expr);
      c = compileNode(ast, this);
      this.cache.set(expr, c);
    }
    return c;
  }
  /** Evaluate expr with the given context item and variables. Returns a sequence (array). */
  evaluate(expr, item, vars = {}) {
    const fn = this.compile(expr);
    return fn({ item, pos: 1, size: 1, vars, env: this });
  }
  evaluateBoolean(expr, item, vars) { return ebv(this.evaluate(expr, item, vars)); }
  evaluateString(expr, item, vars) {
    const r = this.evaluate(expr, item, vars);
    return r.length ? atomize(r).map(toStr).join(' ') : '';
  }
}

/** Convenience: evaluate one expression. */
export function evaluate(expr, item, { namespaces = {}, vars = {} } = {}) {
  return new XPathEnv({ namespaces }).evaluate(expr, item, vars);
}

function compileNode(n, env) {
  switch (n.type) {
    case 'lit': {
      let v;
      if (n.vtype === 'string') v = new XStr(n.v);
      else if (n.vtype === 'integer') v = Dec.parse(n.v, true);
      else if (n.vtype === 'decimal') v = Dec.parse(n.v);
      else v = new XDbl(Number(n.v));
      const seq = [v];
      return () => seq;
    }
    case 'seq': {
      const items = n.items.map((x) => compileNode(x, env));
      if (items.length === 0) return () => [];
      return (c) => { const out = []; for (const f of items) { const r = f(c); for (const x of r) out.push(x); } return out; };
    }
    case 'var': {
      const name = n.name;
      return (c) => {
        const v = c.vars[name];
        if (v === undefined) throw new XPathError('XPST0008', `Variable $${name} is not defined`);
        return typeof v === 'function' ? v() : v;
      };
    }
    case 'ctx':
      return (c) => { if (c.item == null) throw new XPathError('XPDY0002', 'Context item is undefined'); return [c.item]; };
    case 'or': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => [ebv(l(c)) || ebv(r(c))];
    }
    case 'and': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => [ebv(l(c)) && ebv(r(c))];
    }
    case 'gcmp': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => [generalCompare(n.op, l(c), r(c))];
    }
    case 'vcmp': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => {
        const a = atomize(l(c)), b = atomize(r(c));
        if (!a.length || !b.length) return [];
        if (a.length > 1 || b.length > 1) throw new XPathError('XPTY0004', 'Value comparison on a sequence of more than one item');
        return [valueCompare(n.op, a[0], b[0])];
      };
    }
    case 'ncmp': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => {
        const a = l(c), b = r(c);
        if (!a.length || !b.length) return [];
        if (n.op === 'is') return [a[0] === b[0]];
        const da = docOrder(a[0]), db = docOrder(b[0]);
        return [n.op === '<<' ? da < db : da > db];
      };
    }
    case 'range': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => {
        const a = atomize(l(c)), b = atomize(r(c));
        if (!a.length || !b.length) return [];
        const from = toDouble(cast(a[0], 'xs:integer')), to = toDouble(cast(b[0], 'xs:integer'));
        const out = [];
        for (let i = from; i <= to; i++) out.push(Dec.int(i));
        return out;
      };
    }
    case 'arith': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => {
        const a = atomize(l(c)), b = atomize(r(c));
        if (!a.length || !b.length) return [];
        if (a.length > 1 || b.length > 1) throw new XPathError('XPTY0004', `Arithmetic operator ${n.op} applied to a sequence of more than one item`);
        return [arith(n.op, a[0], b[0])];
      };
    }
    case 'unary': {
      const e = compileNode(n.e, env);
      return (c) => {
        const a = atomize(e(c));
        if (!a.length) return [];
        let v = a[0];
        if (v instanceof XStr && v.untyped) v = untypedToDouble(v);
        if (!n.neg) return [v];
        if (v instanceof Dec) return [v.neg()];
        if (v instanceof XDbl) return [new XDbl(-v.v)];
        throw new XPathError('XPTY0004', 'Unary minus on non-numeric value');
      };
    }
    case 'union': case 'intersect': case 'except': {
      const l = compileNode(n.l, env), r = compileNode(n.r, env);
      return (c) => {
        const a = l(c), b = r(c);
        for (const x of [...a, ...b]) if (!isNode(x)) throw new XPathError('XPTY0004', `${n.type} operand is not a node sequence`);
        if (n.type === 'union') return sortDocOrder([...a, ...b]);
        const set = new Set(b);
        return sortDocOrder(a.filter((x) => (n.type === 'intersect' ? set.has(x) : !set.has(x))));
      };
    }
    case 'if': {
      const cond = compileNode(n.cond, env), t = compileNode(n.then, env), e = compileNode(n.else, env);
      return (c) => (ebv(cond(c)) ? t(c) : e(c));
    }
    case 'for': {
      const binds = n.binds.map((b) => ({ name: b.name, f: compileNode(b.expr, env) }));
      const ret = compileNode(n.ret, env);
      return (c) => {
        const out = [];
        const loop = (i, ctx) => {
          if (i === binds.length) { for (const x of ret(ctx)) out.push(x); return; }
          for (const item of binds[i].f(ctx)) {
            const vars = Object.create(ctx.vars);
            vars[binds[i].name] = [item];
            loop(i + 1, { ...ctx, vars });
          }
        };
        loop(0, c);
        return out;
      };
    }
    case 'quant': {
      const binds = n.binds.map((b) => ({ name: b.name, f: compileNode(b.expr, env) }));
      const test = compileNode(n.test, env);
      const some = n.kind === 'some';
      return (c) => {
        const loop = (i, ctx) => {
          if (i === binds.length) return ebv(test(ctx));
          for (const item of binds[i].f(ctx)) {
            const vars = Object.create(ctx.vars);
            vars[binds[i].name] = [item];
            const r = loop(i + 1, { ...ctx, vars });
            if (some && r) return true;
            if (!some && !r) return false;
          }
          return !some;
        };
        return [loop(0, c)];
      };
    }
    case 'cast': {
      const e = compileNode(n.e, env);
      const tn = resolveTypeName(n.st.name);
      return (c) => {
        const a = atomize(e(c));
        if (!a.length) { if (n.st.optional) return []; throw new XPathError('XPTY0004', 'Empty sequence cannot be cast'); }
        if (a.length > 1) throw new XPathError('XPTY0004', 'Cannot cast a sequence of more than one item');
        return [cast(a[0], tn)];
      };
    }
    case 'castable': {
      const e = compileNode(n.e, env);
      const tn = resolveTypeName(n.st.name);
      return (c) => {
        let a;
        try { a = atomize(e(c)); } catch { return [false]; }
        if (!a.length) return [n.st.optional];
        if (a.length > 1) return [false];
        return [castable(a[0], tn)];
      };
    }
    case 'instanceof': {
      const e = compileNode(n.e, env);
      return (c) => [instanceOf(e(c), n.st)];
    }
    case 'call':
      return compileCall(n, env);
    case 'path':
      return compilePath(n, env);
    case 'filter': {
      const e = compileNode(n.e, env);
      const preds = n.preds.map((p) => compileNode(p, env));
      return (c) => applyPredicates(e(c), preds, c);
    }
    case 'step': {
      return compilePath({ type: 'path', abs: false, steps: [n] }, env);
    }
    default:
      throw new XPathError('XPST0003', `Unknown AST node ${n.type}`);
  }
}

function resolveTypeName(name) {
  if (name.includes(':')) return 'xs:' + name.split(':')[1];
  return 'xs:' + name;
}

function instanceOf(seq, st) {
  const { item, occ } = st;
  if (item.kind === 'empty-sequence') return seq.length === 0;
  if (seq.length === 0) return occ === '?' || occ === '*';
  if (seq.length > 1 && !(occ === '*' || occ === '+')) return false;
  return seq.every((x) => {
    if (item.kind) {
      if (item.kind === 'item' || item.kind === 'node') return item.kind === 'item' || isNode(x);
      if (!isNode(x)) return false;
      const map = { element: ELEMENT, attribute: ATTRIBUTE, text: TEXT, comment: COMMENT, 'document-node': DOCUMENT, 'processing-instruction': PI };
      return x.nodeType === map[item.kind];
    }
    const tn = resolveTypeName(item.name);
    if (isNode(x)) return false;
    const t = typeName(x);
    if (tn === 'xs:anyAtomicType') return true;
    if (tn === 'xs:decimal') return t === 'xs:decimal' || t === 'xs:integer';
    return t === tn;
  });
}

function arith(op, a, b) {
  if (a instanceof XStr && a.untyped) a = untypedToDouble(a);
  if (b instanceof XStr && b.untyped) b = untypedToDouble(b);
  if (!isNumeric(a) || !isNumeric(b)) throw new XPathError('XPTY0004', `Arithmetic on non-numeric values (${typeName(a)} ${op} ${typeName(b)})`);
  if (a instanceof Dec && b instanceof Dec) {
    switch (op) {
      case '+': return a.add(b);
      case '-': return a.sub(b);
      case '*': return a.mul(b);
      case 'div': return a.div(b);
      case 'idiv': return a.idiv(b);
      case 'mod': return a.mod(b);
    }
  }
  const x = toDouble(a), y = toDouble(b);
  switch (op) {
    case '+': return new XDbl(x + y);
    case '-': return new XDbl(x - y);
    case '*': return new XDbl(x * y);
    case 'div': return new XDbl(x / y);
    case 'idiv': if (y === 0) throw new XPathError('FOAR0001', 'Division by zero'); return Dec.fromNumber(Math.trunc(x / y), true);
    case 'mod': return new XDbl(x % y);
  }
  throw new XPathError('XPST0003', `Unknown operator ${op}`);
}

// XSLT match patterns (Schematron rule contexts): a dynamic error while testing
// a node is a recoverable error whose recovery is "the pattern does not match"
// (XSLT 2.0 §5.5.3), which is what Saxon does. evaluatePattern() switches this on;
// the error is caught at the outermost predicate, so that node is simply skipped.
let patternMode = 0, predDepth = 0;
export function evaluatePattern(fn) {
  const saved = predDepth;
  patternMode++; predDepth = 0;
  try { return fn(); } finally { patternMode--; predDepth = saved; }
}
function evalPredicate(p, ctx) {
  if (!patternMode || predDepth > 0) return p(ctx);
  predDepth++;
  try { return p(ctx); } catch (e) { if (e instanceof XPathError) return [false]; throw e; } finally { predDepth--; }
}

function applyPredicates(seq, preds, c) {
  let cur = seq;
  for (const p of preds) {
    const size = cur.length;
    const out = [];
    for (let i = 0; i < size; i++) {
      const r = evalPredicate(p, { item: cur[i], pos: i + 1, size, vars: c.vars, env: c.env });
      if (r.length === 1 && isNumeric(r[0])) {
        if (toDouble(r[0]) === i + 1) out.push(cur[i]);
      } else if (ebv(r)) out.push(cur[i]);
    }
    cur = out;
  }
  return cur;
}

// ---------- paths ----------
const REVERSE = new Set(['parent', 'ancestor', 'ancestor-or-self', 'preceding', 'preceding-sibling']);

function rootOf(n) {
  let x = n;
  for (;;) { const p = parentOf(x); if (!p) return x; x = p; }
}

function compilePath(n, env) {
  const steps = n.steps.map((s) => {
    if (s.type === 'step') return { kind: 'axis', axis: s.axis, match: makeTest(s.test, s.axis, env), preds: s.preds.map((p) => compileNode(p, env)) };
    return { kind: 'filter', f: compileNode(s, env) };
  });
  return (c) => {
    let cur;
    if (n.abs) {
      if (!isNode(c.item)) throw new XPathError('XPDY0050', 'Context item is not a node');
      cur = [rootOf(c.item)];
    } else cur = [c.item];
    for (let si = 0; si < steps.length; si++) {
      const st = steps[si];
      const first = si === 0 && !n.abs;
      if (st.kind === 'filter') {
        if (first) { cur = st.f(c); continue; }
        const out = [];
        let allNodes = true;
        const size = cur.length;
        for (let i = 0; i < size; i++) {
          const r = st.f({ item: cur[i], pos: i + 1, size, vars: c.vars, env: c.env });
          for (const x of r) { if (!isNode(x)) allNodes = false; out.push(x); }
        }
        cur = allNodes ? sortDocOrder(out) : out;
        continue;
      }
      if (first && c.item == null) throw new XPathError('XPDY0002', 'Context item is undefined for path step');
      const out = [];
      for (const node of cur) {
        if (!isNode(node)) throw new XPathError('XPTY0019', 'Path step applied to a non-node');
        let axisNodes = axisIterate(node, st.axis).filter(st.match);
        if (st.preds.length) axisNodes = applyPredicates(axisNodes, st.preds, c);
        for (const x of axisNodes) out.push(x);
      }
      const needSort = cur.length > 1 || REVERSE.has(st.axis);
      cur = needSort ? sortDocOrder(out) : out;
    }
    return cur;
  };
}

function axisIterate(n, axis) {
  const out = [];
  switch (axis) {
    case 'child':
      for (let x = n.firstChild; x; x = x.nextSibling) out.push(x);
      break;
    case 'attribute':
      if (n.nodeType === ELEMENT) return attributesOf(n);
      break;
    case 'self': out.push(n); break;
    case 'parent': { const p = parentOf(n); if (p) out.push(p); break; }
    case 'descendant-or-self': out.push(n); // fallthrough
    case 'descendant': {
      const walk = (x) => { for (let y = x.firstChild; y; y = y.nextSibling) { out.push(y); walk(y); } };
      walk(n);
      break;
    }
    case 'ancestor-or-self': out.push(n); // fallthrough
    case 'ancestor': { let p = parentOf(n); while (p) { out.push(p); p = parentOf(p); } break; }
    case 'following-sibling':
      if (n.nodeType !== ATTRIBUTE) for (let x = n.nextSibling; x; x = x.nextSibling) out.push(x);
      break;
    case 'preceding-sibling':
      if (n.nodeType !== ATTRIBUTE) for (let x = n.previousSibling; x; x = x.previousSibling) out.push(x);
      break;
    case 'following': {
      let x = n.nodeType === ATTRIBUTE ? n.ownerElement : n;
      if (n.nodeType === ATTRIBUTE && x.firstChild) {
        const walk = (y) => { for (let z = y.firstChild; z; z = z.nextSibling) { out.push(z); walk(z); } };
        walk(x);
      }
      while (x) {
        for (let s = x.nextSibling; s; s = s.nextSibling) {
          out.push(s);
          const walk = (y) => { for (let z = y.firstChild; z; z = z.nextSibling) { out.push(z); walk(z); } };
          walk(s);
        }
        x = parentOf(x);
      }
      break;
    }
    case 'preceding': {
      const ancestors = new Set();
      let p = parentOf(n);
      while (p) { ancestors.add(p); p = parentOf(p); }
      const me = docOrder(n);
      const all = [];
      const walk = (y) => { for (let z = y.firstChild; z; z = z.nextSibling) { all.push(z); walk(z); } };
      walk(rootOf(n));
      for (const z of all) if (docOrder(z) < me && !ancestors.has(z)) out.push(z);
      out.reverse();
      break;
    }
    case 'namespace':
      break;
  }
  return out;
}

function makeTest(test, axis, env) {
  const principal = axis === 'attribute' ? ATTRIBUTE : ELEMENT;
  if (test.kind === 'name') {
    let ns = null;
    if (test.ns === '*') return (x) => x.nodeType === principal;
    if (test.prefix) {
      ns = env.namespaces[test.prefix];
      if (ns === undefined) throw new XPathError('XPST0081', `Namespace prefix "${test.prefix}" is not declared`);
    }
    const local = test.local;
    return (x) => {
      if (x.nodeType !== principal) return false;
      if (local !== '*' && localNameOf(x) !== local) return false;
      const uri = x.namespaceURI || null;
      return uri === (ns || null) || (test.prefix === null && local === '*');
    };
  }
  switch (test.kind) {
    case 'node': return () => true;
    case 'text': return (x) => x.nodeType === TEXT || x.nodeType === CDATA;
    case 'comment': return (x) => x.nodeType === COMMENT;
    case 'processing-instruction': return (x) => x.nodeType === PI;
    case 'document-node': return (x) => x.nodeType === DOCUMENT;
    case 'element': case 'attribute': {
      const type = test.kind === 'element' ? ELEMENT : ATTRIBUTE;
      if (!test.arg || test.arg === '*') return (x) => x.nodeType === type;
      const nt = makeTest({ kind: 'name', ...splitQ(test.arg) }, test.kind === 'attribute' ? 'attribute' : 'child', env);
      return (x) => x.nodeType === type && nt(x);
    }
    default: return () => false;
  }
}
function splitQ(q) { const i = q.indexOf(':'); return i < 0 ? { prefix: null, local: q } : { prefix: q.slice(0, i), local: q.slice(i + 1) }; }

// ---------- function calls ----------
function compileCall(n, env) {
  const args = n.args.map((a) => compileNode(a, env));
  let name = n.name;
  let prefix = '';
  const i = name.indexOf(':');
  if (i >= 0) { prefix = name.slice(0, i); }
  // xs:TYPE(...) constructor functions
  if (prefix === 'xs' || (prefix && env.namespaces[prefix] === 'http://www.w3.org/2001/XMLSchema')) {
    const tn = 'xs:' + name.slice(i + 1);
    return (c) => {
      const a = atomize(args[0](c));
      if (!a.length) return [];
      if (a.length > 1) throw new XPathError('XPTY0004', `${tn}() called with a sequence of more than one item`);
      return [cast(a[0], tn)];
    };
  }
  const user = env.functions[name];
  if (user) {
    if (user.arity !== undefined && user.arity !== args.length) throw new XPathError('XPST0017', `Function ${name} expects ${user.arity} arguments`);
    return (c) => user.impl(c, args.map((a) => a(c)));
  }
  const local = FN_NS_PREFIXES.has(prefix) ? name.slice(i + 1) : name;
  const b = BUILTINS[local];
  if (!b || (prefix && !FN_NS_PREFIXES.has(prefix))) throw new XPathError('XPST0017', `Unknown function ${name}()`);
  if (b.min !== undefined && (args.length < b.min || args.length > (b.max ?? b.min))) throw new XPathError('XPST0017', `Function ${name}() called with ${args.length} arguments`);
  return (c) => b.fn(c, args);
}

export { XStr, XDbl, XDate, Dec, atomize, toStr, ebv };
