// ISO Schematron (queryBinding xslt2 / xpath2 / xslt) compiler and runner.
// Parses a .sch document, compiles all contexts/tests with the XPath 2.0
// engine and executes it against an XML DOM, producing SVRL-like results.
// Also interprets XSLT 2.0 <xsl:function> definitions used by Peppol rules
// (param / variable / sequence / choose / when / otherwise / if).
import { XPathEnv, evaluatePattern } from '../xpath2/evaluator.js';
import { parse } from '../xpath2/parser.js';
import { atomize, cast, isNode, ebv, toStr, XStr, XPathError, sortDocOrder, attributesOf, localNameOf, docOrder } from '../xpath2/types.js';
import { nodePath } from '../core/xml.js';

const SCH = 'http://purl.oclc.org/dsdl/schematron';
const XSL = 'http://www.w3.org/1999/XSL/Transform';

const kids = (el, ns, name) => Array.from(el.childNodes).filter((c) => c.nodeType === 1 && c.namespaceURI === ns && (!name || localNameOf(c) === name));

/**
 * Compile a Schematron document.
 * @param {Document} schDoc parsed .sch
 * @param {{phase?: string, sourceName?: string}} opts
 */
export function compileSchematron(schDoc, opts = {}) {
  const root = schDoc.documentElement;
  if (!root || root.namespaceURI !== SCH || localNameOf(root) !== 'schema') throw new Error('Not an ISO Schematron schema (expected sch:schema root in namespace ' + SCH + ')');
  const namespaces = {};
  for (const ns of kids(root, SCH, 'ns')) namespaces[ns.getAttribute('prefix')] = ns.getAttribute('uri');

  const env = new XPathEnv({ namespaces });
  const title = (kids(root, SCH, 'title')[0] && toText(kids(root, SCH, 'title')[0])) || opts.sourceName || 'Schematron';

  // user functions (XSLT 2.0)
  for (const f of kids(root, XSL, 'function')) {
    const fn = compileXslFunction(f, env);
    env.functions[fn.name] = fn;
  }
  const issues = [];
  for (const fn of Object.values(env.functions)) {
    try { fn.precompile(); } catch (e) { issues.push({ kind: 'function', id: fn.name, message: e.message }); }
  }

  const globalLets = kids(root, SCH, 'let').map((l) => ({ name: l.getAttribute('name'), expr: l.getAttribute('value') }));

  // phases
  const phases = kids(root, SCH, 'phase').map((p) => ({ id: p.getAttribute('id'), active: kids(p, SCH, 'active').map((a) => a.getAttribute('pattern')) }));
  const phaseId = opts.phase || root.getAttribute('defaultPhase') || '#ALL';
  const activePhase = phases.find((p) => p.id === phaseId);

  const patterns = [];
  const allPatterns = kids(root, SCH, 'pattern');
  // abstract patterns / rules are not used in the EN 16931 artefacts; support plain ones
  allPatterns.forEach((p, pi) => {
    const id = p.getAttribute('id') || `pattern-${pi + 1}`;
    const isActive = !activePhase || activePhase.active.includes(id);
    const lets = kids(p, SCH, 'let').map((l) => ({ name: l.getAttribute('name'), expr: l.getAttribute('value') }));
    const rules = [];
    for (const r of kids(p, SCH, 'rule')) {
      const context = r.getAttribute('context');
      const rule = {
        context,
        flag: r.getAttribute('flag') || null,
        lets: kids(r, SCH, 'let').map((l) => ({ name: l.getAttribute('name'), expr: l.getAttribute('value') })),
        checks: [],
        error: null,
      };
      try { rule.match = compileContext(context, env); } catch (e) { rule.error = e.message; issues.push({ kind: 'context', context, message: e.message }); }
      for (const l of rule.lets) {
        try { env.compile(l.expr); } catch (e) { rule.error = rule.error || e.message; issues.push({ kind: 'let', context, message: `$${l.name}: ${e.message}` }); }
      }
      for (const a of [...kids(r, SCH, 'assert'), ...kids(r, SCH, 'report')]) {
        const check = {
          kind: localNameOf(a),
          id: a.getAttribute('id') || '',
          flag: a.getAttribute('flag') || rule.flag || 'error',
          test: a.getAttribute('test'),
          role: a.getAttribute('role') || null,
          messageParts: messageParts(a),
          context,
          pattern: id,
          error: null,
        };
        check.message = check.messageParts.map((m) => (typeof m === 'string' ? m : `{${m.select || 'name()'}}`)).join('').replace(/\s+/g, ' ').trim();
        if (!check.id) { const m = /^\[([A-Za-z0-9-]+)\]/.exec(check.message); if (m) check.id = m[1]; }
        try { env.compile(check.test); } catch (e) { check.error = e.message; issues.push({ kind: 'test', id: check.id, context, message: e.message }); }
        rule.checks.push(check);
      }
      rules.push(rule);
    }
    patterns.push({ id, active: isActive, lets, rules });
  });

  return {
    title, namespaces, env, globalLets, phases, patterns, issues,
    sourceName: opts.sourceName || title,
    get checks() { return patterns.flatMap((p) => p.rules.flatMap((r) => r.checks)); },
  };
}

