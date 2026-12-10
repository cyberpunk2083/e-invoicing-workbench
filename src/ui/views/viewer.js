import { h, mount, card, table, fmtAmount, download, copyText, pill } from '../dom.js';
import { pageHead, needDocument } from '../app.js';
import { codeName } from '../../data/codelists.js';
import { checkTotals } from '../../invoice/calc.js';

const cn = (list, code) => (code ? h('span', { title: codeName(list, code) || '' }, code, codeName(list, code) ? h('span.muted', ` · ${codeName(list, code)}`) : null) : '');

function addressLines(a) {
  if (!a) return [];
  return [a.street, a.additional, a.line3, [a.postalZone, a.city].filter(Boolean).join(' '), a.subentity, a.country ? `${codeName('ISO3166', a.country) || ''} (${a.country})` : ''].filter(Boolean);
}

function partyBlock(title, p) {
  if (!p) return h('div.party', h('h4', title), h('div.muted', 'Not specified'));
  const ids = [
    ['VAT number', p.vat, 'BT-31/48'], ['Tax registration', p.taxRegistration], ['Legal registration', p.legalId && `${p.legalId}${p.legalIdScheme ? ` (scheme ${p.legalIdScheme})` : ''}`],
    ['Endpoint ID', p.endpoint && `${p.endpointScheme ? p.endpointScheme + ':' : ''}${p.endpoint}`],
    ...p.identifiers.map((i) => ['Identifier', `${i.scheme ? i.scheme + ':' : ''}${i.id}`]),
    ['Legal form', p.legalForm],
  ].filter((x) => x[1]);
  return h('div.party',
    h('h4', title), h('div.name', p.name), p.tradingName && p.tradingName !== p.name ? h('div.muted', `Trading as ${p.tradingName}`) : null,
    h('div.small', addressLines(p.address).map((l) => h('div', l))),
    h('dl.kv', { style: { marginTop: '8px' } }, ids.map(([k, v]) => [h('dt', k), h('dd.mono', v)]),
      p.contact?.name ? [h('dt', 'Contact'), h('dd', p.contact.name)] : null,
      p.contact?.phone ? [h('dt', 'Phone'), h('dd', p.contact.phone)] : null,
      p.contact?.email ? [h('dt', 'Email'), h('dd', p.contact.email)] : null));
}

