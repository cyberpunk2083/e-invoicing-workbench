import { h, mount, card, pill, fmtAmount } from '../dom.js';
import { pageHead } from '../app.js';

export default {
  id: 'dashboard', title: 'Dashboard', icon: '⌂', group: 'Workbench',
  render(main, app) {
    const draw = () => {
      const c = app.current, r = app.report, inv = c?.invoice;
      const sets = app.registry.list();
      const stats = h('div.grid.g4',
        stat(c ? c.type?.label || 'Invalid XML' : '—', 'Current document'),
        stat(r ? (r.ok ? 'Valid' : 'Invalid') : '—', 'Validation status', r ? (r.ok ? 'ok' : 'err') : ''),
        stat(r ? `${r.counts.fatal} / ${r.counts.warning}` : '—', 'Errors / warnings'),
        stat(String(sets.filter((s) => s.enabled).length), 'Active rule sets'));

      const docCard = c ? card('Current document', h('div',
        h('dl.kv',
          h('dt', 'File'), h('dd', c.name),
          h('dt', 'Type'), h('dd', c.type?.label || c.error),
          inv ? [h('dt', 'Number'), h('dd', inv.id), h('dt', 'Issue date'), h('dd', inv.issueDate),
            h('dt', 'Seller'), h('dd', inv.seller?.name || ''), h('dt', 'Buyer'), h('dd', inv.buyer?.name || ''),
            h('dt', 'Lines'), h('dd', String(inv.lines.length)), h('dt', 'Amount due'), h('dd', fmtAmount(inv.totals.payable, inv.currency)),
            h('dt', 'Specification'), h('dd.small.mono', inv.customizationId)] : null),
        h('div.toolbar', { style: { marginTop: '12px' } },
          h('button.btn.primary', { onclick: () => app.navigate('viewer') }, 'View invoice'),
          h('button.btn', { onclick: () => app.navigate('validator') }, 'Validation report'),
          h('button.btn', { onclick: () => app.navigate('explorer') }, 'XML explorer'))))
        : card('Get started', app.samplesPicker(() => app.navigate('viewer')));

      const topRules = r ? topCounts(r.issues) : [];
      const issuesCard = card('Top findings in current document', topRules.length
        ? h('div', topRules.map(([id, n, flag, msg]) => h('div', { style: { display: 'flex', gap: '8px', padding: '4px 0', alignItems: 'baseline' } },
          pill(flag, id), h('span.small', `${n}×`), h('span.small.muted', msg.slice(0, 120)))))
        : h('div.muted', r ? 'No findings — the document passed all active rule sets.' : 'Validate a document to see findings.'));

      const setsCard = card('Rule sets (embedded, offline)', h('table.t',
        h('thead', h('tr', h('th', 'Rule set'), h('th', 'Rules'), h('th', 'Status'))),
        h('tbody', sets.map((s) => {
          let n = '…';
          try { n = String(app.registry.compile(s.id).checks.length); } catch (e) { n = 'error'; }
          return h('tr', h('td', s.name, s.description ? h('div.small.muted', s.description) : null), h('td.num', n), h('td', s.enabled ? pill('ok', 'enabled') : pill('neutral', 'disabled')));
        }))), { right: h('button.btn.sm', { onclick: () => app.navigate('settings') }, 'Manage') });

      const tools = card('Tools', h('div.grid.g2', app.views.filter((v) => v.id !== 'dashboard').map((v) =>
        h('button.btn', { style: { justifyContent: 'flex-start' }, onclick: () => app.navigate(v.id) }, h('span', v.icon), v.title))));

      const recent = app.recent();
      const about = card('About this build', h('div.small',
        h('p', 'Validation runs the official EN 16931, Peppol BIS and national (XRechnung, NLCIUS, France CTC) Schematron rules with a built-in XPath 2.0 engine, entirely in this browser tab. ',
          'Nothing is uploaded; the page makes no network requests.'),
        app.buildInfo?.conformance ? h('p', h('strong', 'Engine conformance: '), app.buildInfo.conformance) : null,
        h('p.muted', `Build ${app.buildInfo?.version || 'dev'} · ${app.buildInfo?.date || ''}`),
        recent.length ? [h('strong', 'Recent files (this browser)'), h('ul', recent.map((x) => h('li', `${x.name} — ${x.type}`)))] : null));

      mount(main, pageHead('Dashboard', 'E-invoice inspection, validation and generation — UBL 2.1 · UN/CEFACT CII · EN 16931 · Peppol BIS 3.0 · XRechnung · NLCIUS · France CTC'),
        stats, h('div', { style: { height: '16px' } }), h('div.grid.g2', h('div', docCard, issuesCard), h('div', setsCard, tools, about)));
    };
    draw();
    return app.on(draw);
  },
};

function stat(v, l, cls = '') {
  return h('div.card', h('div.stat', h('div.v', { style: cls === 'ok' ? { color: 'var(--ok)' } : cls === 'err' ? { color: 'var(--err)' } : {} }, v), h('div.l', l)));
}

function topCounts(issues) {
  const m = new Map();
  for (const i of issues) {
    const k = i.id || '(no id)';
    const e = m.get(k) || [k, 0, i.flag, i.message];
    e[1]++;
    m.set(k, e);
  }
  return Array.from(m.values()).sort((a, b) => (a[2] === 'fatal' ? -1 : 1) - (b[2] === 'fatal' ? -1 : 1) || b[1] - a[1]).slice(0, 8);
}
