import { h, mount, card, dropZone, table, pill, download, copyText } from '../dom.js';
import { pageHead } from '../app.js';
import { parseXml, prettyPrint } from '../../core/xml.js';
import { structuralDiff, lineDiff } from '../../compare/diff.js';
import { esc } from '../dom.js';

const state = { a: null, b: null, opts: { ignoreWhitespace: true, ignoreOrder: false, ignorePaths: '' } };

export default {
  id: 'compare', title: 'XML Comparison', icon: '⇄', group: 'Workbench',
  render(main, app) {
    const out = h('div');
    const slot = (side) => {
      const s = state[side];
      return card(side === 'a' ? 'Left document (A)' : 'Right document (B)', h('div',
        s ? h('div', h('div.toolbar', h('strong', s.name), s.error ? pill('fatal', 'invalid XML') : pill('ok', 'loaded'), h('span.grow'), h('button.btn.sm', { onclick: () => { state[side] = null; app.render(); } }, 'Clear')),
          s.error ? h('div.small', s.error) : null)
          : dropZone(`Load document ${side.toUpperCase()}`, (text, name) => { setSide(side, text, name); app.render(); }),
        app.current && !s ? h('button.btn.sm', { style: { marginTop: '8px' }, onclick: () => { setSide(side, app.current.text, app.current.name); app.render(); } }, `Use current document (${app.current.name})`) : null));
    };
    const run = () => {
      const { a, b } = state;
      if (!a?.dom || !b?.dom) { mount(out, h('div.muted', 'Load two well-formed XML documents to compare.')); return; }
      const diffs = structuralDiff(a.dom, b.dom, { ...state.opts, ignorePaths: state.opts.ignorePaths.split(',').map((x) => x.trim()).filter(Boolean) });
      const ld = lineDiff(prettyPrint(a.dom), prettyPrint(b.dom));
      const counts = diffs.reduce((m, d) => ((m[d.kind] = (m[d.kind] || 0) + 1), m), {});
      const lines = ld.filter((l) => l.type !== 'same').length;
      const view = h('div.code.diff', { style: { maxHeight: '60vh' } }, ld.map((l) => h(`div.ln${l.type === 'add' ? '.add' : l.type === 'del' ? '.del' : ''}`,
        h('span.n', l.a ?? ''), h('span.n2', l.b ?? ''), h('span.c', `${l.type === 'add' ? '+ ' : l.type === 'del' ? '− ' : '  '}${l.text}`))));
      mount(out,
        h(`div.verdict.${diffs.length ? 'bad' : 'ok'}`, diffs.length ? `${diffs.length} structural difference(s)` : '✔ Documents are structurally identical',
          h('span.small', { style: { fontWeight: 400 } }, ` · ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(' · ')} · ${lines} differing pretty-printed line(s)`)),
        h('div', { style: { height: '12px' } }),
        card('Structural differences', h('div.scroll.h400', table([
          { label: 'Change', render: (d) => pill(d.kind === 'added' ? 'ok' : d.kind === 'removed' ? 'fatal' : d.kind === 'order' ? 'information' : 'warning', d.kind) },
          { label: 'Path', render: (d) => h('span.mono.small', d.path) },
          { label: 'A', cls: 'wrap', render: (d) => h('span.mono.small', d.left ?? d.detail ?? '') },
          { label: 'B', cls: 'wrap', render: (d) => h('span.mono.small', d.right ?? '') },
        ], diffs, { empty: 'No differences' })), { flush: true, right: [
          h('button.btn.sm', { onclick: () => copyText(diffs.map((d) => `${d.kind}\t${d.path}\t${d.left ?? ''}\t${d.right ?? ''}`).join('\n'), 'Differences copied') }, 'Copy'),
          h('button.btn.sm', { onclick: () => download('xml-differences.csv', ['kind,path,a,b', ...diffs.map((d) => [d.kind, d.path, d.left ?? '', d.right ?? ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\r\n'), 'text/csv') }, 'Export CSV')] }),
        card('Side-by-side line diff (canonical pretty print)', view, { flush: true, right: h('button.btn.sm', { onclick: () => download('xml-diff.html', `<pre>${ld.map((l) => `${l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '} ${esc(l.text)}`).join('\n')}</pre>`, 'text/html') }, 'Export') }));
    };
    const optBox = h('div.toolbar',
      h('label.small', h('input', { type: 'checkbox', checked: state.opts.ignoreWhitespace, onchange: (e) => { state.opts.ignoreWhitespace = e.target.checked; run(); } }), ' Ignore whitespace'),
      h('label.small', h('input', { type: 'checkbox', checked: state.opts.ignoreOrder, onchange: (e) => { state.opts.ignoreOrder = e.target.checked; run(); } }), ' Ignore order of repeated elements'),
      h('label.small', 'Ignore paths containing ', h('input', { type: 'text', value: state.opts.ignorePaths, placeholder: 'e.g. cbc:UUID, cbc:IssueDate', onchange: (e) => { state.opts.ignorePaths = e.target.value; run(); } })),
      h('button.btn.sm', { onclick: () => { [state.a, state.b] = [state.b, state.a]; app.render(); } }, 'Swap A ⇄ B'));
    mount(main, pageHead('XML Comparison', 'Structural and line-level comparison of two XML documents (e.g. before/after mapping, two versions of an invoice)'),
      h('div.grid.g2', slot('a'), slot('b')), card('Options', optBox), out);
    run();
  },
};

function setSide(side, text, name) {
  try { state[side] = { text, name, dom: parseXml(text) }; } catch (e) { state[side] = { text, name, dom: null, error: e.message }; }
}