export default {
  id: 'viewer', title: 'Invoice Viewer', icon: '🧾', group: 'Workbench',
  render(main, app) {
    const draw = () => {
      const c = app.current;
      if (!c?.invoice) {
        mount(main, pageHead('Invoice Viewer', 'Human-readable rendering of UBL Invoice / CreditNote and CII documents'),
          c?.error ? h('div.verdict.bad', c.error) : null, needDocument(app));
        return;
      }
      const inv = c.invoice, cur = inv.currency;
      const A = (v) => fmtAmount(v, '');
      const r = app.report;
      const { diffs } = checkTotals(inv);

      const header = card(null, h('div.inv-head',
        h('div',
          h('div.inv-title', `${inv.docType === 'CreditNote' ? 'Credit note' : 'Invoice'} ${inv.id}`),
          h('div.muted', cn('UNCL1001', inv.typeCode), ' · ', inv.syntax === 'CII' ? 'UN/CEFACT CII' : 'UBL 2.1'),
          h('dl.kv', { style: { marginTop: '10px' } },
            h('dt', 'Issue date'), h('dd', inv.issueDate),
            inv.dueDate ? [h('dt', 'Due date'), h('dd', inv.dueDate)] : null,
            inv.taxPointDate ? [h('dt', 'Tax point date'), h('dd', inv.taxPointDate)] : null,
            h('dt', 'Currency'), h('dd', cur, inv.taxCurrency ? ` (VAT accounting: ${inv.taxCurrency})` : ''),
            inv.period.start || inv.period.end ? [h('dt', 'Invoicing period'), h('dd', `${inv.period.start || '…'} – ${inv.period.end || '…'}`)] : null,
            h('dt', 'Specification'), h('dd.small.mono', inv.customizationId || '—'),
            h('dt', 'Process'), h('dd.small.mono', inv.profileId || '—'))),
        h('div.totals-box',
          r ? h('div', { style: { marginBottom: '8px', textAlign: 'right' } }, r.ok ? pill('ok', '✔ Valid') : pill('fatal', `✖ ${r.counts.fatal} errors`), ' ', r.counts.warning ? pill('warning', `${r.counts.warning} warnings`) : null) : null,
          row('Sum of line net amounts', A(inv.totals.lineExtension)),
          inv.totals.allowanceTotal ? row('Allowances', `− ${A(inv.totals.allowanceTotal)}`) : null,
          inv.totals.chargeTotal ? row('Charges', `+ ${A(inv.totals.chargeTotal)}`) : null,
          row('Total without VAT', A(inv.totals.taxExclusive)),
          row('VAT', A(inv.taxTotal)),
          row('Total with VAT', A(inv.totals.taxInclusive)),
          inv.totals.prepaid ? row('Paid amount', `− ${A(inv.totals.prepaid)}`) : null,
          inv.totals.rounding ? row('Rounding', A(inv.totals.rounding)) : null,
          h('div.row.grand', h('span', 'Amount due'), h('span', fmtAmount(inv.totals.payable, cur))))));

      const refs = [
        ['Buyer reference', inv.buyerReference, 'BT-10'], ['Purchase order', inv.orderReference, 'BT-13'], ['Sales order', inv.salesOrderReference, 'BT-14'],
        ['Contract', inv.contractReference, 'BT-12'], ['Project', inv.projectReference, 'BT-11'], ['Despatch advice', inv.despatchReference, 'BT-16'],
        ['Receiving advice', inv.receiptReference, 'BT-15'], ['Tender / lot', inv.originatorReference, 'BT-17'], ['Buyer accounting ref.', inv.accountingCost, 'BT-19'],
        ...inv.billingReferences.map((b) => ['Preceding invoice', `${b.id}${b.date ? ` (${b.date})` : ''}`, 'BT-25']),
      ].filter((x) => x[1]);

      const parties = card('Parties', h('div.grid.g2', partyBlock('Seller', inv.seller), partyBlock('Buyer', inv.buyer),
        inv.payee ? partyBlock('Payee', inv.payee) : null, inv.taxRepresentative ? partyBlock('Seller tax representative', inv.taxRepresentative) : null));

      const refCard = card('References & payment', h('div.grid.g2',
        h('dl.kv', refs.length ? refs.map(([k, v, bt]) => [h('dt', k, ' ', h('span.tag', bt)), h('dd', v)]) : h('dd.muted', 'No references')),
        h('div',
          inv.paymentMeans.map((pm) => h('dl.kv', { style: { marginBottom: '8px' } },
            h('dt', 'Payment means'), h('dd', cn('UNCL4461', pm.code), pm.text ? ` – ${pm.text}` : ''),
            pm.paymentId ? [h('dt', 'Remittance info'), h('dd.mono', pm.paymentId)] : null,
            pm.accounts.map((a) => [h('dt', 'Account'), h('dd.mono', a.id, a.bic ? ` · BIC ${a.bic}` : '', a.name ? h('div.small.muted', a.name) : null)]),
            pm.card ? [h('dt', 'Card'), h('dd.mono', pm.card)] : null,
            pm.mandate ? [h('dt', 'Mandate'), h('dd.mono', pm.mandate)] : null)),
          inv.paymentTerms ? h('dl.kv', h('dt', 'Payment terms'), h('dd', inv.paymentTerms)) : null,
          inv.delivery.date || inv.delivery.address?.country || inv.delivery.partyName ? h('dl.kv', { style: { marginTop: '8px' } },
            h('dt', 'Delivery'), h('dd', [inv.delivery.partyName, inv.delivery.date, inv.delivery.locationId, ...addressLines(inv.delivery.address)].filter(Boolean).join(' · '))) : null)));

      const lines = card(`Invoice lines (${inv.lines.length})`, h('div.scroll', table([
        { label: '#', render: (l) => l.id },
        { label: 'Item', render: (l) => h('div', h('strong', l.name), l.description ? h('div.small.muted', l.description) : null,
          h('div.small.muted', [l.sellersId && `Seller ID ${l.sellersId}`, l.buyersId && `Buyer ID ${l.buyersId}`, l.standardId && `${l.standardScheme || 'Std'} ${l.standardId}`, l.orderLineRef && `PO line ${l.orderLineRef}`].filter(Boolean).join(' · ')),
          l.note ? h('div.small', `Note: ${l.note}`) : null,
          l.periodStart || l.periodEnd ? h('div.small.muted', `Period ${l.periodStart} – ${l.periodEnd}`) : null,
          l.attributes.length ? h('div.small.muted', l.attributes.map((a) => `${a.name}: ${a.value}`).join(' · ')) : null) },
        { label: 'Quantity', cls: 'num', render: (l) => h('span', l.quantity, ' ', h('span', { title: codeName('REC20', l.unit) }, l.unit)) },
        { label: 'Unit price', cls: 'num', render: (l) => h('div', A(l.price), l.baseQuantity && l.baseQuantity !== '1' ? h('div.small.muted', `per ${l.baseQuantity} ${l.baseQuantityUnit}`) : null, l.grossPrice ? h('div.small.muted', `gross ${A(l.grossPrice)} − ${A(l.priceDiscount)}`) : null) },
        { label: 'Allowances / charges', render: (l) => l.allowanceCharges.map((a) => h('div.small', `${a.charge ? '+' : '−'} ${A(a.amount)} ${a.reason || codeName(a.charge ? 'UNCL7161' : 'UNCL5189', a.reasonCode) || ''}`)) },
        { label: 'VAT', render: (l) => h('span', { title: codeName('UNCL5305', l.vatCategory) }, `${l.vatCategory} ${l.vatRate !== '' ? l.vatRate + '%' : ''}`) },
        { label: 'Net amount', cls: 'num', render: (l) => A(l.lineExtension) },
      ], inv.lines)), { flush: true });

      const acs = inv.allowanceCharges.length ? card('Document level allowances & charges', table([
        { label: 'Type', render: (a) => (a.charge ? pill('warning', 'Charge') : pill('ok', 'Allowance')) },
        { label: 'Reason', render: (a) => [a.reason, a.reasonCode ? h('span.muted', ` (${a.reasonCode} ${codeName(a.charge ? 'UNCL7161' : 'UNCL5189', a.reasonCode)})`) : null] },
        { label: 'Base', cls: 'num', render: (a) => A(a.baseAmount) }, { label: '%', cls: 'num', render: (a) => a.percent },
        { label: 'VAT', render: (a) => `${a.vatCategory} ${a.vatRate}%` }, { label: 'Amount', cls: 'num', render: (a) => A(a.amount) },
      ], inv.allowanceCharges), { flush: true }) : null;

      const vat = card('VAT breakdown', table([
        { label: 'Category', render: (b) => cn('UNCL5305', b.category) },
        { label: 'Rate', cls: 'num', render: (b) => (b.rate !== '' ? `${b.rate}%` : '') },
        { label: 'Taxable amount', cls: 'num', render: (b) => A(b.taxable) },
        { label: 'VAT amount', cls: 'num', render: (b) => A(b.tax) },
        { label: 'Exemption', render: (b) => [b.exemptionCode, b.exemptionReason].filter(Boolean).join(' – ') },
      ], inv.vatBreakdown), { flush: true });

      const check = card('Arithmetic check (EN 16931 calculation model)', diffs.length
        ? table([{ label: 'Check', key: 'label' }, { label: 'Term', render: (d) => h('span.tag', d.term) }, { label: 'Stated', cls: 'num', key: 'stated' }, { label: 'Calculated', cls: 'num', key: 'calculated' }, { label: 'Difference', cls: 'num', key: 'delta' }], diffs)
        : h('div', pill('ok', '✔'), ' Line amounts, totals and VAT recalculate exactly to the stated values.'), { flush: !!diffs.length });

      const notes = inv.notes.length ? card('Notes', inv.notes.map((n) => h('p', { style: { margin: '0 0 6px' } }, n))) : null;
      const att = inv.attachments.length ? card('Attachments & supporting documents', table([
        { label: 'ID', key: 'id' }, { label: 'Description', key: 'description' }, { label: 'Type', render: (a) => a.typeCode },
        { label: 'File', render: (a) => (a.data ? `${a.filename || '(unnamed)'} · ${a.mime} · ${(a.size / 1024).toFixed(1)} KiB` : a.uri ? h('span.mono.small', a.uri) : '') },
        { label: '', render: (a) => (a.data ? h('button.btn.sm', { onclick: () => downloadAttachment(a) }, 'Save') : '') },
      ], inv.attachments), { flush: true }) : null;

      mount(main, pageHead('Invoice Viewer', c.name, [
        h('button.btn', { onclick: () => app.navigate('validator') }, 'Validation report'),
        h('button.btn', { onclick: () => copyText(JSON.stringify(inv, null, 2), 'Invoice model JSON copied') }, 'Copy as JSON'),
        h('button.btn', { onclick: () => download(c.name.replace(/\.xml$/i, '') + '.json', JSON.stringify(inv, null, 2), 'application/json') }, 'Export JSON'),
        h('button.btn', { onclick: () => app.navigate('generator', { fromCurrent: true }) }, inv.syntax === 'CII' ? 'Convert to UBL' : 'Edit in Generator'),
        h('button.btn', { onclick: () => window.print(), title: 'Print, or choose "Save as PDF" in the print dialog' }, 'Print / PDF'),
      ]), header, parties, refCard, lines, acs, vat, check, notes, att);
    };
    draw();
    return app.on(draw);
  },
};

function row(l, v) { return h('div.row', h('span.muted', l), h('span.num', v)); }

function downloadAttachment(a) {
  const bin = atob(a.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  download(a.filename || `${a.id}.bin`, new Blob([bytes], { type: a.mime || 'application/octet-stream' }));
}
