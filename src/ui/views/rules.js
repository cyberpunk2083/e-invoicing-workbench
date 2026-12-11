import { h, mount, card, pill, debounce, copyText, download } from '../dom.js';
import { pageHead } from '../app.js';
import { runSchematron } from '../../schematron/schematron.js';
import { explainRule } from '../../validation/explain.js';

const state = { q: '', source: '', flag: '', family: '' };

function family(id) {
  if (/^BR-(DE|DEX|TMP)-/.test(id)) return 'XRechnung (BR-DE/DEX/TMP)';
  if (/^BR-NL-/.test(id)) return 'Dutch NLCIUS (BR-NL)';
  if (/^BR-FR/.test(id)) return 'France CTC (BR-FR)';
  if (/^BR-CL-/.test(id)) return 'Code list (BR-CL)';
  if (/^BR-CO-/.test(id)) return 'Calculation / conditions (BR-CO)';
  if (/^BR-(S|Z|E|AE|IC|G|O|AF|AG|B)-/.test(id)) return 'VAT category (BR-S/Z/E/AE/IC/G/O…)';
  if (/^BR-DEC-/.test(id)) return 'Decimals (BR-DEC)';
  if (/^BR-\d/.test(id)) return 'Core (BR-nn)';
  if (/^UBL-(SR|CR|DT)-/.test(id)) return 'UBL syntax (UBL-SR/CR/DT)';
  if (/^CII-(SR|DT)-/.test(id)) return 'CII syntax (CII-SR/DT)';
  if (/^PEPPOL-EN16931-/.test(id)) return 'Peppol EN 16931';
  if (/^PEPPOL-COMMON-/.test(id)) return 'Peppol common';
  const m = /^([A-Z]{2})-R-/.exec(id);
  if (m) return `National rules (${m[1]})`;
  return 'Other';
}

/** Pretty-print an XPath test with line breaks at top-level and/or. */
function prettyTest(t) {
  let depth = 0, out = '', q = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { out += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; out += c; continue; }
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (depth <= 1 && /^\s(and|or)\s/.test(t.slice(i, i + 5))) { out += '\n' + '  '.repeat(Math.max(0, depth)); continue; }
    out += c;
  }
  return out.replace(/\s+\n/g, '\n');
}