function toText(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); }

function messageParts(a) {
  const parts = [];
  for (let c = a.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3 || c.nodeType === 4) parts.push(c.nodeValue);
    else if (c.nodeType === 1) {
      const ln = localNameOf(c);
      if (ln === 'value-of') parts.push({ select: c.getAttribute('select') });
      else if (ln === 'name') parts.push({ select: c.getAttribute('path') ? `name(${c.getAttribute('path')})` : 'name()' });
      else parts.push(toText(c));
    }
  }
  return parts;
}

/** Compile a rule context (XSLT match pattern) into a function returning matching nodes in a document. */
function compileContext(context, env) {
  parse(context); // syntax check of the whole pattern
  // A relative match pattern "a/b" matches b children of a anywhere in the
  // document, i.e. the node set selected by "//a/b"; absolute ones as-is.
  const compiled = splitTopLevelUnion(context).map((p) => {
    const t = p.trim();
    return env.compile(t.startsWith('/') ? t : '//' + t);
  });
  return (doc, vars = {}) => {
    const out = [];
    for (const f of compiled) {
      const r = evaluatePattern(() => f({ item: doc, pos: 1, size: 1, vars, env }));
      for (const x of r) if (isNode(x)) out.push(x);
    }
    return sortDocOrder(out);
  };
}

