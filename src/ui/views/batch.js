// Batch Validation: validate many invoices (files, folders or ZIP archives) in one go.
import { h, mount, card, pill, download, debounce, fmtAmount, toast } from '../dom.js';
import { pageHead } from '../app.js';
import { expandInputs, validateOne, ruleStats, summaryCsv, findingsCsv } from '../../validation/batch.js';

// kept across navigation so a finished batch is still there when you come back
let state = { rows: [], docs: new Map(), running: false, cancel: false, done: 0, total: 0, filter: 'all', text: '', started: 0, elapsed: 0 };

const STATUS = {
  valid: ['ok', '✔ Valid'], invalid: ['fatal', '✖ Invalid'], malformed: ['fatal', 'Not well-formed'],
  unsupported: ['neutral', 'Not an invoice'], error: ['fatal', 'Could not read'],
};

export default {
  id: 'batch', title: 'Batch Validation', icon: '▦', group: 'Workbench',
  render(main, app, params) {
    let alive = true;
    const fileInput = h('input', { type: 'file', multiple: true, accept: '.xml,.zip,application/xml,text/xml,application/zip', class: 'hidden', onchange: (e) => run([...e.target.files]) });
    const dirInput = h('input', { type: 'file', multiple: true, webkitdirectory: true, class: 'hidden', onchange: (e) => run([...e.target.files].filter((f) => /\.(xml|zip)$/i.test(f.name))) });

    async function run(files) {
      if (!files.length || state.running) return;
      const inputs = [];
      for (const f of files) inputs.push({ name: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      const docs = await expandInputs(inputs);
      state = { ...state, rows: [], docs: new Map(), running: true, cancel: false, done: 0, total: docs.length, started: performance.now(), elapsed: 0 };
      draw();
      const opts = { registry: app.registry, structure: app.structure, ciiStructure: app.ciiStructure, autoSelect: app.settings.autoSelectRules };
      let lastPaint = 0;
      for (const d of docs) {
        if (state.cancel) break;
        state.rows.push(validateOne(d, opts));
        if (d.text) state.docs.set(d.name, d.text);
        state.done++;
        // yield to the browser so the page stays responsive and the progress bar moves
        if (performance.now() - lastPaint > 120) { lastPaint = performance.now(); state.elapsed = performance.now() - state.started; if (alive) draw(); await new Promise((r) => setTimeout(r, 0)); }
      }
      state.running = false;
      state.elapsed = performance.now() - state.started;
      toast(state.cancel ? `Stopped after ${state.done} of ${state.total} documents` : `Validated ${state.done} documents`);
      if (alive) draw();
    }

    function open(row) {
      const text = state.docs.get(row.name);
      if (!text) return;
      app.setDocument(text, row.name.split('/').pop());
      app.navigate('validator');
    }

    function draw() {
      const rows = state.rows;
      const n = (s) => rows.filter((r) => r.status === s).length;
      const valid = n('valid'), invalid = n('invalid'), other = rows.length - valid - invalid;
      const errors = rows.reduce((s, r) => s + r.counts.fatal, 0), warnings = rows.reduce((s, r) => s + r.counts.warning, 0);
      const stat = (v, l, color) => h('div.card', h('div.stat', h('div.v', { style: color ? { color } : {} }, v), h('div.l', l)));

      const drop = h('div.drop', { tabindex: 0, role: 'button', onclick: () => fileInput.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); } },
        h('strong', 'Drop invoices or ZIP archives here'),
        h('div.small', 'Select several XML files, a ZIP archive or a whole folder. Everything is processed locally in this browser tab.'));
      drop.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); document.body.classList.remove('dragging'); run([...e.dataTransfer.files]); });

      const progress = state.running || state.total ? h('div', { style: { margin: '12px 0' } },
        h('div.progress', h('div.bar', { style: { width: `${state.total ? (100 * state.done) / state.total : 0}%` } })),
        h('div.small.muted', { style: { marginTop: '6px' } },
          `${state.done} of ${state.total} documents · ${(state.elapsed / 1000).toFixed(1)} s`,
          state.running ? [' · ', h('button.btn.sm', { onclick: () => { state.cancel = true; } }, 'Stop')] : null)) : null;

      const stats = rows.length ? h('div.grid.g4', stat(String(rows.length), 'Documents'), stat(String(valid), 'Valid', 'var(--ok)'),
        stat(String(invalid + other), 'Invalid / unreadable', invalid + other ? 'var(--err)' : null), stat(`${errors} / ${warnings}`, 'Errors / warnings')) : null;

      const visible = rows.filter((r) => (state.filter === 'all' || (state.filter === 'valid' ? r.status === 'valid' : r.status !== 'valid'))
        && (!state.text || `${r.name} ${r.id} ${r.seller} ${r.buyer} ${r.issues.map((i) => i.id).join(' ')}`.toLowerCase().includes(state.text.toLowerCase())));

      const tbody = h('tbody');
      if (!visible.length) tbody.appendChild(h('tr', h('td.empty', { colspan: 8 }, rows.length ? 'No documents match the filter.' : 'No documents validated yet.')));
      for (const r of visible.slice(0, 5000)) {
        const [cls, label] = STATUS[r.status];
        const failed = [...new Set(r.issues.filter((i) => i.flag === 'fatal').map((i) => i.id))];
        tbody.appendChild(h('tr.issue-row', { onclick: () => open(r), title: state.docs.has(r.name) ? 'Open in the Validator' : '' },
          h('td', pill(cls, label)),
          h('td.wrap', h('div.mono.small', r.name), r.note ? h('div.small.muted', r.note) : null),
          h('td.small', r.type, r.customization ? h('div.muted.mono', { style: { fontSize: '11px' } }, r.customization) : null),
          h('td.small', r.id),
          h('td.small.wrap', r.seller, r.buyer ? h('div.muted', `→ ${r.buyer}`) : null),
          h('td.num.small', r.payable ? fmtAmount(r.payable, r.currency) : ''),
          h('td.num', r.counts.fatal ? h('strong', { style: { color: 'var(--err)' } }, r.counts.fatal) : '0', ' / ', r.counts.warning || 0),
          h('td.small.wrap', failed.slice(0, 4).map((id) => [h('span.tag', id), ' ']), failed.length > 4 ? h('span.muted', `+${failed.length - 4}`) : null)));
      }
      const results = rows.length ? card(`Results (${visible.length}${visible.length !== rows.length ? ` of ${rows.length}` : ''})`, h('div.scroll', { style: { maxHeight: '60vh' } },
        h('table.t', h('thead', h('tr', ['Status', 'File', 'Type', 'Invoice no.', 'Seller → buyer', 'Amount due', 'Errors / warn.', 'Failed rules'].map((x) => h('th', x)))), tbody)), {
        flush: true,
        right: [
          h('select', { onchange: (e) => { state.filter = e.target.value; draw(); } }, [['all', 'All documents'], ['invalid', 'Invalid only'], ['valid', 'Valid only']].map(([v, l]) => h('option', { value: v, selected: state.filter === v }, l))),
          h('input.search', { type: 'search', placeholder: 'Filter by file, number, party or rule…', value: state.text, style: { width: '240px' }, oninput: debounce((e) => { state.text = e.target.value; draw(); }, 250) }),
        ],
      }) : null;

      const top = ruleStats(rows).slice(0, 15);
      const topCard = top.length ? card('Most frequent findings', h('table.t', h('thead', h('tr', ['Rule', 'Severity', 'Files', 'Occurrences', 'Message'].map((x) => h('th', x)))),
        h('tbody', top.map((t) => h('tr.issue-row', { onclick: () => { state.text = t.id; state.filter = 'all'; draw(); }, title: 'Show the documents with this finding' },
          h('td.mono.nowrap', t.id), h('td', pill(t.flag, t.flag === 'fatal' ? 'error' : t.flag)), h('td.num', t.files), h('td.num', t.occurrences), h('td.small.wrap', t.message.replace(/^\[[^\]]+\]-?\s*/, '')))))), { flush: true }) : null;

      const stamp = new Date().toISOString().slice(0, 10);
      mount(main, pageHead('Batch Validation', 'Validate many UBL and CII invoices at once — files, folders or ZIP archives', [
        h('button.btn', { onclick: () => fileInput.click(), disabled: state.running }, 'Select files…'),
        h('button.btn', { onclick: () => dirInput.click(), disabled: state.running }, 'Select folder…'),
        h('button.btn', { disabled: !rows.length, onclick: () => download(`batch-summary-${stamp}.csv`, summaryCsv(rows), 'text/csv') }, 'Summary CSV'),
        h('button.btn', { disabled: !rows.length, onclick: () => download(`batch-findings-${stamp}.csv`, findingsCsv(rows), 'text/csv') }, 'All findings CSV'),
        h('button.btn', { disabled: !rows.length || state.running, onclick: () => { state = { ...state, rows: [], docs: new Map(), total: 0, done: 0 }; draw(); } }, 'Clear'),
      ]), fileInput, dirInput, card(null, [drop, progress]), stats, topCard, results);
    }

    if (params.files?.length) run(params.files); else draw();
    return () => { alive = false; };
  },
};
