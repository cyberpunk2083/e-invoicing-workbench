import { h, mount, card, debounce, pill, download, copyText } from '../dom.js';
import { pageHead } from '../app.js';
import { flattenModel } from '../../data/en16931.js';
import { rulesForTerm } from '../../data/mapping.js';
import { XPathEnv } from '../../xpath2/evaluator.js';
import { toStr } from '../../xpath2/types.js';
import { NS } from '../../core/xml.js';

const env = new XPathEnv({ namespaces: { cac: NS.cac, cbc: NS.cbc } });
const state = { q: '', onlyPresent: false, docType: 'Invoice' };

export default {
  id: 'mapping', title: 'Mapping Explorer', icon: '🔗', group: 'Reference',
  render(main, app, params) {
    const doc = app.current?.dom && app.current.type?.syntax === 'UBL' ? app.current.dom : null;
    if (doc) state.docType = doc.documentElement.localName === 'CreditNote' ? 'CreditNote' : 'Invoice';
    if (params.term) state.q = params.term;
    const terms = flattenModel(state.docType);
    const catalogue = app.registry.list().filter((s) => s.enabled).flatMap((s) => { try { return app.registry.catalogue(s.id); } catch { return []; } });
    const valueOf = (t) => {
      if (!doc || t.group) return null;
      try {
        const expr = t.absPath.replace(/^\/(Invoice|CreditNote)/, '/*');
        return env.evaluate(expr, doc).map(toStr).map((s) => s.trim()).filter(Boolean);
      } catch { return null; }
    };
    const detail = h('div.muted', 'Select a business term or group.');
    const body = h('tbody');

    const showTerm = (t) => {
      const rules = rulesForTerm(catalogue, t.id);
      const vals = valueOf(t);
      mount(detail, h('div',
        h('div.toolbar', h('strong.mono', { style: { fontSize: '16px' } }, t.id), h('strong', t.name), pill('neutral', t.card), t.type ? pill('info', t.type) : null),
        t.desc ? h('p', t.desc) : null,
        h('div', h('strong', 'UBL XPath: '), h('span.mono.small', t.absPath), ' ', h('button.btn.sm', { onclick: () => copyText(t.absPath, 'XPath copied') }, 'Copy')),
        t.parent ? h('div.small.muted', `Parent group: ${t.parent}`) : null,
        vals ? h('div', { style: { marginTop: '8px' } }, h('strong', 'Value in current document: '), vals.length ? vals.slice(0, 20).map((v) => h('div.mono.small', v)) : h('span.muted', 'not present')) : null,
        h('div', { style: { marginTop: '10px' } }, h('strong', `Business rules referring to ${t.id} (${rules.length})`),
          rules.slice(0, 80).map((r) => h('div.small', { style: { margin: '4px 0', cursor: 'pointer' }, onclick: () => app.navigate('rules', { rule: r.id }) }, pill(r.flag, r.id), ' ', r.message.replace(/^\[[^\]]+\]-?\s*/, '').slice(0, 180))))));
    };

    const draw = () => {
      const q = state.q.toLowerCase();
      const rows = terms.filter((t) => !q || `${t.id} ${t.name} ${t.absPath} ${t.desc || ''}`.toLowerCase().includes(q));
      body.innerHTML = '';
      for (const t of rows) {
        const vals = valueOf(t);
        if (state.onlyPresent && (!vals || !vals.length)) continue;
        const n = rulesForTerm(catalogue, t.id).length;
        const tr = h('tr', { class: t.id === params.term ? 'sel' : '', style: { cursor: 'pointer' } },
          h(`td.nowrap${t.group ? '.grp' : ''}`, { style: { paddingLeft: `${10 + t.depth * 16}px` } }, h('span.mono', t.id)),
          h(`td${t.group ? '.grp' : ''}`, t.name), h('td.nowrap', t.card), h('td.mono.small.wrap', t.absPath.replace(/^\/(Invoice|CreditNote)/, '')),
          h('td.num', n || ''), doc ? h('td.small.wrap', vals == null ? '' : vals.length ? vals.slice(0, 2).join(' | ').slice(0, 60) : h('span.muted', '—')) : null);
        tr.addEventListener('click', () => { body.querySelectorAll('tr.sel').forEach((x) => x.classList.remove('sel')); tr.classList.add('sel'); showTerm(t); });
        body.appendChild(tr);
      }
    };

    mount(main, pageHead('Mapping Explorer', 'EN 16931 semantic model ↔ UBL 2.1 syntax binding ↔ business rules ↔ values in the current document', [
      h('button.btn', { onclick: () => download(`en16931-ubl-${state.docType.toLowerCase()}-mapping.csv`, ['term,name,cardinality,data type,ubl xpath,description', ...terms.map((t) => [t.id, t.name, t.card, t.type || '', t.absPath, t.desc || ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\r\n'), 'text/csv') }, 'Export mapping CSV'),
    ]),
    h('div.toolbar',
      h('input.search', { type: 'search', placeholder: 'Search BT/BG, name or XPath…', value: state.q, oninput: debounce((e) => { state.q = e.target.value; draw(); }, 200) }),
      h('select', { onchange: (e) => { state.docType = e.target.value; app.render(); } }, ['Invoice', 'CreditNote'].map((d) => h('option', { selected: state.docType === d }, d))),
      doc ? h('label.small', h('input', { type: 'checkbox', checked: state.onlyPresent, onchange: (e) => { state.onlyPresent = e.target.checked; draw(); } }), ' Only terms present in current document') : h('span.small.muted', 'Load a document to see its values.')),
    h('div.split',
      card(`EN 16931 terms (${terms.length})`, h('div.scroll.h600', h('table.t.model-tree', h('thead', h('tr', h('th', 'Term'), h('th', 'Name'), h('th', 'Card.'), h('th', 'UBL path'), h('th', 'Rules'), doc ? h('th', 'Value') : null)), body)), { flush: true }),
      card('Details', detail)));
    draw();
    if (params.term) { const t = terms.find((x) => x.id === params.term); if (t) showTerm(t); }
  },
};
