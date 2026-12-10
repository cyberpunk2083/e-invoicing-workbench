// Generates Peppol BIS Billing 3.0 / EN 16931 compliant UBL 2.1 Invoice and
// CreditNote XML from a form model. Element order is derived from the OASIS
// UBL 2.1 schema model, so output is always in XSD sequence order.
import { calculate, ZERO_TAX_CATEGORIES } from './calc.js';
import { escapeXml, NS } from '../core/xml.js';

export const PEPPOL_CUSTOMIZATION = 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0';
export const PEPPOL_PROFILE = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
export const EN16931_CUSTOMIZATION = 'urn:cen.eu:en16931:2017';

// Minimal element tree
const E = (name, children = [], attrs = {}) => ({ name, children: children.filter(Boolean), attrs });
const V = (name, text, attrs = {}) => (text === '' || text == null ? null : { name, text: String(text), attrs: clean(attrs), children: [] });
const clean = (a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v != null));
const A = (name, amount, cur) => V(name, amount, { currencyID: cur });

function address(a) {
  if (!a) return null;
  return E('cac:PostalAddress', [
    V('cbc:StreetName', a.street), V('cbc:AdditionalStreetName', a.additional), V('cbc:CityName', a.city),
    V('cbc:PostalZone', a.postalZone), V('cbc:CountrySubentity', a.subentity),
    a.line3 ? E('cac:AddressLine', [V('cbc:Line', a.line3)]) : null,
    E('cac:Country', [V('cbc:IdentificationCode', a.country)]),
  ]);
}

function party(p, { withEndpoint = true } = {}) {
  return E('cac:Party', [
    withEndpoint ? V('cbc:EndpointID', p.endpoint, { schemeID: p.endpointScheme }) : null,
    ...(p.identifiers || []).filter((x) => x.id).map((x) => E('cac:PartyIdentification', [V('cbc:ID', x.id, { schemeID: x.scheme })])),
    p.tradingName ? E('cac:PartyName', [V('cbc:Name', p.tradingName)]) : null,
    address(p.address),
    p.vat ? E('cac:PartyTaxScheme', [V('cbc:CompanyID', p.vat), E('cac:TaxScheme', [V('cbc:ID', 'VAT')])]) : null,
    p.taxRegistration ? E('cac:PartyTaxScheme', [V('cbc:CompanyID', p.taxRegistration), E('cac:TaxScheme', [V('cbc:ID', 'TAX')])]) : null,
    E('cac:PartyLegalEntity', [V('cbc:RegistrationName', p.name), V('cbc:CompanyID', p.legalId, { schemeID: p.legalIdScheme }), V('cbc:CompanyLegalForm', p.legalForm)]),
    p.contact && (p.contact.name || p.contact.phone || p.contact.email)
      ? E('cac:Contact', [V('cbc:Name', p.contact.name), V('cbc:Telephone', p.contact.phone), V('cbc:ElectronicMail', p.contact.email)]) : null,
  ]);
}

function taxCategory(tag, cat, rate, extra = []) {
  return E(tag, [V('cbc:ID', cat), ZERO_TAX_CATEGORIES.has(cat) && cat === 'O' ? null : V('cbc:Percent', rate === '' || rate == null ? '0' : rate), ...extra, E('cac:TaxScheme', [V('cbc:ID', 'VAT')])]);
}

function allowanceCharge(ac, cur, docLevel) {
  return E('cac:AllowanceCharge', [
    V('cbc:ChargeIndicator', ac.charge ? 'true' : 'false'),
    V('cbc:AllowanceChargeReasonCode', ac.reasonCode), V('cbc:AllowanceChargeReason', ac.reason),
    V('cbc:MultiplierFactorNumeric', ac.percent),
    A('cbc:Amount', ac.amount, cur), A('cbc:BaseAmount', ac.baseAmount, cur),
    docLevel ? taxCategory('cac:TaxCategory', ac.vatCategory || 'S', ac.vatRate) : null,
  ]);
}

