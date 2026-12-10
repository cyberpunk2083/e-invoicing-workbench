import { h, mount, card, field, toast, download, copyText, debounce, fmtAmount, pill } from '../dom.js';
import { pageHead } from '../app.js';
import { generateUbl, sampleModel, PEPPOL_CUSTOMIZATION, PEPPOL_PROFILE, EN16931_CUSTOMIZATION } from '../../invoice/generator.js';
import { NAMES } from '../../data/codelists.js';
import { sourceView } from '../xmlview.js';
import { validateXml } from '../../validation/engine.js';

const STORE = 'eiw.generator.v1';
let model = null;

const opts = (list, extra = []) => [...extra, ...Object.entries(NAMES[list] || {}).map(([k, v]) => [k, `${k} – ${v}`])];

/** Convert a parsed invoice (parser.js) into a generator model. */
export function modelFromInvoice(inv) {
  const pm = inv.paymentMeans[0] || {};
  const acct = pm.accounts?.[0] || {};
  const exemptions = {};
  for (const b of inv.vatBreakdown) if (b.exemptionCode || b.exemptionReason) exemptions[b.category] = { code: b.exemptionCode, text: b.exemptionReason };
  return {
    docType: inv.docType, customizationId: inv.customizationId, profileId: inv.profileId, id: inv.id, issueDate: inv.issueDate, dueDate: inv.dueDate,
    typeCode: inv.typeCode, currency: inv.currency, buyerReference: inv.buyerReference, orderReference: inv.orderReference, salesOrderReference: inv.salesOrderReference,
    contractReference: inv.contractReference, projectReference: inv.projectReference, notes: inv.notes, paymentTerms: inv.paymentTerms, accountingCost: inv.accountingCost,
    period: inv.period, billingReferences: inv.billingReferences, despatchReference: inv.despatchReference, receiptReference: inv.receiptReference,
    seller: inv.seller, buyer: inv.buyer, delivery: inv.delivery,
    paymentMeans: { code: pm.code, text: pm.text, paymentId: pm.paymentId, iban: acct.id, accountName: acct.name, bic: acct.bic },
    allowanceCharges: inv.allowanceCharges.map((a) => ({ ...a })), prepaid: inv.totals.prepaid, rounding: inv.totals.rounding, exemptions,
    attachments: inv.attachments,
    lines: inv.lines.map((l) => ({ ...l, allowanceCharges: l.allowanceCharges.map((a) => ({ ...a })) })),
  };
}

