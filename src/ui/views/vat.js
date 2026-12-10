import { h, mount, card, table, pill, fmtAmount, copyText } from '../dom.js';
import { pageHead } from '../app.js';
import { calculate, checkTotals } from '../../invoice/calc.js';
import { NAMES } from '../../data/codelists.js';

const state = {
  currency: 'EUR',
  lines: [
    { quantity: '10', price: '9.99', baseQuantity: '', vatCategory: 'S', vatRate: '21', discount: '' },
    { quantity: '3', price: '33.333', baseQuantity: '', vatCategory: 'S', vatRate: '6', discount: '1.00' },
    { quantity: '1', price: '250', baseQuantity: '', vatCategory: 'Z', vatRate: '0', discount: '' },
  ],
  docAllowance: '', docAllowanceCat: 'S', docAllowanceRate: '21', docCharge: '', docChargeCat: 'S', docChargeRate: '21', prepaid: '',
};

export default {
  id: 'vat', title: 'VAT Calculator', icon: '％', group: 'Reference',
  render(main, app) {
    const out = h('div');
    const linesBox = h('div');
    const cats = Object.entries(NAMES.UNCL5305).map(([k, v]) => [k, `${k} – ${v}`]);
    const inp = (obj, key, attrs = {}) => h('input', { type: attrs.type || 'number', step: 'any', value: obj[key], style: { width: attrs.w || '90px' }, oninput: (e) => { obj[key] = e.target.value; calc(); } });
    const sel = (obj, key) => h('select', { onchange: (e) => { obj[key] = e.target.value; calc(); } }, cats.map(([v, l]) => h('option', { value: v, selected: obj[key] === v }, l)));

    const drawLines = () => mount(linesBox, h('table.t', h('thead', h('tr', ['Qty', 'Net price', 'Base qty', 'Line allowance', 'VAT category', 'Rate %', ''].map((x) => h('th', x)))),
      h('tbody', state.lines.map((l, i) => h('tr', h('td', inp(l, 'quantity')), h('td', inp(l, 'price')), h('td', inp(l, 'baseQuantity')), h('td', inp(l, 'discount')), h('td', sel(l, 'vatCategory')), h('td', inp(l, 'vatRate', { w: '70px' })),
        h('td', h('button.btn.sm', { onclick: () => { state.lines.splice(i, 1); drawLines(); calc(); } }, '✕')))))),
      h('button.btn.sm', { style: { margin: '8px' }, onclick: () => { state.lines.push({ quantity: '1', price: '0', baseQuantity: '', vatCategory: 'S', vatRate: '21', discount: '' }); drawLines(); calc(); } }, '+ Line'));

    const calc = () => {
      const model = {
        lines: state.lines.map((l) => ({ ...l, allowanceCharges: l.discount ? [{ charge: false, amount: l.discount }] : [] })),
        allowanceCharges: [
          state.docAllowance ? { charge: false, amount: state.docAllowance, vatCategory: state.docAllowanceCat, vatRate: state.docAllowanceRate } : null,
          state.docCharge ? { charge: true, amount: state.docCharge, vatCategory: state.docChargeCat, vatRate: state.docChargeRate } : null,
        ].filter(Boolean),
        prepaid: state.prepaid,
      };
      const t = calculate(model);
      const steps = t.lines.map((l, i) => {
        const base = l.baseQuantity && l.baseQuantity !== '1' ? ` ÷ ${l.baseQuantity}` : '';
        return `Line ${i + 1}: round(${l.quantity} × ${l.price}${base}, 2)${l.discount ? ` − ${l.discount}` : ''} = ${l.net.toFixed(2)}  [${l.vatCategory} ${l.vatRate}%]`;
      });
      const text = [...steps, '',
        `BT-106 Sum of line net amounts      = ${t.lineExtension.toFixed(2)}`,
        t.hasAllowances ? `BT-107 Document allowances          = ${t.allowanceTotal.toFixed(2)}` : null,
        t.hasCharges ? `BT-108 Document charges             = ${t.chargeTotal.toFixed(2)}` : null,
        `BT-109 Total without VAT            = ${t.taxExclusive.toFixed(2)}`,
        ...t.breakdown.map((b) => `BT-117 VAT ${b.category} ${b.rate}%: round(${b.taxable.toFixed(2)} × ${b.rate} ÷ 100, 2) = ${b.tax.toFixed(2)}`),
        `BT-110 Total VAT                    = ${t.taxTotal.toFixed(2)}`,
        `BT-112 Total with VAT               = ${t.taxInclusive.toFixed(2)}`,
        t.prepaid.isZero() ? null : `BT-113 Paid amount                  = ${t.prepaid.toFixed(2)}`,
        `BT-115 Amount due for payment       = ${t.payable.toFixed(2)}`].filter((x) => x !== null).join('\n');
      mount(out,
        card('VAT breakdown (BG-23)', table([
          { label: 'Category', render: (b) => `${b.category} – ${NAMES.UNCL5305[b.category] || ''}` }, { label: 'Rate', cls: 'num', render: (b) => `${b.rate}%` },
          { label: 'Taxable amount (BT-116)', cls: 'num', render: (b) => b.taxable.toFixed(2) }, { label: 'VAT amount (BT-117)', cls: 'num', render: (b) => b.tax.toFixed(2) },
        ], t.breakdown), { flush: true }),
        card('Calculation steps (EN 16931 rounding: each line and each VAT amount rounded to 2 decimals)', h('pre.code', { style: { padding: '10px', margin: 0 } }, text),
          { right: h('button.btn.sm', { onclick: () => copyText(text, 'Calculation copied') }, 'Copy') }),
        h('div.grid.g4', stat('Total without VAT', fmtAmount(t.taxExclusive.toFixed(2), state.currency)), stat('VAT', fmtAmount(t.taxTotal.toFixed(2), state.currency)),
          stat('Total with VAT', fmtAmount(t.taxInclusive.toFixed(2), state.currency)), stat('Amount due', fmtAmount(t.payable.toFixed(2), state.currency))));
    };

    let docCheck = null;
    if (app.current?.invoice) {
      const { calc: c, diffs } = checkTotals(app.current.invoice);
      docCheck = card(`Recalculation of current document (${app.current.name})`, h('div',
        diffs.length ? h('div', pill('fatal', `${diffs.length} difference(s)`), table([{ label: 'Check', key: 'label' }, { label: 'Term', render: (d) => h('span.tag', d.term) }, { label: 'Stated', cls: 'num', key: 'stated' }, { label: 'Calculated', cls: 'num', key: 'calculated' }, { label: 'Δ', cls: 'num', key: 'delta' }], diffs))
          : h('div', pill('ok', '✔'), ' All amounts in the document recalculate exactly.'),
        h('div.small.muted', { style: { marginTop: '6px' } }, `Recalculated: line total ${c.lineExtension.toFixed(2)}, VAT ${c.taxTotal.toFixed(2)}, payable ${c.payable.toFixed(2)}.`),
        h('button.btn.sm', { style: { marginTop: '8px' }, onclick: () => {
          state.currency = app.current.invoice.currency;
          state.lines = app.current.invoice.lines.map((l) => ({ quantity: l.quantity, price: l.price, baseQuantity: l.baseQuantity, vatCategory: l.vatCategory, vatRate: l.vatRate, discount: '' }));
          app.render();
        } }, 'Load its lines into the calculator')));
    }

    const docInputs = h('div.toolbar',
      h('span.small', 'Document allowance'), inp(state, 'docAllowance'), sel(state, 'docAllowanceCat'), inp(state, 'docAllowanceRate', { w: '60px' }),
      h('span.small', 'Document charge'), inp(state, 'docCharge'), sel(state, 'docChargeCat'), inp(state, 'docChargeRate', { w: '60px' }),
      h('span.small', 'Paid'), inp(state, 'prepaid'),
      h('span.small', 'Currency'), h('input', { type: 'text', value: state.currency, style: { width: '60px' }, oninput: (e) => { state.currency = e.target.value; calc(); } }));

    mount(main, pageHead('VAT Calculator', 'Line amounts, VAT breakdown per category/rate and document totals following the EN 16931 calculation rules (BR-CO-10…17)'),
      docCheck, card('Invoice lines', linesBox, { flush: true }), card('Document level', docInputs), out);
    drawLines();
    calc();
  },
};

function stat(l, v) { return h('div.card', h('div.stat', h('div.v', { style: { fontSize: '18px' } }, v), h('div.l', l))); }
