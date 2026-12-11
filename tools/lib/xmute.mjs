// Minimal runner for KoSIT XML-Mutate test instances (used by the XRechnung Schematron tests).
// A test instance is a valid invoice with processing instructions such as
//
//   <?xmute mutator="code" values="A,B" schematron-invalid="xrubl:BR-DE-19" id="…" description="…"?>
//   <cbc:ID>…</cbc:ID>
//
// Each instruction applies to the element that follows it and produces one or more variants of the
// document; for every variant the listed rules must fire (schematron-invalid) or must not fire
// (schematron-valid). Supported mutators: identity, remove, empty, code (each on the element or,
// with attribute="…", on one of its attributes).
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const parse = (t) => new DOMParser({ onError: () => {} }).parseFromString(t, 'application/xml');
const attrs = (data) => Object.fromEntries(Array.from(data.matchAll(/([a-z-]+)\s*=\s*"([^"]*)"/g), (m) => [m[1], m[2]]));
const ruleList = (s) => (s || '').split(/[\s,]+/).filter(Boolean).map((r) => { const i = r.indexOf(':'); return { set: i > 0 ? r.slice(0, i) : '', id: i > 0 ? r.slice(i + 1) : r }; });

function pathOf(node) {
  const p = [];
  for (let n = node; n && n.nodeType !== 9; n = n.parentNode) {
    let i = 0;
    for (let s = n; s; s = s.previousSibling) if (s.nodeType === n.nodeType && s.nodeName === n.nodeName) i++;
    p.unshift(`${n.nodeType === 7 ? 'pi' : n.nodeName}[${i}]`);
  }
  return p;
}
function nodeAt(doc, p) {
  let n = doc;
  for (const step of p) {
    const [, name, idx] = /^(.*)\[(\d+)\]$/.exec(step);
    let i = 0, found = null;
    for (let c = n.firstChild; c; c = c.nextSibling) {
      const nm = c.nodeType === 7 ? 'pi' : c.nodeName;
      if ((c.nodeType === 1 || c.nodeType === 7) && nm === name && ++i === +idx) { found = c; break; }
    }
    if (!found) return null;
    n = found;
  }
  return n;
}
const nextElement = (n) => { for (let s = n.nextSibling; s; s = s.nextSibling) if (s.nodeType === 1) return s; return null; };

/** Expand one test instance into variants: [{id, description, valid:[{set,id}], invalid:[{set,id}], doc}] */
export function expandXmute(text) {
  const base = parse(text);
  const pis = [];
  const walk = (n) => { for (let c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 7 && c.target === 'xmute') pis.push(c); else if (c.nodeType === 1) walk(c); } };
  walk(base);
  const out = [];
  for (const pi of pis) {
    const a = attrs(pi.data);
    const where = pathOf(pi);
    const make = (mutate, suffix = '') => {
      const doc = parse(new XMLSerializer().serializeToString(base));
      const target = nextElement(nodeAt(doc, where));
      if (!target) return;
      mutate(target);
      out.push({ id: a.id + suffix, description: a.description || '', mutator: a.mutator, valid: ruleList(a['schematron-valid']), invalid: ruleList(a['schematron-invalid']), doc });
    };
    switch (a.mutator) {
      case 'identity': make(() => {}); break;
      // with attribute="…" these act on that attribute of the target element instead of the element
      case 'remove': make((t) => (a.attribute ? t.removeAttribute(a.attribute) : t.parentNode.removeChild(t))); break;
      case 'empty': make((t) => { if (a.attribute) t.setAttribute(a.attribute, ''); else while (t.firstChild) t.removeChild(t.firstChild); }); break;
      case 'code': {
        const values = (a.values || '').split(a.separator || ',').map((v) => v.trim());
        values.forEach((v, i) => make((t) => {
          if (a.attribute) t.setAttribute(a.attribute, v);
          else { while (t.firstChild) t.removeChild(t.firstChild); t.appendChild(t.ownerDocument.createTextNode(v)); }
        }, `#${i + 1}`));
        break;
      }
      default: out.push({ id: a.id, unsupported: a.mutator });
    }
  }
  return out;
}
