import { h, mount, card, debounce, download, copyText } from '../dom.js';
import { pageHead } from '../app.js';
import { getCodeLists } from '../../data/codelists.js';
import { XPathEnv } from '../../xpath2/evaluator.js';
import { NS } from '../../core/xml.js';

let lists = null;
const state = { list: 'UNCL5305', q: '' };
const USED = {
  UNCL1001: '//cbc:InvoiceTypeCode | //cbc:CreditNoteTypeCode', UNCL5305: '//cac:TaxCategory/cbc:ID | //cac:ClassifiedTaxCategory/cbc:ID',
  UNCL4461: '//cbc:PaymentMeansCode', ISO4217: '//@currencyID | //cbc:DocumentCurrencyCode', ISO3166: '//cbc:IdentificationCode',
  REC20: '//@unitCode', EAS: '//cbc:EndpointID/@schemeID', VATEX: '//cbc:TaxExemptionReasonCode', UNCL5189: '//cac:AllowanceCharge[cbc:ChargeIndicator="false"]/cbc:AllowanceChargeReasonCode',
  UNCL7161: '//cac:AllowanceCharge[cbc:ChargeIndicator="true"]/cbc:AllowanceChargeReasonCode', ICD: '//cbc:ID/@schemeID | //cbc:CompanyID/@schemeID',
};

export default {
  id: 'codelists', title: 'Code Lists', icon: '🏷', group: 'Reference',
  render(main, app) {
    lists ||= getCodeLists();
    const env = new XPathEnv({ namespaces: { cac: NS.cac, cbc: NS.cbc } });
    const used = (key) => {
      if (!app.current?.dom || !USED[key]) return new Set();
      try { return new Set(env.evaluate(USED[key], app.current.dom).map((n) => (n.nodeValue ?? n.textContent).trim())); } catch { return new Set(); }
    };
    const side = h('div');
    const right = h('div');
    const draw = () => {
      const l = lists.find((x) => x.key === state.list) || lists[0];
      const u = used(l.key);
      const q = state.q.toLowerCase();
      const codes = l.codes.filter((c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
      mount(side, h('table.t', h('tbody', lists.map((x) => {
        const tr = h('tr', { class: x.key === l.key ? 'sel' : '', style: { cursor: 'pointer' } }, h('td', h('strong', x.key), h('div.small.muted', x.title)), h('td.num.small', String(x.codes.length)));
        tr.addEventListener('click', () => { state.list = x.key; draw(); });
        return tr;
      }))));
      mount(right, card(l.title, h('div',
        h('div.small.muted', `Used for ${l.terms}${l.rules.length ? ` · validated by ${l.rules.join(', ')}` : ''}${u.size ? ` · ${u.size} value(s) used in current document` : ''}`),
        h('div.toolbar', { style: { marginTop: '8px' } },
          h('input.search', { type: 'search', placeholder: 'Filter codes…', value: state.q, oninput: debounce((e) => { state.q = e.target.value; draw(); const s = right.querySelector('input.search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 200) }),
          h('span.small.muted', `${codes.length} of ${l.codes.length}`),
          h('button.btn.sm', { onclick: () => download(`${l.key}.csv`, ['code,name', ...l.codes.map((c) => `"${c.code}","${c.name.replace(/"/g, '""')}"`)].join('\r\n'), 'text/csv') }, 'Export CSV')),
        h('div.scroll.h600', h('table.t', h('thead', h('tr', h('th', 'Code'), h('th', 'Name'), h('th', ''))), h('tbody', codes.slice(0, 3000).map((c) => h('tr', { class: u.has(c.code) ? 'sel' : '' },
          h('td.mono', c.code), h('td', c.name || h('span.muted', '—'), u.has(c.code) ? h('span.pill.info', { style: { marginLeft: '6px' } }, 'used') : null),
          h('td', h('button.btn.sm.ghost', { onclick: () => copyText(c.code, `Copied ${c.code}`) }, 'Copy'))))))))));
    };
    mount(main, pageHead('Code Lists', 'Allowed values from the EN 16931 validation artefacts, with names. Country and currency names come from the browser\'s built-in locale data.'),
      h('div.grid', { style: { gridTemplateColumns: 'minmax(220px, 320px) 1fr' } }, card('Lists', h('div.scroll.h600', side), { flush: true }), right));
    draw();
  },
};
