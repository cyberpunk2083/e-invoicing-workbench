import { h, mount, card, debounce, copyText } from '../dom.js';
import { pageHead } from '../app.js';
import { termsForPath } from '../../data/mapping.js';

export default {
  id: 'ublref', title: 'UBL Reference', icon: '📘', group: 'Reference',
  render(main, app) {
    const S = app.structure;
    let rootName = 'Invoice';
    const tree = h('div.tree');
    const detail = h('div.muted', 'Select an element to see its definition, cardinality and children.');
    const results = h('div');

    const show = (path, entry, typeName) => {
      const terms = termsForPath(path, rootName);
      const kids = typeName ? S.types[typeName] || [] : [];
      mount(detail, h('div',
        h('div.toolbar', h('strong.mono', { style: { fontSize: '15px' } }, entry.n), h('span.pill.neutral', `${entry.min}..${entry.max === -1 ? 'n' : entry.max}`), typeName ? h('span.pill.info', typeName) : h('span.pill.info', S.cbc[entry.n] || 'basic')),
        h('div.small.mono', path, ' ', h('button.btn.sm', { onclick: () => copyText(path, 'Path copied') }, 'Copy')),
        h('p', entry.d || S.typeDocs[typeName] || ''),
        terms.length ? h('div', h('strong', 'EN 16931: '), terms.map((t) => [h('span.tag', { onclick: () => app.navigate('mapping', { term: t.id }) }, t.id), ` ${t.name} (${t.card})  `])) : h('div.small.muted', 'Not bound to an EN 16931 business term (may be unused in Peppol BIS / EN 16931).'),
        kids.length ? h('div', { style: { marginTop: '10px' } }, h('strong', `Content model (${kids.length} elements, in sequence)`),
          h('table.t', h('tbody', kids.map((k) => h('tr', h('td.mono.small', k.n), h('td.nowrap.small', `${k.min}..${k.max === -1 ? 'n' : k.max}`), h('td.small.muted', (k.d || '').slice(0, 140))))))) : null));
    };

    const node = (entry, path, depth) => {
      const typeName = entry.n.startsWith('cac:') ? S.cac[entry.n] : null;
      const li = h('li', { class: typeName ? 'collapsed' : '' });
      const tg = h('span.tg', typeName ? '▸' : ' ');
      const terms = termsForPath(path, rootName);
      const nm = h('span.nm', entry.n);
      li.appendChild(h('span.row', tg, nm, h('span.muted', ` ${entry.min}..${entry.max === -1 ? 'n' : entry.max}`), terms.length ? h('span.bt', terms.map((t) => h('span.tag', t.id))) : null));
      let built = false;
      const ul = h('ul');
      li.appendChild(ul);
      const expand = () => { if (!built && typeName) { built = true; if (depth > 12) return; for (const k of S.types[typeName] || []) ul.appendChild(node(k, `${path}/${k.n}`, depth + 1)); } };
      tg.addEventListener('click', () => { expand(); li.classList.toggle('collapsed'); tg.textContent = li.classList.contains('collapsed') ? '▸' : '▾'; });
      nm.addEventListener('click', () => { tree.querySelectorAll('li.sel').forEach((x) => x.classList.remove('sel')); li.classList.add('sel'); show(path, entry, typeName); });
      return li;
    };

    const drawTree = () => {
      const rootType = S.roots[rootName];
      mount(tree, h('ul', h('li', h('span.row', h('span.tg', '▾'), h('span.nm', rootName), h('span.muted', ` ${rootType}`)),
        h('ul', (S.types[rootType] || []).map((k) => node(k, `/${rootName}/${k.n}`, 1))))));
    };

    // global search over all (type, element) pairs
    const index = [];
    for (const [tn, kids] of Object.entries(S.types)) for (const k of kids) index.push({ type: tn, ...k });
    const search = h('input.search', { type: 'search', placeholder: 'Search element name or definition…', oninput: debounce((e) => {
      const q = e.target.value.trim().toLowerCase();
      if (q.length < 2) { mount(results); return; }
      const hits = index.filter((x) => x.n.toLowerCase().includes(q) || (x.d || '').toLowerCase().includes(q)).slice(0, 100);
      mount(results, card(`Search results (${hits.length}${hits.length === 100 ? '+' : ''})`, h('table.t', h('tbody', hits.map((x) => {
        const tr = h('tr', { style: { cursor: 'pointer' } }, h('td.mono.small', x.n), h('td.small.muted', `in ${x.type}`), h('td.small', (x.d || '').slice(0, 120)));
        tr.addEventListener('click', () => show(`…/${x.type}/${x.n}`, x, x.n.startsWith('cac:') ? S.cac[x.n] : null));
        return tr;
      }))), { flush: true }));
    }, 250) });

    const rootSel = h('select', { onchange: (e) => { rootName = e.target.value; drawTree(); } }, h('option', 'Invoice'), h('option', 'CreditNote'));
    mount(main, pageHead('UBL Reference', `${S.version} – document structure, element definitions and cardinalities from the official OASIS schemas`),
      h('div.toolbar', rootSel, search, h('span.small.muted', `${Object.keys(S.types).length} aggregate types · ${Object.keys(S.cbc).length} basic components`)), results,
      h('div.split', card('Structure', h('div.scroll.h600', tree)), card('Element', detail)));
    drawTree();
  },
};