/** Build the XML text for a form model. Returns {xml, totals}. */
export function generateUbl(m, structure) {
  const isCN = m.docType === 'CreditNote';
  const cur = m.currency || 'EUR';
  const t = calculate(m);
  const fx = (d) => d.toFixed(2);
  const rootName = isCN ? 'CreditNote' : 'Invoice';

  const lines = t.lines.map((l, i) => E(isCN ? 'cac:CreditNoteLine' : 'cac:InvoiceLine', [
    V('cbc:ID', l.id || String(i + 1)), V('cbc:Note', l.note),
    V(isCN ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity', l.quantity, { unitCode: l.unit || 'C62' }),
    A('cbc:LineExtensionAmount', fx(l.net), cur), V('cbc:AccountingCost', l.accountingCost),
    l.periodStart || l.periodEnd ? E('cac:InvoicePeriod', [V('cbc:StartDate', l.periodStart), V('cbc:EndDate', l.periodEnd)]) : null,
    l.orderLineRef ? E('cac:OrderLineReference', [V('cbc:LineID', l.orderLineRef)]) : null,
    ...(l.allowanceCharges || []).map((ac) => allowanceCharge(ac, cur, false)),
    E('cac:Item', [
      V('cbc:Description', l.description), V('cbc:Name', l.name),
      l.buyersId ? E('cac:BuyersItemIdentification', [V('cbc:ID', l.buyersId)]) : null,
      l.sellersId ? E('cac:SellersItemIdentification', [V('cbc:ID', l.sellersId)]) : null,
      l.standardId ? E('cac:StandardItemIdentification', [V('cbc:ID', l.standardId, { schemeID: l.standardScheme || '0160' })]) : null,
      l.origin ? E('cac:OriginCountry', [V('cbc:IdentificationCode', l.origin)]) : null,
      ...(l.classifications || []).filter((c) => c.code).map((c) => E('cac:CommodityClassification', [V('cbc:ItemClassificationCode', c.code, { listID: c.list || 'STI' })])),
      taxCategory('cac:ClassifiedTaxCategory', l.vatCategory || 'S', l.vatRate),
      ...(l.attributes || []).filter((a) => a.name).map((a) => E('cac:AdditionalItemProperty', [V('cbc:Name', a.name), V('cbc:Value', a.value)])),
    ]),
    E('cac:Price', [
      A('cbc:PriceAmount', l.price, cur),
      l.baseQuantity ? V('cbc:BaseQuantity', l.baseQuantity, { unitCode: l.unit || 'C62' }) : null,
      l.priceDiscount ? E('cac:AllowanceCharge', [V('cbc:ChargeIndicator', 'false'), A('cbc:Amount', l.priceDiscount, cur), A('cbc:BaseAmount', l.grossPrice, cur)]) : null,
    ]),
  ]));

  const pm = m.paymentMeans || {};
  const root = E(rootName, [
    V('cbc:CustomizationID', m.customizationId || PEPPOL_CUSTOMIZATION),
    V('cbc:ProfileID', m.profileId || PEPPOL_PROFILE),
    V('cbc:ID', m.id), V('cbc:IssueDate', m.issueDate),
    isCN ? null : V('cbc:DueDate', m.dueDate),
    V(isCN ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', m.typeCode || (isCN ? '381' : '380')),
    ...(m.notes || []).filter(Boolean).map((n) => V('cbc:Note', n)),
    V('cbc:TaxPointDate', m.taxPointDate),
    V('cbc:DocumentCurrencyCode', cur), V('cbc:TaxCurrencyCode', m.taxCurrency),
    V('cbc:AccountingCost', m.accountingCost), V('cbc:BuyerReference', m.buyerReference),
    m.period && (m.period.start || m.period.end) ? E('cac:InvoicePeriod', [V('cbc:StartDate', m.period.start), V('cbc:EndDate', m.period.end)]) : null,
    m.orderReference ? E('cac:OrderReference', [V('cbc:ID', m.orderReference), V('cbc:SalesOrderID', m.salesOrderReference)]) : null,
    ...(m.billingReferences || []).filter((b) => b.id).map((b) => E('cac:BillingReference', [E('cac:InvoiceDocumentReference', [V('cbc:ID', b.id), V('cbc:IssueDate', b.date)])])),
    m.despatchReference ? E('cac:DespatchDocumentReference', [V('cbc:ID', m.despatchReference)]) : null,
    m.receiptReference ? E('cac:ReceiptDocumentReference', [V('cbc:ID', m.receiptReference)]) : null,
    m.contractReference ? E('cac:ContractDocumentReference', [V('cbc:ID', m.contractReference)]) : null,
    ...(m.attachments || []).filter((a) => a.id).map((a) => E('cac:AdditionalDocumentReference', [
      V('cbc:ID', a.id), V('cbc:DocumentDescription', a.description),
      a.data || a.uri ? E('cac:Attachment', [
        a.data ? V('cbc:EmbeddedDocumentBinaryObject', a.data, { mimeCode: a.mime, filename: a.filename }) : null,
        a.uri ? E('cac:ExternalReference', [V('cbc:URI', a.uri)]) : null,
      ]) : null,
    ])),
    m.projectReference && !isCN ? E('cac:ProjectReference', [V('cbc:ID', m.projectReference)]) : null,
    E('cac:AccountingSupplierParty', [party(m.seller)]),
    E('cac:AccountingCustomerParty', [party(m.buyer)]),
    m.delivery && (m.delivery.date || m.delivery.address?.country) ? E('cac:Delivery', [
      V('cbc:ActualDeliveryDate', m.delivery.date),
      m.delivery.address?.country || m.delivery.locationId ? E('cac:DeliveryLocation', [V('cbc:ID', m.delivery.locationId, { schemeID: m.delivery.locationScheme }), m.delivery.address?.country ? { ...address(m.delivery.address), name: 'cac:Address' } : null]) : null,
      m.delivery.partyName ? E('cac:DeliveryParty', [E('cac:PartyName', [V('cbc:Name', m.delivery.partyName)])]) : null,
    ]) : null,
    pm.code ? E('cac:PaymentMeans', [
      V('cbc:PaymentMeansCode', pm.code, { name: pm.text }), isCN ? V('cbc:PaymentDueDate', m.dueDate) : null, V('cbc:PaymentID', pm.paymentId),
      pm.iban ? E('cac:PayeeFinancialAccount', [V('cbc:ID', pm.iban), V('cbc:Name', pm.accountName), pm.bic ? E('cac:FinancialInstitutionBranch', [V('cbc:ID', pm.bic)]) : null]) : null,
    ]) : null,
    m.paymentTerms ? E('cac:PaymentTerms', [V('cbc:Note', m.paymentTerms)]) : null,
    ...(m.allowanceCharges || []).map((ac) => allowanceCharge(ac, cur, true)),
    E('cac:TaxTotal', [
      A('cbc:TaxAmount', fx(t.taxTotal), cur),
      ...t.breakdown.map((b) => E('cac:TaxSubtotal', [
        A('cbc:TaxableAmount', fx(b.taxable), cur), A('cbc:TaxAmount', fx(b.tax), cur),
        taxCategory('cac:TaxCategory', b.category, b.category === 'O' ? null : b.rate.toString(), [
          V('cbc:TaxExemptionReasonCode', (m.exemptions || {})[b.category]?.code),
          V('cbc:TaxExemptionReason', (m.exemptions || {})[b.category]?.text),
        ]),
      ])),
    ]),
    m.taxCurrency && m.taxCurrency !== cur && m.taxCurrencyAmount ? E('cac:TaxTotal', [A('cbc:TaxAmount', m.taxCurrencyAmount, m.taxCurrency)]) : null,
    E('cac:LegalMonetaryTotal', [
      A('cbc:LineExtensionAmount', fx(t.lineExtension), cur), A('cbc:TaxExclusiveAmount', fx(t.taxExclusive), cur),
      A('cbc:TaxInclusiveAmount', fx(t.taxInclusive), cur),
      t.hasAllowances ? A('cbc:AllowanceTotalAmount', fx(t.allowanceTotal), cur) : null,
      t.hasCharges ? A('cbc:ChargeTotalAmount', fx(t.chargeTotal), cur) : null,
      t.prepaid.isZero() ? null : A('cbc:PrepaidAmount', fx(t.prepaid), cur),
      t.rounding.isZero() ? null : A('cbc:PayableRoundingAmount', fx(t.rounding), cur),
      A('cbc:PayableAmount', fx(t.payable), cur),
    ]),
    ...lines,
  ]);
  if (structure) sortTree(root, structure, isCN ? structure.roots.CreditNote : structure.roots.Invoice);
  const xmlns = `xmlns="${isCN ? NS.cn : NS.inv}" xmlns:cac="${NS.cac}" xmlns:cbc="${NS.cbc}"`;
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serializeTree(root, 0, xmlns)}`, totals: t };
}

function sortTree(node, structure, typeName) {
  const model = structure.types[typeName];
  if (!model || !node.children.length) return;
  const order = new Map(model.map((m, i) => [m.n, i]));
  node.children = node.children.map((c, i) => [c, i]).sort((a, b) => (order.get(a[0].name) ?? 999) - (order.get(b[0].name) ?? 999) || a[1] - b[1]).map((x) => x[0]);
  for (const c of node.children) if (c.name.startsWith('cac:')) sortTree(c, structure, structure.cac[c.name]);
}

function serializeTree(n, depth, rootAttrs) {
  const pad = '  '.repeat(depth);
  const attrs = (rootAttrs ? ' ' + rootAttrs : '') + Object.entries(n.attrs || {}).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('');
  if (n.text !== undefined) return `${pad}<${n.name}${attrs}>${escapeXml(n.text)}</${n.name}>`;
  if (!n.children.length) return `${pad}<${n.name}${attrs}/>`;
  return `${pad}<${n.name}${attrs}>\n${n.children.map((c) => serializeTree(c, depth + 1)).join('\n')}\n${pad}</${n.name}>`;
}

/** A complete, valid example model (fictitious parties) used as the generator's starting point. */
export function sampleModel() {
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return {
    docType: 'Invoice', customizationId: PEPPOL_CUSTOMIZATION, profileId: PEPPOL_PROFILE,
    id: 'INV-2026-0001', issueDate: today, dueDate: due, typeCode: '380', currency: 'EUR',
    buyerReference: 'PO-REF-4711', orderReference: 'PO-4711', contractReference: '', projectReference: '',
    notes: ['Example invoice generated by E-Invoicing Workbench'], paymentTerms: 'Payment within 30 days, 2% discount if paid within 10 days',
    seller: {
      name: 'Example Supplier BV', tradingName: 'Example Supplier', endpoint: '0123456749', endpointScheme: '0208',
      vat: 'BE0123456749', legalId: '0123456749', legalIdScheme: '0208', identifiers: [],
      address: { street: 'Main Street 1', city: 'Brussels', postalZone: '1000', country: 'BE' },
      contact: { name: 'Accounts Receivable', phone: '+32 2 000 00 00', email: 'ar@example.com' },
    },
    buyer: {
      name: 'Example Customer GmbH', endpoint: 'DE123456789', endpointScheme: '9930', vat: 'DE123456789', identifiers: [],
      address: { street: 'Hauptstraße 5', city: 'Berlin', postalZone: '10115', country: 'DE' },
      contact: { name: 'Purchasing', email: 'purchasing@example.org' },
    },
    delivery: { date: today, address: { country: '' } },
    paymentMeans: { code: '58', text: 'SEPA credit transfer', paymentId: 'INV-2026-0001', iban: 'BE71096123456769', accountName: 'Example Supplier BV', bic: 'GKCCBEBB' },
    allowanceCharges: [],
    prepaid: '', rounding: '',
    exemptions: { AE: { code: 'VATEX-EU-AE', text: 'Reverse charge' }, K: { code: 'VATEX-EU-IC', text: 'Intra-Community supply' }, E: { code: '', text: 'Exempt' }, G: { code: 'VATEX-EU-G', text: 'Export outside the EU' }, O: { code: 'VATEX-EU-O', text: 'Not subject to VAT' } },
    lines: [
      { id: '1', name: 'Consulting services', description: 'E-invoicing implementation workshop', quantity: '8', unit: 'HUR', price: '125.00', vatCategory: 'AE', vatRate: '0', sellersId: 'SRV-001', allowanceCharges: [] },
      { id: '2', name: 'Validation licence', description: 'Annual licence', quantity: '1', unit: 'C62', price: '990.00', vatCategory: 'AE', vatRate: '0', sellersId: 'LIC-100', allowanceCharges: [] },
    ],
  };
}

/** Business model (from parser.js or cii-parser.js) → generator form model; used for editing and CII → UBL conversion. */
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
