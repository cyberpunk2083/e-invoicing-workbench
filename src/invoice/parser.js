// Reads a UBL 2.1 Invoice / CreditNote DOM into a plain business model
// (EN 16931 terms) used by the viewer, the dashboard and the generator.
import { XPathEnv } from '../xpath2/evaluator.js';
import { NS, lineOf, nodePath } from '../core/xml.js';

const env = new XPathEnv({ namespaces: { cac: NS.cac, cbc: NS.cbc, ubl: NS.inv, cn: NS.cn } });
const s = (expr, ctx) => (ctx ? env.evaluateString(`string((${expr})[1])`, ctx).trim() : '');
const nodes = (expr, ctx) => (ctx ? env.evaluate(expr, ctx) : []);
const first = (expr, ctx) => nodes(expr, ctx)[0] || null;
const attr = (expr, name, ctx) => { const n = first(expr, ctx); return n && n.getAttribute ? n.getAttribute(name) || '' : ''; };

function address(a) {
  if (!a) return null;
  return {
    street: s('cbc:StreetName', a), additional: s('cbc:AdditionalStreetName', a), line3: s('cac:AddressLine/cbc:Line', a),
    city: s('cbc:CityName', a), postalZone: s('cbc:PostalZone', a), subentity: s('cbc:CountrySubentity', a),
    country: s('cac:Country/cbc:IdentificationCode', a),
  };
}

function party(p) {
  if (!p) return null;
  return {
    name: s('cac:PartyLegalEntity/cbc:RegistrationName', p) || s('cac:PartyName/cbc:Name', p),
    tradingName: s('cac:PartyName/cbc:Name', p),
    endpoint: s('cbc:EndpointID', p), endpointScheme: attr('cbc:EndpointID', 'schemeID', p),
    identifiers: nodes('cac:PartyIdentification/cbc:ID', p).map((n) => ({ id: n.textContent.trim(), scheme: n.getAttribute('schemeID') || '' })),
    vat: s("cac:PartyTaxScheme[cac:TaxScheme/cbc:ID='VAT']/cbc:CompanyID", p),
    taxRegistration: s("cac:PartyTaxScheme[not(cac:TaxScheme/cbc:ID='VAT')]/cbc:CompanyID", p),
    legalId: s('cac:PartyLegalEntity/cbc:CompanyID', p), legalIdScheme: attr('cac:PartyLegalEntity/cbc:CompanyID', 'schemeID', p),
    legalForm: s('cac:PartyLegalEntity/cbc:CompanyLegalForm', p),
    address: address(first('cac:PostalAddress', p)),
    contact: { name: s('cac:Contact/cbc:Name', p), phone: s('cac:Contact/cbc:Telephone', p), email: s('cac:Contact/cbc:ElectronicMail', p) },
  };
}

function allowanceCharge(ac) {
  return {
    charge: s('cbc:ChargeIndicator', ac).trim() === 'true',
    amount: s('cbc:Amount', ac), baseAmount: s('cbc:BaseAmount', ac), percent: s('cbc:MultiplierFactorNumeric', ac),
    reason: s('cbc:AllowanceChargeReason', ac), reasonCode: s('cbc:AllowanceChargeReasonCode', ac),
    vatCategory: s('cac:TaxCategory/cbc:ID', ac), vatRate: s('cac:TaxCategory/cbc:Percent', ac),
    line: lineOf(ac),
  };
}

