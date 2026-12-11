import { h, mount, card, pill, copyText, download, debounce, esc } from '../dom.js';
import { pageHead, needDocument } from '../app.js';
import { sourceView, xmlTree, issueMarks } from '../xmlview.js';
import { reportToSvrl, reportToCsv } from '../../validation/engine.js';
import { explainRule } from '../../validation/explain.js';
import { lineRangeOf } from '../../core/xml.js';

/** Lines of the element a finding is about (start and end), or just its line. */
const rangeOf = (i) => lineRangeOf(i.node) || (i.line ? { start: i.line, end: i.line } : null);

export default {
  id: 'validator', title: 'Invoice Validator', icon: '✔', group: 'Workbench',
  render(main, app) {
    let filter = { text: '', fatal: true, warning: true, information: true, layer: '' };
    let selected = null;
    const draw = () => {
      const c = app.current;
      // keep typing in the filter box after the re-render it triggers
      const refocus = !!document.activeElement?.matches?.('input.search') && main.contains(document.activeElement);
      if (!c) { mount(main, pageHead('Invoice Validator', 'XML · UBL 2.1 / CII schema · EN 16931 · Peppol BIS 3.0 · national rules'), needDocument(app, 'Load a document to validate it.')); return; }
      let r = app.report;
      if (!r) r = app.validate();
      const sets = app.registry.list();

      const verdict = h(`div.verdict.${r.ok ? 'ok' : 'bad'}`, h('span.big', r.ok ? '✔' : '✖'),
        h('div', h('div', r.ok ? 'Document is valid' : 'Document is NOT valid'),
          h('div.small', { style: { fontWeight: 400 } }, `${r.counts.fatal} fatal · ${r.counts.warning} warnings · ${r.counts.information || 0} information · ${r.durationMs} ms · ${r.documentType?.label || ''}`)));

      const layers = h('div.layers', r.layers.map((l) => h('div.layer', l.status === 'passed' ? pill('ok', '✔') : l.status === 'skipped' ? pill('neutral', 'skipped') : l.status === 'error' ? pill('fatal', 'error') : pill('fatal', '✖'),
        h('span', l.name), h('span.muted.small', l.error ? l.error : `${l.count} finding(s)${l.rules ? ` · ${l.rules} rules` : ''}${l.ms != null ? ` · ${l.ms} ms` : ''}`))));

      const setPicker = h('div.toolbar', h('span.small.muted', 'Rule sets:'), sets.map((s) => h('label.small', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
        h('input', { type: 'checkbox', checked: s.enabled, onchange: (e) => { s.enabled = e.target.checked; app.settings.disabledSets = sets.filter((x) => !x.enabled).map((x) => x.id); app.saveSettings(); app.validate(); } }), s.name)),
      h('button.btn.sm.primary', { onclick: () => app.validate() }, '↻ Re-validate'));

      const issues = r.issues.filter((i) => filter[i.flag] !== false && (!filter.layer || i.layer === filter.layer) &&
        (!filter.text || `${i.id} ${i.message} ${i.location}`.toLowerCase().includes(filter.text.toLowerCase())));

      const src = c.dom ? sourceView(c.text, { highlights: new Map(r.issues.filter((i) => i.line).map((i) => [i.line, i.flag === 'fatal' ? 'hl-err' : 'hl'])) }) : sourceView(c.text);
      src.style.maxHeight = '64vh';
      const tree = c.dom ? xmlTree(c.dom, { marks: issueMarks(r.issues), expandDepth: 1 }) : h('div.muted', 'No tree – document is not well-formed.');
      const right = h('div');
      const showTab = (t) => { mount(right, t === 'src' ? src : h('div.scroll.h600', tree)); tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.t === t)); };
      const tabs = h('div.tabs', h('button.tab', { 'data-t': 'src', onclick: () => showTab('src') }, 'Source'), h('button.tab', { 'data-t': 'tree', onclick: () => showTab('tree') }, 'Tree'));

      const tbody = h('tbody');
      const renderRows = () => {
        tbody.innerHTML = '';
        if (!issues.length) tbody.appendChild(h('tr', h('td.empty', { colspan: 4 }, r.issues.length ? 'No findings match the filter.' : 'No findings. ✔')));
        issues.slice(0, 2000).forEach((i) => {
          const tr = h('tr.issue-row', { class: selected === i ? 'issue-row sel' : 'issue-row' },
            h('td', pill(i.flag, i.flag === 'fatal' ? 'error' : i.flag)),
            h('td.nowrap', h('strong.mono', i.id || '—'), h('div.small.muted', i.layerName || i.layer)),
            h('td.wrap', stripId(i.message), i.terms?.length ? h('div', i.terms.map((t) => [h('span.tag', { onclick: (e) => { e.stopPropagation(); app.navigate('mapping', { term: t }); } }, t), ' '])) : null),
            h('td.nowrap.small', i.line ? `line ${i.line}` : ''));
          tr.addEventListener('click', () => {
            selected = selected === i ? null : i;
            renderRows();
            // bring the finding's element into view in the Document panel and mark it (unmark when deselected)
            if (selected && rangeOf(i)) { showTab('src'); src.select(rangeOf(i)); } else src.select(null);
          });
          tbody.appendChild(tr);
          if (selected === i) tbody.appendChild(h('tr', h('td.issue-detail', { colspan: 4 }, detail(i, app, () => { showTab('tree'); if (i.node) tree.reveal(i.node.nodeType === 2 ? i.node.ownerElement : i.node); }))));
        });
      };
      renderRows();

      const search = h('input.search', { type: 'search', placeholder: 'Filter by rule, message or path…', value: filter.text, oninput: debounce((e) => { filter.text = e.target.value; draw(); }, 250) });
      const flags = ['fatal', 'warning', 'information'].map((f) => h('label.small', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
        h('input', { type: 'checkbox', checked: filter[f], onchange: (e) => { filter[f] = e.target.checked; draw(); } }), pill(f, `${f === 'fatal' ? 'errors' : f} (${r.counts[f] || 0})`)));
      const layerSel = h('select', { onchange: (e) => { filter.layer = e.target.value; draw(); } }, h('option', { value: '' }, 'All layers'),
        r.layers.map((l) => h('option', { value: l.id, selected: filter.layer === l.id }, l.name)));

      const name = c.name.replace(/\.xml$/i, '');
      mount(main, pageHead('Invoice Validator', `${c.name} — XML well-formedness, ${c.type?.syntax === 'CII' ? 'CII D16B' : 'UBL 2.1'} structure and Schematron business rules`, [
        h('button.btn', { onclick: () => copyText(textReport(r, c.name), 'Report copied') }, 'Copy report'),
        h('button.btn', { onclick: () => download(`${name}-report.svrl.xml`, reportToSvrl(r, c.name)) }, 'Export SVRL'),
        h('button.btn', { onclick: () => download(`${name}-report.csv`, reportToCsv(r), 'text/csv') }, 'Export CSV'),
        h('button.btn', { onclick: () => download(`${name}-report.html`, htmlReport(r, c.name), 'text/html') }, 'Export HTML'),
      ]), verdict, layers, setPicker,
      r.engineErrors.length ? h('div.card', h('div.card-b.small', h('strong', `${r.engineErrors.length} rule evaluation problem(s): `), r.engineErrors.slice(0, 5).map((e) => h('div.mono', `${e.set}: ${e.id || e.context || ''} – ${e.message}`)))) : null,
      h('div.split',
        card(`Findings (${issues.length}${issues.length !== r.issues.length ? ` of ${r.issues.length}` : ''})`, h('div', h('div.toolbar', search, flags, layerSel), h('div.scroll.h600', h('table.t', h('thead', h('tr', h('th', 'Severity'), h('th', 'Rule'), h('th', 'Message'), h('th', 'Where'))), tbody)))),
        card('Document', h('div', tabs, right))));
      showTab('src');
      if (refocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    };
    draw();
    return app.on(() => { selected = null; draw(); });
  },
};

