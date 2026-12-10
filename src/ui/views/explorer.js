import { h, mount, card, copyText, pill, debounce, table } from '../dom.js';
import { pageHead, needDocument } from '../app.js';
import { xmlTree, sourceView, issueMarks } from '../xmlview.js';
import { nodePath, lineOf, prefixedName, childElements, directText, NS, prettyPrint } from '../../core/xml.js';
import { XPathEnv } from '../../xpath2/evaluator.js';
import { isNode, toStr, typeName } from '../../xpath2/types.js';
import { termsForPath, rulesForElement } from '../../data/mapping.js';

const XP_NS = { cac: NS.cac, cbc: NS.cbc, ubl: NS.inv, inv: NS.inv, cn: NS.cn, ext: NS.ext };

export default {
  id: 'explorer', title: 'XML Explorer', icon: '🌳', group: 'Workbench',
  render(main, app) {
    let lastExpr = '//cac:InvoiceLine/cbc:LineExtensionAmount';
    const draw = () => {
      const c = app.current;
      if (!c?.dom) { mount(main, pageHead('XML Explorer', 'Browse any XML document as a tree, run XPath 2.0, inspect element semantics'), c?.error ? h('div.verdict.bad', c.error) : null, needDocument(app, 'Load any XML document.')); return; }
      const docType = c.dom.documentElement.localName === 'CreditNote' ? 'CreditNote' : 'Invoice';
      const detail = h('div.muted', 'Select an element in the tree.');
      const catalogue = () => app.registry.list().filter((s) => s.enabled).flatMap((s) => { try { return app.registry.catalogue(s.id); } catch { return []; } });

      const showNode = (el) => {
        const path = nodePath(el);
        const terms = termsForPath(path, docType);
        const def = app.current?.type?.syntax === 'UBL' ? elementDefinition(app.structure, el) : '';
        const rel = rulesForElement(catalogue(), prefixedName(el)).slice(0, 30);
        const issues = (app.report?.issues || []).filter((i) => i.node === el || (i.node && i.node.ownerElement === el));
        mount(detail, h('div',
          h('dl.kv', h('dt', 'Element'), h('dd.mono', prefixedName(el)), h('dt', 'Namespace'), h('dd.mono.small', el.namespaceURI || '(none)'),
            h('dt', 'XPath'), h('dd.mono.small', path, ' ', h('button.btn.sm', { onclick: () => copyText(path, 'XPath copied') }, 'Copy')),
            h('dt', 'Line'), h('dd', String(lineOf(el) ?? '—')),
            h('dt', 'Children'), h('dd', String(childElements(el).length)),
            !childElements(el).length ? [h('dt', 'Value'), h('dd.mono', directText(el))] : null,
            Array.from(el.attributes).filter((a) => !a.nodeName.startsWith('xmlns')).map((a) => [h('dt', `@${a.nodeName}`), h('dd.mono', a.nodeValue)])),
          terms.length ? h('div', { style: { marginTop: '10px' } }, h('strong', 'EN 16931 business terms'), terms.map((t) => h('div', { style: { margin: '4px 0' } },
            h('span.tag', { onclick: () => app.navigate('mapping', { term: t.id }) }, t.id), ' ', h('strong', t.name), ` (${t.card})`, t.desc ? h('div.small.muted', t.desc) : null))) : null,
          def ? h('div', { style: { marginTop: '10px' } }, h('strong', 'UBL 2.1 definition'), h('div.small', def)) : null,
          issues.length ? h('div', { style: { marginTop: '10px' } }, h('strong', 'Validation findings here'), issues.map((i) => h('div.small', pill(i.flag, i.id), ' ', i.message))) : null,
          rel.length ? h('div', { style: { marginTop: '10px' } }, h('strong', `Rules referencing ${prefixedName(el)} (${rel.length})`),
            rel.map((r) => h('div.small', { style: { margin: '3px 0', cursor: 'pointer' }, onclick: () => app.navigate('rules', { rule: r.id }) }, pill(r.flag, r.id), ' ', r.message.replace(/^\[[^\]]+\]-?/, '').slice(0, 140)))) : null,
          h('div', { style: { marginTop: '10px' } }, h('button.btn.sm', { onclick: () => copyText(prettyPrint(el), 'Element XML copied') }, 'Copy element XML'))));
      };

      const tree = xmlTree(c.dom, { onSelect: showNode, marks: app.report ? issueMarks(app.report.issues) : new Map(), expandDepth: 2 });
      const treeBox = h('div.scroll.h600', tree);

      // search
      const results = h('div.small.muted');
      const search = h('input.search', { type: 'search', placeholder: 'Find element name or text…', oninput: debounce((e) => {
        const q = e.target.value.trim().toLowerCase();
        if (!q) { results.textContent = ''; return; }
        const hits = [];
        const walk = (el) => { if (hits.length > 200) return; if (prefixedName(el).toLowerCase().includes(q) || (!childElements(el).length && directText(el).toLowerCase().includes(q))) hits.push(el); childElements(el).forEach(walk); };
        walk(c.dom.documentElement);
        mount(results, `${hits.length}${hits.length > 200 ? '+' : ''} match(es): `, hits.slice(0, 40).map((el) => h('span.tag', { style: { margin: '2px' }, onclick: () => { tree.reveal(el); showNode(el); } }, `${prefixedName(el)}${lineOf(el) ? ':' + lineOf(el) : ''}`)));
      }, 250) });

      // XPath
      const env = new XPathEnv({ namespaces: { ...XP_NS, ...docNamespaces(c.dom) } });
      const xpOut = h('div');
      const xpIn = h('textarea', { rows: 3, value: lastExpr, spellcheck: 'false' });
      const run = () => {
        lastExpr = xpIn.value;
        try {
          const t0 = performance.now();
          const res = env.evaluate(xpIn.value, c.dom);
          const ms = (performance.now() - t0).toFixed(1);
          mount(xpOut, h('div.small.muted', `${res.length} item(s) · ${ms} ms`), h('div.scroll.h400', table([
            { label: '#', render: (x) => x.i },
            { label: 'Type', render: (x) => (isNode(x.v) ? (x.v.nodeType === 2 ? 'attribute' : x.v.nodeType === 1 ? 'element' : 'node') : typeName(x.v)) },
            { label: 'Value', render: (x) => (isNode(x.v) && x.v.nodeType === 1 && childElements(x.v).length ? h('span.mono', `<${prefixedName(x.v)}> (${childElements(x.v).length} children)`) : h('span.mono', toStr(x.v))) },
            { label: 'Location', render: (x) => (isNode(x.v) ? h('span.mono.small', nodePath(x.v)) : '') },
          ], res.slice(0, 1000).map((v, i) => ({ v, i: i + 1 })), { onRow: (x) => { if (isNode(x.v)) { const el = x.v.nodeType === 2 ? x.v.ownerElement : x.v.nodeType === 1 ? x.v : x.v.parentNode; tree.reveal(el); showNode(el); } } })));
        } catch (e) { mount(xpOut, h('div.verdict.bad', e.message)); }
      };
      xpIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
      const examples = ['count(//cac:InvoiceLine)', 'sum(//cac:InvoiceLine/cbc:LineExtensionAmount/xs:decimal(.))', '//cac:TaxSubtotal[cac:TaxCategory/cbc:ID = "S"]/cbc:TaxAmount',
        'for $l in //cac:InvoiceLine return concat($l/cbc:ID, ": ", $l/cac:Item/cbc:Name)', 'distinct-values(//@currencyID)', '//*[not(*) and normalize-space(.) = ""]'];

      const srcBtn = h('button.btn.sm', { onclick: () => { const sv = sourceView(c.text); sv.style.maxHeight = '64vh'; mount(treeBox, sv); } }, 'Source');
      mount(main, pageHead('XML Explorer', `${c.name} · ${c.type.label}`, [h('button.btn', { onclick: () => copyText(prettyPrint(c.dom), 'Pretty-printed XML copied') }, 'Copy pretty XML')]),
        h('div.split',
          card('Document tree', h('div', h('div.toolbar', search, h('button.btn.sm', { onclick: () => { mount(treeBox, tree); tree.expandAll(); } }, 'Expand all'), h('button.btn.sm', { onclick: () => { mount(treeBox, tree); tree.collapseAll(); } }, 'Collapse all'), srcBtn), results, treeBox)),
          h('div', card('Element details', detail),
            card('XPath 2.0 query', h('div', xpIn, h('div.toolbar', { style: { marginTop: '6px' } }, h('button.btn.primary.sm', { onclick: run }, 'Evaluate'), h('span.small.muted', 'Ctrl+Enter · prefixes: cac, cbc, ubl, cn, ext, xs')),
              h('div.toolbar', examples.map((x) => h('span.tag', { onclick: () => { xpIn.value = x; run(); } }, x.length > 42 ? x.slice(0, 40) + '…' : x))), xpOut)))));
    };
    draw();
    return app.on(draw);
  },
};

function docNamespaces(doc) {
  const ns = {};
  const walk = (el, depth) => {
    for (const a of Array.from(el.attributes)) if (a.nodeName.startsWith('xmlns:')) ns[a.nodeName.slice(6)] = a.nodeValue;
    if (depth < 2) childElements(el).forEach((c) => walk(c, depth + 1));
  };
  walk(doc.documentElement, 0);
  return ns;
}

function elementDefinition(structure, el) {
  const parent = el.parentNode;
  if (!parent || parent.nodeType !== 1) return structure.typeDocs[structure.roots[el.localName]] || '';
  const ptype = parent.parentNode && parent.parentNode.nodeType === 9 ? structure.roots[parent.localName] : structure.cac[prefixedName(parent)];
  const entry = (structure.types[ptype] || []).find((m) => m.n === prefixedName(el));
  return entry ? `${entry.d} (${entry.min}..${entry.max === -1 ? 'n' : entry.max})` : '';
}