export function parseInvoice(doc) {
  const root = doc.documentElement;
  const isCN = root.localName === 'CreditNote';
  const L = isCN ? 'cac:CreditNoteLine' : 'cac:InvoiceLine';
  const Q = isCN ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity';
  const cur = s('cbc:DocumentCurrencyCode', root);
  const taxTotals = nodes('cac:TaxTotal', root);
  const mainTax = taxTotals.find((t) => (first('cbc:TaxAmount', t)?.getAttribute('currencyID') || cur) === cur) || taxTotals[0];

  const lines = nodes(L, root).map((ln) => ({
    id: s('cbc:ID', ln), note: s('cbc:Note', ln),
    quantity: s(Q, ln), unit: attr(Q, 'unitCode', ln),
    lineExtension: s('cbc:LineExtensionAmount', ln), accountingCost: s('cbc:AccountingCost', ln),
    orderLineRef: s('cac:OrderLineReference/cbc:LineID', ln),
    periodStart: s('cac:InvoicePeriod/cbc:StartDate', ln), periodEnd: s('cac:InvoicePeriod/cbc:EndDate', ln),
    name: s('cac:Item/cbc:Name', ln), description: s('cac:Item/cbc:Description', ln),
    sellersId: s('cac:Item/cac:SellersItemIdentification/cbc:ID', ln), buyersId: s('cac:Item/cac:BuyersItemIdentification/cbc:ID', ln),
    standardId: s('cac:Item/cac:StandardItemIdentification/cbc:ID', ln), standardScheme: attr('cac:Item/cac:StandardItemIdentification/cbc:ID', 'schemeID', ln),
    classifications: nodes('cac:Item/cac:CommodityClassification/cbc:ItemClassificationCode', ln).map((n) => ({ code: n.textContent.trim(), list: n.getAttribute('listID') || '' })),
    origin: s('cac:Item/cac:OriginCountry/cbc:IdentificationCode', ln),
    vatCategory: s('cac:Item/cac:ClassifiedTaxCategory/cbc:ID', ln), vatRate: s('cac:Item/cac:ClassifiedTaxCategory/cbc:Percent', ln),
    price: s('cac:Price/cbc:PriceAmount', ln), baseQuantity: s('cac:Price/cbc:BaseQuantity', ln), baseQuantityUnit: attr('cac:Price/cbc:BaseQuantity', 'unitCode', ln),
    priceDiscount: s('cac:Price/cac:AllowanceCharge/cbc:Amount', ln), grossPrice: s('cac:Price/cac:AllowanceCharge/cbc:BaseAmount', ln),
    allowanceCharges: nodes('cac:AllowanceCharge', ln).map(allowanceCharge),
    attributes: nodes('cac:Item/cac:AdditionalItemProperty', ln).map((p) => ({ name: s('cbc:Name', p), value: s('cbc:Value', p) })),
    location: nodePath(ln), lineNo: lineOf(ln),
  }));

  return {
    docType: isCN ? 'CreditNote' : 'Invoice',
    customizationId: s('cbc:CustomizationID', root), profileId: s('cbc:ProfileID', root),
    id: s('cbc:ID', root), issueDate: s('cbc:IssueDate', root),
    dueDate: s('cbc:DueDate', root) || s('cac:PaymentMeans/cbc:PaymentDueDate', root),
    typeCode: s(isCN ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', root),
    notes: nodes('cbc:Note', root).map((n) => n.textContent.trim()),
    taxPointDate: s('cbc:TaxPointDate', root),
    currency: cur, taxCurrency: s('cbc:TaxCurrencyCode', root),
    accountingCost: s('cbc:AccountingCost', root), buyerReference: s('cbc:BuyerReference', root),
    period: { start: s('cac:InvoicePeriod/cbc:StartDate', root), end: s('cac:InvoicePeriod/cbc:EndDate', root), code: s('cac:InvoicePeriod/cbc:DescriptionCode', root) },
    orderReference: s('cac:OrderReference/cbc:ID', root), salesOrderReference: s('cac:OrderReference/cbc:SalesOrderID', root),
    billingReferences: nodes('cac:BillingReference/cac:InvoiceDocumentReference', root).map((r) => ({ id: s('cbc:ID', r), date: s('cbc:IssueDate', r) })),
    despatchReference: s('cac:DespatchDocumentReference/cbc:ID', root), receiptReference: s('cac:ReceiptDocumentReference/cbc:ID', root),
    originatorReference: s('cac:OriginatorDocumentReference/cbc:ID', root), contractReference: s('cac:ContractDocumentReference/cbc:ID', root),
    projectReference: s('cac:ProjectReference/cbc:ID', root),
    attachments: nodes('cac:AdditionalDocumentReference', root).map((r) => {
      const bin = first('cac:Attachment/cbc:EmbeddedDocumentBinaryObject', r);
      return {
        id: s('cbc:ID', r), typeCode: s('cbc:DocumentTypeCode', r), description: s('cbc:DocumentDescription', r),
        uri: s('cac:Attachment/cac:ExternalReference/cbc:URI', r),
        mime: bin ? bin.getAttribute('mimeCode') || '' : '', filename: bin ? bin.getAttribute('filename') || '' : '',
        size: bin ? Math.floor(bin.textContent.replace(/\s/g, '').length * 0.75) : 0, data: bin ? bin.textContent.replace(/\s/g, '') : '',
      };
    }),
    seller: party(first('cac:AccountingSupplierParty/cac:Party', root)),
    buyer: party(first('cac:AccountingCustomerParty/cac:Party', root)),
    payee: party(first('cac:PayeeParty', root)),
    taxRepresentative: party(first('cac:TaxRepresentativeParty', root)),
    delivery: {
      date: s('cac:Delivery/cbc:ActualDeliveryDate', root), locationId: s('cac:Delivery/cac:DeliveryLocation/cbc:ID', root),
      partyName: s('cac:Delivery/cac:DeliveryParty/cac:PartyName/cbc:Name', root),
      address: address(first('cac:Delivery/cac:DeliveryLocation/cac:Address', root)),
    },
    paymentMeans: nodes('cac:PaymentMeans', root).map((pm) => ({
      code: s('cbc:PaymentMeansCode', pm), text: attr('cbc:PaymentMeansCode', 'name', pm), paymentId: s('cbc:PaymentID', pm),
      accounts: nodes('cac:PayeeFinancialAccount', pm).map((a) => ({ id: s('cbc:ID', a), name: s('cbc:Name', a), bic: s('cac:FinancialInstitutionBranch/cbc:ID', a) })),
      card: s('cac:CardAccount/cbc:PrimaryAccountNumberID', pm), mandate: s('cac:PaymentMandate/cbc:ID', pm), debitedAccount: s('cac:PaymentMandate/cac:PayerFinancialAccount/cbc:ID', pm),
    })),
    paymentTerms: nodes('cac:PaymentTerms/cbc:Note', root).map((n) => n.textContent.trim()).join(' '),
    allowanceCharges: nodes('cac:AllowanceCharge', root).map(allowanceCharge),
    taxTotal: s('cbc:TaxAmount', mainTax), taxTotalAccounting: taxTotals.filter((t) => t !== mainTax).map((t) => ({ amount: s('cbc:TaxAmount', t), currency: attr('cbc:TaxAmount', 'currencyID', t) })),
    vatBreakdown: nodes('cac:TaxSubtotal', mainTax).map((st) => ({
      taxable: s('cbc:TaxableAmount', st), tax: s('cbc:TaxAmount', st), category: s('cac:TaxCategory/cbc:ID', st), rate: s('cac:TaxCategory/cbc:Percent', st),
      exemptionReason: s('cac:TaxCategory/cbc:TaxExemptionReason', st), exemptionCode: s('cac:TaxCategory/cbc:TaxExemptionReasonCode', st),
    })),
    totals: {
      lineExtension: s('cac:LegalMonetaryTotal/cbc:LineExtensionAmount', root), taxExclusive: s('cac:LegalMonetaryTotal/cbc:TaxExclusiveAmount', root),
      taxInclusive: s('cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount', root), allowanceTotal: s('cac:LegalMonetaryTotal/cbc:AllowanceTotalAmount', root),
      chargeTotal: s('cac:LegalMonetaryTotal/cbc:ChargeTotalAmount', root), prepaid: s('cac:LegalMonetaryTotal/cbc:PrepaidAmount', root),
      rounding: s('cac:LegalMonetaryTotal/cbc:PayableRoundingAmount', root), payable: s('cac:LegalMonetaryTotal/cbc:PayableAmount', root),
    },
    lines,
  };
}