export default {
  id: 'rules', title: 'Rule Explorer', icon: '📜', group: 'Rules',
  render(main, app, params) {
    if (params.rule) { state.q = params.rule; state.source = ''; state.flag = ''; state.family = ''; }
    const all = [];
    for (const s of app.registry.list()) {
      try { for (const r of app.registry.catalogue(s.id)) all.push({ ...r, setId: s.id, family: family(r.id) }); } catch { /* compile error shown in settings */ }
    }
    const families = Array.from(new Set(all.map((r) => r.family))).sort();
    const list = h('div.scroll.h600');
    const detail = h('div.muted', 'Select a rule.');
    let selected = null;

    const showRule = (r) => {
      selected = r;
      const hits = app.report ? app.report.issues.filter((i) => i.id === r.id) : null;
      const testBox = h('div');
      mount(detail, h('div',
        h('div.toolbar', h('strong.mono', { style: { fontSize: '16px' } }, r.id), pill(r.flag), pill('neutral', r.source), r.executable ? pill('ok', 'executable offline') : pill('fatal', 'not executable')),
        h('p', r.message.replace(/^\[[^\]]+\]-?\s*/, '')),
        r.terms.length ? h('div', h('strong', 'Business terms: '), r.terms.map((t) => [h('span.tag', { onclick: () => app.navigate('mapping', { term: t }) }, t), ' '])) : null,
        explainRule(r) ? h('div', { style: { marginTop: '8px' } }, h('strong', 'How to fix: '), explainRule(r)) : null,
        h('div', { style: { marginTop: '10px' } }, h('strong', 'Context'), h('pre.code', { style: { padding: '8px', margin: '4px 0' } }, r.context)),
        h('div', h('strong', 'Test (XPath 2.0)'), h('pre.code', { style: { padding: '8px', margin: '4px 0', whiteSpace: 'pre-wrap' } }, prettyTest(r.test))),
        r.error ? h('div.verdict.bad.small', r.error) : null,
        h('div.toolbar', { style: { marginTop: '8px' } },
          h('button.btn.sm', { onclick: () => copyText(r.test, 'Test copied') }, 'Copy test'),
          h('button.btn.sm', { onclick: () => copyText(`<rule context="${r.context}">\n  <assert id="${r.id}" flag="${r.flag}" test="${r.test.replace(/"/g, '&quot;').replace(/</g, '&lt;')}">${r.message}</assert>\n</rule>`, 'Rule copied as Schematron') }, 'Copy as Schematron'),
          app.current?.dom ? h('button.btn.sm.primary', { onclick: () => {
            const set = app.registry.get(r.setId);
            if (set?.syntax && set.syntax !== app.current.type?.syntax) {
              mount(testBox, h('div.small', { style: { marginTop: '8px' } }, pill('neutral', 'not applicable'), ` This rule set is for ${set.syntax} documents; ${app.current.name} is ${app.current.type?.label || 'not an invoice'}.`));
              return;
            }
            const compiled = app.registry.compile(r.setId);
            const res = runSchematron(compiled, app.current.dom, { onlyIds: new Set([r.id]) });
            const mine = res.results.filter((x) => x.id === r.id);
            mount(testBox, h('div', { style: { marginTop: '8px' } }, mine.length ? h('div', pill('fatal', `fails ${mine.length}×`), mine.slice(0, 20).map((x) => h('div.small.mono', x.location))) : pill('ok', `passes on ${app.current.name}`)));
          } }, `Test on ${app.current.name}`) : null),
        testBox,
        hits && hits.length ? h('div.small', { style: { marginTop: '6px' } }, pill('warning', `${hits.length} finding(s) in the last validation report`)) : null));
      drawList();
    };

    const drawList = () => {
      const q = state.q.toLowerCase();
      const rows = all.filter((r) => (!state.source || r.setId === state.source) && (!state.flag || r.flag === state.flag) && (!state.family || r.family === state.family) &&
        (!q || `${r.id} ${r.message} ${r.context} ${r.test}`.toLowerCase().includes(q)));
      const failing = new Set((app.report?.issues || []).map((i) => i.id));
      mount(list, h('div.small.muted', { style: { padding: '6px 10px' } }, `${rows.length} of ${all.length} rules`),
        h('table.t', h('tbody', rows.slice(0, 1500).map((r) => {
          const tr = h('tr', { class: selected && selected.id === r.id && selected.setId === r.setId ? 'sel' : '', style: { cursor: 'pointer' } },
            h('td.nowrap', h('strong.mono', r.id), failing.has(r.id) ? h('span', { title: 'Fails on current document', style: { color: 'var(--err)' } }, ' ●') : null),
            h('td', pill(r.flag)), h('td.wrap.small', r.message.replace(/^\[[^\]]+\]-?\s*/, '').slice(0, 160)));
          tr.addEventListener('click', () => showRule(r));
          return tr;
        }))));
    };

    const sel = (key, options, label) => h('select', { onchange: (e) => { state[key] = e.target.value; drawList(); } }, h('option', { value: '' }, label), options.map(([v, l]) => h('option', { value: v, selected: state[key] === v }, l)));
    const search = h('input.search', { type: 'search', placeholder: 'Search rule ID, message, XPath…', value: state.q, oninput: debounce((e) => { state.q = e.target.value; drawList(); }, 200) });
    mount(main, pageHead('Rule Explorer', 'Browse every EN 16931, Peppol BIS, XRechnung, NLCIUS and France CTC business rule embedded in this build', [
      h('button.btn', { onclick: () => download('rules.csv', ['id,flag,source,family,context,test,message', ...all.map((r) => [r.id, r.flag, r.source, r.family, r.context, r.test, r.message].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\r\n'), 'text/csv') }, 'Export CSV'),
    ]),
    h('div.toolbar', search, sel('source', app.registry.list().map((s) => [s.id, s.name]), 'All rule sets'), sel('flag', [['fatal', 'fatal'], ['warning', 'warning'], ['information', 'information']], 'All severities'), sel('family', families.map((f) => [f, f]), 'All families')),
    h('div.split', card('Rules', list, { flush: true }), card('Rule details', detail)));
    drawList();
    if (params.rule) { const r = all.find((x) => x.id === params.rule); if (r) showRule(r); }
  },
};