export default {
  id: 'generator', title: 'Invoice Generator', icon: '✎', group: 'Workbench',
  render(main, app, params) {
    if (params.fromCurrent && app.current?.invoice) model = modelFromInvoice(app.current.invoice);
    if (!model) { try { model = JSON.parse(localStorage.getItem(STORE)) || sampleModel(); } catch { model = sampleModel(); } }
    const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(model)); } catch { /* ignore */ } };

    const preview = h('div');
    const totalsBox = h('div');
    const valBox = h('div');
    let last = null;
    const refresh = debounce(() => {
      persist();
      try {
        last = generateUbl(model, app.structure);
        const t = last.totals, cur = model.currency;
        mount(totalsBox, h('div.totals-box', { style: { marginLeft: 0 } },
          r('Sum of line net amounts', t.lineExtension.toFixed(2)), t.hasAllowances ? r('Allowances', t.allowanceTotal.toFixed(2)) : null, t.hasCharges ? r('Charges', t.chargeTotal.toFixed(2)) : null,
          r('Total without VAT', t.taxExclusive.toFixed(2)),
          t.breakdown.map((b) => r(`VAT ${b.category} ${b.rate.toString()}% on ${b.taxable.toFixed(2)}`, b.tax.toFixed(2))),
          r('Total with VAT', t.taxInclusive.toFixed(2)),
          h('div.row.grand', h('span', 'Amount due'), h('span', fmtAmount(t.payable.toFixed(2), cur)))));
        const sv = sourceView(last.xml);
        sv.style.maxHeight = '60vh';
        mount(preview, sv);
        mount(valBox, h('span.muted.small', 'Press "Validate" to check against the active rule sets.'));
      } catch (e) { mount(preview, h('div.verdict.bad', e.message)); }
    }, 250);

    const bind = (obj, key, attrs = {}) => {
      const tag = attrs.options ? 'select' : 'input';
      const el = tag === 'select'
        ? h('select', { onchange: (e) => { obj[key] = e.target.value; refresh(); } }, attrs.options.map(([v, l]) => h('option', { value: v, selected: String(obj[key] ?? '') === v }, l)))
        : h('input', { type: attrs.type || 'text', value: obj[key] ?? '', placeholder: attrs.placeholder || '', step: attrs.step, oninput: (e) => { obj[key] = e.target.value; refresh(); } });
      return el;
    };
    const F = (label, obj, key, bt, a) => field(label, bind(obj, key, a), bt);

    const partyForm = (p, role) => {
      p.address ||= {}; p.contact ||= {}; p.identifiers ||= [];
      return h('div.form-grid',
        F('Legal name', p, 'name', role === 'seller' ? 'BT-27' : 'BT-44'), F('Trading name', p, 'tradingName', role === 'seller' ? 'BT-28' : 'BT-45'),
        F('VAT identifier', p, 'vat', role === 'seller' ? 'BT-31' : 'BT-48', { placeholder: 'e.g. DE123456789' }),
        F('Legal registration ID', p, 'legalId', role === 'seller' ? 'BT-30' : 'BT-47'), F('Legal ID scheme (ICD)', p, 'legalIdScheme', '', { placeholder: 'e.g. 0208' }),
        F('Endpoint ID', p, 'endpoint', role === 'seller' ? 'BT-34' : 'BT-49'), F('Endpoint scheme (EAS)', p, 'endpointScheme', '', { options: opts('EAS', [['', '—']]) }),
        F('Street', p.address, 'street'), F('Additional street', p.address, 'additional'), F('City', p.address, 'city'), F('Post code', p.address, 'postalZone'),
        F('Country', p.address, 'country', '', { placeholder: 'ISO 3166 alpha-2' }),
        F('Contact name', p.contact, 'name'), F('Phone', p.contact, 'phone'), F('Email', p.contact, 'email'));
    };

    const linesBox = h('div');
    const drawLines = () => {
      mount(linesBox, model.lines.map((l, i) => {
        l.allowanceCharges ||= [];
        return h('div.line-card',
          h('div.toolbar', h('strong', `Line ${i + 1}`), h('span.grow'),
            h('button.btn.sm', { onclick: () => { model.lines.splice(i + 1, 0, JSON.parse(JSON.stringify({ ...l, id: String(model.lines.length + 1) }))); drawLines(); refresh(); } }, 'Duplicate'),
            h('button.btn.sm', { onclick: () => { model.lines.splice(i, 1); drawLines(); refresh(); } }, 'Remove')),
          h('div.form-grid',
            F('Line ID', l, 'id', 'BT-126'), F('Item name', l, 'name', 'BT-153'), F('Description', l, 'description', 'BT-154'), F('Seller item ID', l, 'sellersId', 'BT-155'),
            F('Quantity', l, 'quantity', 'BT-129', { type: 'number', step: 'any' }), F('Unit', l, 'unit', 'BT-130', { options: opts('REC20') }),
            F('Net price', l, 'price', 'BT-146', { type: 'number', step: 'any' }), F('Base quantity', l, 'baseQuantity', 'BT-149', { type: 'number', step: 'any', placeholder: '1' }),
            F('VAT category', l, 'vatCategory', 'BT-151', { options: opts('UNCL5305') }), F('VAT rate %', l, 'vatRate', 'BT-152', { type: 'number', step: 'any' }),
            F('Buyer accounting ref.', l, 'accountingCost', 'BT-133'), F('PO line ref.', l, 'orderLineRef', 'BT-132')),
          l.allowanceCharges.map((ac, j) => h('div.form-grid', { style: { marginTop: '8px' } },
            F('Line allowance/charge', ac, 'charge', '', { options: [['', 'Allowance'], ['true', 'Charge']] }),
            F('Amount', ac, 'amount', 'BT-136/141', { type: 'number', step: 'any' }), F('Reason', ac, 'reason'), F('Reason code', ac, 'reasonCode'),
            h('button.btn.sm', { style: { alignSelf: 'end' }, onclick: () => { l.allowanceCharges.splice(j, 1); drawLines(); refresh(); } }, 'Remove'))),
          h('button.btn.sm', { style: { marginTop: '8px' }, onclick: () => { l.allowanceCharges.push({ charge: '', amount: '0', reason: 'Discount', reasonCode: '95' }); drawLines(); refresh(); } }, '+ Line allowance / charge'));
      }));
      // normalise charge flags (select gives '' or 'true')
      for (const l of model.lines) for (const ac of l.allowanceCharges) ac.charge = ac.charge === true || ac.charge === 'true';
    };
    drawLines();

    const docAcBox = h('div');
    const drawDocAc = () => mount(docAcBox, (model.allowanceCharges ||= []).map((ac, j) => h('div.form-grid', { style: { marginBottom: '8px' } },
      F('Type', ac, 'charge', '', { options: [['', 'Allowance (BG-20)'], ['true', 'Charge (BG-21)']] }),
      F('Amount', ac, 'amount', 'BT-92/99', { type: 'number', step: 'any' }), F('Reason', ac, 'reason', 'BT-97/104'), F('Reason code', ac, 'reasonCode', 'BT-98/105'),
      F('VAT category', ac, 'vatCategory', 'BT-95/102', { options: opts('UNCL5305') }), F('VAT rate %', ac, 'vatRate', 'BT-96/103', { type: 'number', step: 'any' }),
      h('button.btn.sm', { style: { alignSelf: 'end' }, onclick: () => { model.allowanceCharges.splice(j, 1); drawDocAc(); refresh(); } }, 'Remove'))));
    drawDocAc();

    model.paymentMeans ||= {}; model.delivery ||= { address: {} }; model.delivery.address ||= {}; model.period ||= {};
    const sec = (title, body, open = true) => h('details.sec', { open }, h('summary', title), h('div.inner', body));

    const form = h('div',
      sec('Document', h('div.form-grid',
        F('Document type', model, 'docType', '', { options: [['Invoice', 'Invoice'], ['CreditNote', 'Credit note']] }),
        F('Type code', model, 'typeCode', 'BT-3', { options: opts('UNCL1001').filter(([k]) => ['380', '381', '383', '384', '386', '389', '261', '326', '393', '396', '751', '875', '876', '877'].includes(k)) }),
        F('Specification', model, 'customizationId', 'BT-24', { options: [[PEPPOL_CUSTOMIZATION, 'Peppol BIS Billing 3.0'], [EN16931_CUSTOMIZATION, 'EN 16931 (no CIUS)'], ['urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0', 'XRechnung 3.0 (CIUS)']] }),
        F('Business process', model, 'profileId', 'BT-23', { placeholder: PEPPOL_PROFILE }),
        F('Invoice number', model, 'id', 'BT-1'), F('Issue date', model, 'issueDate', 'BT-2', { type: 'date' }), F('Due date', model, 'dueDate', 'BT-9', { type: 'date' }),
        F('Currency', model, 'currency', 'BT-5'), F('Buyer reference', model, 'buyerReference', 'BT-10'), F('Purchase order', model, 'orderReference', 'BT-13'),
        F('Contract reference', model, 'contractReference', 'BT-12'), F('Project reference', model, 'projectReference', 'BT-11'),
        F('Period start', model.period, 'start', 'BT-73', { type: 'date' }), F('Period end', model.period, 'end', 'BT-74', { type: 'date' }),
        field('Note', h('input', { value: (model.notes || [])[0] || '', oninput: (e) => { model.notes = e.target.value ? [e.target.value] : []; refresh(); } }), 'BT-22'),
        field('Preceding invoice', h('input', { value: (model.billingReferences || [])[0]?.id || '', oninput: (e) => { model.billingReferences = e.target.value ? [{ id: e.target.value, date: '' }] : []; refresh(); } }), 'BT-25'))),
      sec('Seller', partyForm(model.seller ||= {}, 'seller')),
      sec('Buyer', partyForm(model.buyer ||= {}, 'buyer')),
      sec('Delivery & payment', h('div.form-grid',
        F('Actual delivery date', model.delivery, 'date', 'BT-72', { type: 'date' }), F('Deliver-to country', model.delivery.address, 'country', 'BT-80'),
        F('Payment means', model.paymentMeans, 'code', 'BT-81', { options: opts('UNCL4461', [['', '—']]) }), F('Payment reference', model.paymentMeans, 'paymentId', 'BT-83'),
        F('IBAN / account', model.paymentMeans, 'iban', 'BT-84'), F('Account name', model.paymentMeans, 'accountName', 'BT-85'), F('BIC', model.paymentMeans, 'bic', 'BT-86'),
        F('Payment terms', model, 'paymentTerms', 'BT-20'), F('Paid amount', model, 'prepaid', 'BT-113', { type: 'number', step: 'any' }), F('Rounding', model, 'rounding', 'BT-114', { type: 'number', step: 'any' }))),
      sec('VAT exemption reasons (per category)', h('div.form-grid', ['E', 'AE', 'K', 'G', 'O', 'Z'].map((cat) => {
        model.exemptions ||= {}; model.exemptions[cat] ||= { code: '', text: '' };
        return [F(`${cat} – reason code`, model.exemptions[cat], 'code', 'BT-121', { options: opts('VATEX', [['', '—']]) }), F(`${cat} – reason text`, model.exemptions[cat], 'text', 'BT-120')];
      })), false),
      sec('Document level allowances & charges', h('div', docAcBox, h('button.btn.sm', { onclick: () => { model.allowanceCharges.push({ charge: false, amount: '0', reason: 'Discount', reasonCode: '95', vatCategory: 'S', vatRate: '21' }); drawDocAc(); refresh(); } }, '+ Add allowance / charge')), false),
      sec('Invoice lines', h('div', linesBox, h('button.btn', { onclick: () => { model.lines.push({ id: String(model.lines.length + 1), name: '', quantity: '1', unit: 'C62', price: '0', vatCategory: 'S', vatRate: '21', allowanceCharges: [] }); drawLines(); refresh(); } }, '+ Add line'))));

    // normalise allowance/charge select values before generating
    const normalise = () => {
      for (const ac of model.allowanceCharges || []) ac.charge = ac.charge === true || ac.charge === 'true';
      for (const l of model.lines) for (const ac of l.allowanceCharges || []) ac.charge = ac.charge === true || ac.charge === 'true';
    };
    form.addEventListener('change', normalise, true);
    form.addEventListener('input', normalise, true);

    const validate = () => {
      normalise();
      const { xml } = generateUbl(model, app.structure);
      const r = validateXml(xml, { registry: app.registry, structure: app.structure });
      mount(valBox, h('div',
        h(`div.verdict.${r.ok ? 'ok' : 'bad'}`, r.ok ? '✔ Valid' : `✖ ${r.counts.fatal} errors`, h('span.small', { style: { fontWeight: 400 } }, ` · ${r.counts.warning} warnings · ${r.layers.map((l) => l.name).join(', ')}`)),
        r.issues.slice(0, 50).map((i) => h('div.small', { style: { margin: '4px 0' } }, pill(i.flag, i.id), ' ', i.message))));
    };

    mount(main, pageHead('Invoice Generator', 'Create EN 16931 / Peppol BIS 3.0 UBL documents with automatic calculation of line amounts, VAT breakdown and totals', [
      h('button.btn', { onclick: () => { model = sampleModel(); persist(); app.render(); } }, 'Reset to sample'),
      app.current?.invoice ? h('button.btn', { onclick: () => { model = modelFromInvoice(app.current.invoice); persist(); app.render(); toast('Form loaded from current document'); } }, 'Load from current document') : null,
      h('button.btn', { onclick: validate }, 'Validate'),
      h('button.btn', { onclick: () => { normalise(); copyText(generateUbl(model, app.structure).xml, 'XML copied'); } }, 'Copy XML'),
      h('button.btn', { onclick: () => { normalise(); download(`${model.id || 'invoice'}.xml`, generateUbl(model, app.structure).xml); } }, 'Download XML'),
      h('button.btn.primary', { onclick: () => { normalise(); app.setDocument(generateUbl(model, app.structure).xml, `${model.id || 'generated'}.xml`); app.navigate('viewer'); } }, 'Open in Workbench'),
    ]), h('div.split', h('div', form), h('div', card('Totals (calculated)', totalsBox), card('Validation', valBox), card('UBL XML preview', preview))));
    refresh();
  },
};

function r(l, v) { return h('div.row', h('span.muted', l), h('span.num', v)); }