/** Split an XPath expression on top-level '|' (outside brackets, parentheses and strings). */
export function splitTopLevelUnion(expr) {
  const parts = [];
  let depth = 0, cur = '', q = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth--;
    if (ch === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

// ---------- XSLT function interpretation ----------
function compileXslFunction(f, env) {
  const name = f.getAttribute('name');
  const params = kids(f, XSL, 'param').map((p) => ({ name: p.getAttribute('name'), as: p.getAttribute('as') || null }));
  // Compiled lazily: functions may reference functions declared later (or themselves).
  let compiledBody = null;
  const precompile = () => {
    if (!compiledBody) compiledBody = compileXslBody(Array.from(f.childNodes).filter((x) => x.nodeType === 1 && localNameOf(x) !== 'param'), env);
    return compiledBody;
  };
  const body = (c) => precompile()(c);
  return {
    name,
    precompile,
    arity: params.length,
    params,
    impl: (c, args) => {
      // like XSLT, a function sees its parameters and the global variables (set by runSchematron)
      const vars = Object.create(env.globals || null);
      params.forEach((p, i) => { vars[p.name] = convertParam(args[i], p.as, name); });
      return body({ item: undefined, pos: 1, size: 1, vars, env });
    },
  };
}

/** Occurrence indicator of a sequence type: '' (exactly one), '?', '*' or '+'. */
function occurrence(as) {
  const t = as.trim();
  if (/^empty-sequence\(\)$/.test(t)) return '0';
  return /[?*+]$/.test(t) ? t.slice(-1) : '';
}

function convertParam(seq, as, fname = 'function') {
  if (!as) return seq;
  // Cardinality of the declared type is checked like Saxon does (XPTY0004), e.g. a param "xs:string?"
  // given two nodes is a type error that stops the whole validation.
  const occ = occurrence(as), n = seq.length;
  if ((occ === '' && n !== 1) || (occ === '?' && n > 1) || (occ === '+' && n < 1) || (occ === '0' && n))
    throw new XPathError('XPTY0004', `Required cardinality of argument of ${fname}() is ${({ '': 'exactly one', '?': 'zero or one', '+': 'one or more', 0: 'empty' })[occ]}; supplied value contains ${n} items`);
  const m = /^(xs:[A-Za-z]+)([?*+]?)$/.exec(as.trim());
  if (!m) return seq;
  const type = m[1];
  if (type === 'xs:anyAtomicType') return atomize(seq);
  return atomize(seq).map((v) => (v instanceof XStr && v.untyped ? cast(v, type) : (type === 'xs:string' && !(v instanceof XStr) ? cast(v, type) : v)));
}

function compileXslBody(nodes, env) {
  const steps = nodes.map((n) => {
    const ln = localNameOf(n);
    if (ln === 'variable') {
      const sel = n.getAttribute('select');
      const elementKids = Array.from(n.childNodes).filter((c) => c.nodeType === 1);
      let f;
      if (sel) f = env.compile(sel);
      else if (elementKids.length) f = compileXslBody(elementKids, env);
      else {
        // literal text content: a temporary tree whose string value is the text
        const text = new XStr(n.textContent || '', 'xs:untypedAtomic');
        f = () => [text];
      }
      const as = n.getAttribute('as');
      return { kind: 'var', name: n.getAttribute('name'), f, as };
    }
    if (ln === 'sequence' || ln === 'value-of') {
      const f = env.compile(n.getAttribute('select'));
      return { kind: 'out', f, str: ln === 'value-of' };
    }
    if (ln === 'choose') {
      const whens = kids(n, XSL, 'when').map((w) => ({ test: env.compile(w.getAttribute('test')), body: compileXslBody(Array.from(w.childNodes).filter((c) => c.nodeType === 1), env) }));
      const ow = kids(n, XSL, 'otherwise')[0];
      const other = ow ? compileXslBody(Array.from(ow.childNodes).filter((c) => c.nodeType === 1), env) : () => [];
      return { kind: 'out', f: (c) => { for (const w of whens) if (ebv(w.test(c))) return w.body(c); return other(c); } };
    }
    if (ln === 'if') {
      const t = env.compile(n.getAttribute('test'));
      const b = compileXslBody(Array.from(n.childNodes).filter((c) => c.nodeType === 1), env);
      return { kind: 'out', f: (c) => (ebv(t(c)) ? b(c) : []) };
    }
    throw new Error(`Unsupported XSLT instruction xsl:${ln} in function`);
  });
  return (c) => {
    let ctx = c;
    const out = [];
    for (const s of steps) {
      if (s.kind === 'var') {
        const vars = Object.create(ctx.vars);
        vars[s.name] = convertParam(s.f(ctx), s.as);
        ctx = { ...ctx, vars };
      } else {
        const r = s.f(ctx);
        if (s.str) out.push(new XStr(atomize(r).map(toStr).join(' ')));
        else for (const x of r) out.push(x);
      }
    }
    return out;
  };
}

// ---------- execution ----------
/**
 * Run a compiled schematron against a document.
 * @returns {{results: Array, fired: number, errors: Array, durationMs: number}}
 */
export function runSchematron(compiled, doc, { onlyIds = null } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { env } = compiled;
  const results = [];
  const errors = [];
  let fired = 0;

  // global lets: lazily evaluated with the document node as context
  const gvars = Object.create(null);
  for (const l of compiled.globalLets) {
    let cache;
    const f = env.compile(l.expr);
    gvars[l.name] = () => { if (!cache) cache = f({ item: doc, pos: 1, size: 1, vars: gvars, env }); return cache; };
  }
  // Pattern-level lets are global variables in the reference implementations (the ISO skeleton and
  // SchXslt compile them to top-level xsl:variable), so other patterns can use them too – XRechnung
  // declares all its variables in one "variable-pattern". Each pattern still sees its own lets first.
  for (const p of compiled.patterns) {
    for (const l of p.lets) {
      if (l.name in gvars) continue;
      const f = env.compile(l.expr);
      let cache;
      gvars[l.name] = () => { if (!cache) cache = f({ item: doc, pos: 1, size: 1, vars: gvars, env }); return cache; };
    }
  }

  env.globals = gvars;
  for (const p of compiled.patterns) {
    if (!p.active) continue;
    let pvars = gvars;
    if (p.lets.length) {
      pvars = Object.create(gvars);
      for (const l of p.lets) { const f = env.compile(l.expr); let cache; pvars[l.name] = () => cache || (cache = f({ item: doc, pos: 1, size: 1, vars: pvars, env })); }
    }
    const firedNodes = new Set();
    for (const rule of p.rules) {
      if (rule.error) { errors.push({ context: rule.context, message: rule.error }); continue; }
      let nodes;
      try { nodes = rule.match(doc, pvars); } catch (e) { errors.push({ context: rule.context, message: e.message }); continue; }
      for (const node of nodes) {
        if (firedNodes.has(node)) continue;
        firedNodes.add(node);
        fired++;
        let vars = pvars;
        if (rule.lets.length) {
          vars = Object.create(pvars);
          try {
            for (const l of rule.lets) vars[l.name] = env.evaluate(l.expr, node, vars);
          } catch (e) { errors.push({ context: rule.context, message: `let: ${e.message}`, location: nodePath(node) }); continue; }
        }
        for (const ch of rule.checks) {
          if (onlyIds && !onlyIds.has(ch.id)) continue;
          if (ch.error) continue;
          let ok;
          try {
            const b = ebv(env.evaluate(ch.test, node, vars));
            ok = ch.kind === 'assert' ? b : !b;
          } catch (e) {
            errors.push({ id: ch.id, context: rule.context, test: ch.test, message: e.message, location: nodePath(node) });
            results.push({ ...resultBase(ch, node), flag: 'fatal', message: `Rule could not be evaluated: ${e.message}`, engineError: true });
            continue;
          }
          if (!ok) {
            let message = ch.message;
            if (ch.messageParts.some((m) => typeof m !== 'string')) {
              message = ch.messageParts.map((m) => {
                if (typeof m === 'string') return m;
                try { return env.evaluateString(m.select, node, vars); } catch { return ''; }
              }).join('').replace(/\s+/g, ' ').trim();
            }
            results.push({ ...resultBase(ch, node), message });
          }
        }
      }
    }
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { results, fired, errors, durationMs: t1 - t0 };
}

function resultBase(ch, node) {
  return { id: ch.id, flag: normalizeFlag(ch.flag), kind: ch.kind, test: ch.test, context: ch.context, pattern: ch.pattern, location: nodePath(node), node, order: docOrder(node) };
}

export function normalizeFlag(f) {
  const v = (f || 'error').toLowerCase();
  if (v === 'fatal' || v === 'error') return 'fatal';
  if (v === 'warning' || v === 'warn') return 'warning';
  return 'information';
}

/** Extract a flat rule catalogue (for the rule explorer) without executing. */
export function ruleCatalogue(compiled, source) {
  return compiled.checks.map((c) => ({
    id: c.id, flag: normalizeFlag(c.flag), context: c.context, test: c.test, message: c.message,
    source, pattern: c.pattern, executable: !c.error, error: c.error,
    terms: Array.from(new Set((c.message.match(/\b(BT|BG)-\d+[a-z]?\b/g) || []))),
  }));
}

export { attributesOf };