const stripId = (m) => m.replace(/^\[[A-Za-z0-9-]+\]\s*-?\s*/, '');

function detail(i, app, revealInTree) {
  const ex = explainRule(i);
  return h('div',
    h('div', h('strong', 'Location: '), h('span.mono', i.location || '—'), ' ',
      i.location ? h('button.btn.sm', { onclick: (e) => { e.stopPropagation(); copyText(i.location, 'XPath copied'); } }, 'Copy XPath') : null, ' ',
      i.node ? h('button.btn.sm', { onclick: (e) => { e.stopPropagation(); revealInTree(); } }, 'Show in tree') : null, ' ',
      i.id && !/-XSD$/.test(i.layer) && i.layer !== 'XML' ? h('button.btn.sm', { onclick: (e) => { e.stopPropagation(); app.navigate('rules', { rule: i.id }); } }, 'Open in Rule Explorer') : null),
    i.context ? h('div', h('strong', 'Rule context: '), h('code', i.context)) : null,
    i.test ? h('div', h('strong', 'Test: '), h('pre.mono', i.test)) : null,
    ex ? h('div', { style: { marginTop: '6px' } }, h('strong', 'How to fix: '), ex) : null);
}

export function textReport(r, name) {
  const lines = [`Validation report – ${name}`, `Result: ${r.ok ? 'VALID' : 'INVALID'} (${r.counts.fatal} errors, ${r.counts.warning} warnings)`, ''];
  for (const l of r.layers) lines.push(`[${l.status.toUpperCase()}] ${l.name}: ${l.count} finding(s)`);
  lines.push('');
  for (const i of r.issues) lines.push(`${i.flag.toUpperCase().padEnd(8)} ${i.id.padEnd(22)} line ${String(i.line ?? '-').padEnd(5)} ${i.message}\n         at ${i.location}`);
  return lines.join('\n');
}

function htmlReport(r, name) {
  const rows = r.issues.map((i) => `<tr><td class="${i.flag}">${i.flag}</td><td>${esc(i.id)}</td><td>${esc(i.message)}<div class="loc">${esc(i.location)}</div></td><td>${i.line ?? ''}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Validation report – ${esc(name)}</title><style>
body{font:14px system-ui,sans-serif;margin:24px;color:#1c2430}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}
.fatal{color:#b42318;font-weight:600}.warning{color:#9a6100;font-weight:600}.loc{font:12px monospace;color:#667}h1{font-size:20px}.ok{color:#1d7f4e}.bad{color:#b42318}</style></head><body>
<h1>Validation report – ${esc(name)}</h1><p class="${r.ok ? 'ok' : 'bad'}"><strong>${r.ok ? 'VALID' : 'INVALID'}</strong> – ${r.counts.fatal} errors, ${r.counts.warning} warnings – generated ${new Date().toISOString()} by E-Invoicing Workbench</p>
<ul>${r.layers.map((l) => `<li>${esc(l.name)}: ${l.status} (${l.count})</li>`).join('')}</ul>
<table><thead><tr><th>Severity</th><th>Rule</th><th>Message</th><th>Line</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}
