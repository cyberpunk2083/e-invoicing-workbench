// XML comparison: a structural diff (matching elements by qualified name and
// occurrence) and a line-based LCS diff of the canonicalised documents.
import { childElements, directText, prefixedName, nodePath, prettyPrint } from '../core/xml.js';

/**
 * Structural comparison.
 * @returns {Array<{kind:'added'|'removed'|'changed'|'attr', path, left?, right?, detail?}>}
 */
export function structuralDiff(docA, docB, opts = {}) {
  const { ignoreWhitespace = true, ignoreOrder = false, ignorePaths = [] } = opts;
  const out = [];
  const norm = (s) => (ignoreWhitespace ? s.replace(/\s+/g, ' ').trim() : s);
  const skip = (p) => ignorePaths.some((ip) => ip && p.includes(ip));

  const walk = (a, b, path) => {
    if (skip(path)) return;
    // attributes
    const attrs = new Set([...attrNames(a), ...attrNames(b)]);
    for (const n of attrs) {
      const va = a.getAttribute(n), vb = b.getAttribute(n);
      const ha = a.hasAttribute(n), hb = b.hasAttribute(n);
      if (!ha) out.push({ kind: 'added', path: `${path}/@${n}`, right: vb });
      else if (!hb) out.push({ kind: 'removed', path: `${path}/@${n}`, left: va });
      else if (norm(va) !== norm(vb)) out.push({ kind: 'changed', path: `${path}/@${n}`, left: va, right: vb });
    }
    const ka = childElements(a), kb = childElements(b);
    if (!ka.length && !kb.length) {
      const ta = norm(directText(a)), tb = norm(directText(b));
      if (ta !== tb) out.push({ kind: 'changed', path, left: ta, right: tb });
      return;
    }
    // group by name
    const groups = new Map();
    const add = (el, side) => {
      const k = `${el.namespaceURI}|${el.localName}`;
      if (!groups.has(k)) groups.set(k, { a: [], b: [] });
      groups.get(k)[side].push(el);
    };
    ka.forEach((e) => add(e, 'a'));
    kb.forEach((e) => add(e, 'b'));
    for (const { a: la, b: lb } of groups.values()) {
      let pairsA = la, pairsB = lb;
      if (ignoreOrder && la.length > 1) {
        const key = (e) => canonical(e, norm);
        const used = new Set();
        const matchedA = [], matchedB = [], restA = [];
        for (const e of la) {
          const i = lb.findIndex((x, j) => !used.has(j) && key(x) === key(e));
          if (i >= 0) { used.add(i); matchedA.push(e); matchedB.push(lb[i]); } else restA.push(e);
        }
        const restB = lb.filter((_, j) => !used.has(j));
        pairsA = [...matchedA, ...restA];
        pairsB = [...matchedB, ...restB];
      }
      const n = Math.max(pairsA.length, pairsB.length);
      for (let i = 0; i < n; i++) {
        const ea = pairsA[i], eb = pairsB[i];
        const name = prefixedName(ea || eb);
        const p = `${path}/${name}${n > 1 ? `[${i + 1}]` : ''}`;
        if (!ea) out.push({ kind: 'added', path: p, right: summary(eb), node: eb });
        else if (!eb) out.push({ kind: 'removed', path: p, left: summary(ea), node: ea });
        else walk(ea, eb, p);
      }
    }
    if (!ignoreOrder) {
      const seqA = ka.map(prefixedName).join(','), seqB = kb.map(prefixedName).join(',');
      if (seqA !== seqB && sameMultiset(ka, kb)) out.push({ kind: 'order', path, detail: 'Child elements appear in a different order' });
    }
  };
  const ra = docA.documentElement, rb = docB.documentElement;
  if (ra.localName !== rb.localName || ra.namespaceURI !== rb.namespaceURI) {
    out.push({ kind: 'changed', path: '/', left: `{${ra.namespaceURI}}${ra.localName}`, right: `{${rb.namespaceURI}}${rb.localName}`, detail: 'Different root elements' });
  }
  walk(ra, rb, '/' + prefixedName(ra));
  return out;
}

function attrNames(el) {
  return Array.from(el.attributes).map((a) => a.nodeName).filter((n) => n !== 'xmlns' && !n.startsWith('xmlns:'));
}
function summary(el) {
  const kids = childElements(el);
  if (!kids.length) return directText(el).trim();
  return `<${prefixedName(el)}> with ${kids.length} child element(s)`;
}
function canonical(el, norm) {
  const kids = childElements(el);
  const at = attrNames(el).sort().map((n) => `${n}=${el.getAttribute(n)}`).join(';');
  if (!kids.length) return `${el.localName}[${at}]${norm(directText(el))}`;
  return `${el.localName}[${at}](${kids.map((k) => canonical(k, norm)).sort().join('|')})`;
}
function sameMultiset(a, b) {
  const x = a.map(prefixedName).sort().join(','), y = b.map(prefixedName).sort().join(',');
  return x === y;
}

/** Line diff (Myers-style LCS, O(n·m) with a cap) of two pretty-printed documents. */
export function lineDiff(textA, textB) {
  const a = textA.split('\n'), b = textB.split('\n');
  const n = a.length, m = b.length;
  if (n * m > 25e6) return [{ type: 'info', text: 'Documents too large for a line diff; use the structural comparison.' }];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ type: 'same', a: i + 1, b: j + 1, text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'del', a: i + 1, text: a[i] }); i++; }
    else { out.push({ type: 'add', b: j + 1, text: b[j] }); j++; }
  }
  while (i < n) { out.push({ type: 'del', a: i + 1, text: a[i] }); i++; }
  while (j < m) { out.push({ type: 'add', b: j + 1, text: b[j] }); j++; }
  return out;
}

export function canonicalText(doc) { return prettyPrint(doc); }
export { nodePath };
