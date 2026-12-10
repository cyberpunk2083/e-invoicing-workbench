// Reads a UN/CEFACT CII D16B CrossIndustryInvoice DOM into the same business
// model (EN 16931 terms) that parser.js produces for UBL, following the
// EN 16931-3-3 CII syntax binding. Viewer, VAT calculator, batch validation and
// the generator (CII → UBL conversion) all work on this model.
import { XPathEnv } from '../xpath2/evaluator.js';
import { lineOf, nodePath } from '../core/xml.js';

export const CII_NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
};
const env = new XPathEnv({ namespaces: CII_NS });
const s = (expr, ctx) => (ctx ? env.evaluateString(`string((${expr})[1])`, ctx).trim() : '');
const nodes = (expr, ctx) => (ctx ? env.evaluate(expr, ctx) : []);
const first = (expr, ctx) => nodes(expr, ctx)[0] || null;
const attr = (expr, name, ctx) => { const n = first(expr, ctx); return n && n.getAttribute ? n.getAttribute(name) || '' : ''; };

/** CII date (format 102 = YYYYMMDD) → ISO YYYY-MM-DD; other values unchanged. */
export function ciiDate(v) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec((v || '').trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : (v || '').trim();
}
const date = (expr, ctx) => ciiDate(s(`${expr}/udt:DateTimeString | ${expr}/qdt:DateTimeString`, ctx));

function address(a) {
  if (!a) return null;
  return {
    street: s('ram:LineOne', a), additional: s('ram:LineTwo', a), line3: s('ram:LineThree', a),
    city: s('ram:CityName', a), postalZone: s('ram:PostcodeCode', a), subentity: s('ram:CountrySubDivisionName', a),
    country: s('ram:CountryID', a),
  };
}

function party(p) {
  if (!p) return null;
  const ids = [
    ...nodes('ram:ID', p).map((n) => ({ id: n.textContent.trim(), scheme: n.getAttribute('schemeID') || '' })),
    ...nodes('ram:GlobalID', p).map((n) => ({ id: n.textContent.trim(), scheme: n.getAttribute('schemeID') || '' })),
  ];
  return {
    name: s('ram:Name', p),
    tradingName: s('ram:SpecifiedLegalOrganization/ram:TradingBusinessName', p),
    endpoint: s('ram:URIUniversalCommunication/ram:URIID', p), endpointScheme: attr('ram:URIUniversalCommunication/ram:URIID', 'schemeID', p),
    identifiers: ids,
    vat: s("ram:SpecifiedTaxRegistration/ram:ID[@schemeID='VA']", p),
    taxRegistration: s("ram:SpecifiedTaxRegistration/ram:ID[@schemeID='FC']", p),
    legalId: s('ram:SpecifiedLegalOrganization/ram:ID', p), legalIdScheme: attr('ram:SpecifiedLegalOrganization/ram:ID', 'schemeID', p),
    legalForm: s('ram:Description', p),
    address: address(first('ram:PostalTradeAddress', p)),
    contact: {
      name: s('ram:DefinedTradeContact/ram:PersonName', p) || s('ram:DefinedTradeContact/ram:DepartmentName', p),
      phone: s('ram:DefinedTradeContact/ram:TelephoneUniversalCommunication/ram:CompleteNumber', p),
      email: s('ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID', p),
    },
  };
}

function allowanceCharge(ac, taxPath) {
  const ind = s('ram:ChargeIndicator/udt:Indicator', ac) || s('ram:ChargeIndicator/udt:IndicatorString', ac);
  return {
    charge: ind === 'true' || ind === '1',
    amount: s('ram:ActualAmount', ac), baseAmount: s('ram:BasisAmount', ac), percent: s('ram:CalculationPercent', ac),
    reason: s('ram:Reason', ac), reasonCode: s('ram:ReasonCode', ac),
    vatCategory: taxPath ? s(`${taxPath}/ram:CategoryCode`, ac) : '', vatRate: taxPath ? s(`${taxPath}/ram:RateApplicablePercent`, ac) : '',
    line: lineOf(ac),
  };
}

export function parseCiiInvoice(doc) {
  const root = doc.documentElement;
  const ctx = first('rsm:ExchangedDocumentContext', root);
  const hdr = first('rsm:ExchangedDocument', root);
  const tx = first('rsm:SupplyChainTradeTransaction', root);
  const agr = first('ram:ApplicableHeaderTradeAgreement', tx);
  const dlv = first('ram:ApplicableHeaderTradeDelivery', tx);
  const stl = first('ram:ApplicableHeaderTradeSettlement', tx);
  const sum = first('ram:SpecifiedTradeSettlementHeaderMonetarySummation', stl);
  const cur = s('ram:InvoiceCurrencyCode', stl);
  const typeCode = s('ram:TypeCode', hdr);
  const taxTotals = nodes('ram:TaxTotalAmount', sum);
  const mainTax = taxTotals.find((t) => (t.getAttribute('currencyID') || cur) === cur) || taxTotals[0];

  const lines = nodes('ram:IncludedSupplyChainTradeLineItem', tx).map((ln) => {
    const prod = first('ram:SpecifiedTradeProduct', ln);
    const la = first('ram:SpecifiedLineTradeAgreement', ln);
    const ls = first('ram:SpecifiedLineTradeSettlement', ln);
    const gross = first('ram:GrossPriceProductTradePrice', la);
    return {
      id: s('ram:AssociatedDocumentLineDocument/ram:LineID', ln), note: s('ram:AssociatedDocumentLineDocument/ram:IncludedNote/ram:Content', ln),
      quantity: s('ram:SpecifiedLineTradeDelivery/ram:BilledQuantity', ln), unit: attr('ram:SpecifiedLineTradeDelivery/ram:BilledQuantity', 'unitCode', ln),
      lineExtension: s('ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount', ls),
      accountingCost: s('ram:ReceivableSpecifiedTradeAccountingAccount/ram:ID', ls),
      orderLineRef: s('ram:BuyerOrderReferencedDocument/ram:LineID', la),
      periodStart: date('ram:BillingSpecifiedPeriod/ram:StartDateTime', ls), periodEnd: date('ram:BillingSpecifiedPeriod/ram:EndDateTime', ls),
      name: s('ram:Name', prod), description: s('ram:Description', prod),
      sellersId: s('ram:SellerAssignedID', prod), buyersId: s('ram:BuyerAssignedID', prod),
      standardId: s('ram:GlobalID', prod), standardScheme: attr('ram:GlobalID', 'schemeID', prod),
      classifications: nodes('ram:DesignatedProductClassification/ram:ClassCode', prod).map((n) => ({ code: n.textContent.trim(), list: n.getAttribute('listID') || '' })),
      origin: s('ram:OriginTradeCountry/ram:ID', prod),
      vatCategory: s('ram:ApplicableTradeTax/ram:CategoryCode', ls), vatRate: s('ram:ApplicableTradeTax/ram:RateApplicablePercent', ls),
      price: s('ram:NetPriceProductTradePrice/ram:ChargeAmount', la),
      baseQuantity: s('ram:NetPriceProductTradePrice/ram:BasisQuantity', la), baseQuantityUnit: attr('ram:NetPriceProductTradePrice/ram:BasisQuantity', 'unitCode', la),
      priceDiscount: s('ram:AppliedTradeAllowanceCharge/ram:ActualAmount', gross), grossPrice: s('ram:ChargeAmount', gross),
      allowanceCharges: nodes('ram:SpecifiedTradeAllowanceCharge', ls).map((a) => allowanceCharge(a)),
      attributes: nodes('ram:ApplicableProductCharacteristic', prod).map((p) => ({ name: s('ram:Description', p), value: s('ram:Value', p) })),
      location: nodePath(ln), lineNo: lineOf(ln),
    };
  });

  const refDocs = nodes('ram:AdditionalReferencedDocument', agr);
  return {
    syntax: 'CII',
    docType: typeCode === '381' ? 'CreditNote' : 'Invoice',
    customizationId: s('ram:GuidelineSpecifiedDocumentContextParameter/ram:ID', ctx),
    profileId: s('ram:BusinessProcessSpecifiedDocumentContextParameter/ram:ID', ctx),
    id: s('ram:ID', hdr), issueDate: date('ram:IssueDateTime', hdr),
    dueDate: date('ram:SpecifiedTradePaymentTerms/ram:DueDateDateTime', stl),
    typeCode,
    notes: nodes('ram:IncludedNote', hdr).map((n) => { const subj = s('ram:SubjectCode', n), c = s('ram:Content', n); return subj ? `#${subj}#${c}` : c; }),
    taxPointDate: date('ram:ApplicableTradeTax/ram:TaxPointDate', stl),
    currency: cur, taxCurrency: s('ram:TaxCurrencyCode', stl),
    accountingCost: s('ram:ReceivableSpecifiedTradeAccountingAccount/ram:ID', stl), buyerReference: s('ram:BuyerReference', agr),
    period: { start: date('ram:BillingSpecifiedPeriod/ram:StartDateTime', stl), end: date('ram:BillingSpecifiedPeriod/ram:EndDateTime', stl), code: s('ram:ApplicableTradeTax/ram:DueDateTypeCode', stl) },
    orderReference: s('ram:BuyerOrderReferencedDocument/ram:IssuerAssignedID', agr), salesOrderReference: s('ram:SellerOrderReferencedDocument/ram:IssuerAssignedID', agr),
    billingReferences: nodes('ram:InvoiceReferencedDocument', stl).map((r) => ({ id: s('ram:IssuerAssignedID', r), date: date('ram:FormattedIssueDateTime', r) })),
    despatchReference: s('ram:DespatchAdviceReferencedDocument/ram:IssuerAssignedID', dlv), receiptReference: s('ram:ReceivingAdviceReferencedDocument/ram:IssuerAssignedID', dlv),
    originatorReference: s("ram:AdditionalReferencedDocument[ram:TypeCode='50']/ram:IssuerAssignedID", agr),
    contractReference: s('ram:ContractReferencedDocument/ram:IssuerAssignedID', agr),
    projectReference: s('ram:SpecifiedProcuringProject/ram:ID', agr),
    attachments: refDocs.filter((r) => s('ram:TypeCode', r) === '916').map((r) => {
      const bin = first('ram:AttachmentBinaryObject', r);
      return {
        id: s('ram:IssuerAssignedID', r), typeCode: s('ram:TypeCode', r), description: s('ram:Name', r), uri: s('ram:URIID', r),
        mime: bin ? bin.getAttribute('mimeCode') || '' : '', filename: bin ? bin.getAttribute('filename') || '' : '',
        size: bin ? Math.floor(bin.textContent.replace(/\s/g, '').length * 0.75) : 0, data: bin ? bin.textContent.replace(/\s/g, '') : '',
      };
    }),
    seller: party(first('ram:SellerTradeParty', agr)),
    buyer: party(first('ram:BuyerTradeParty', agr)),
    payee: party(first('ram:PayeeTradeParty', stl)),
    taxRepresentative: party(first('ram:SellerTaxRepresentativeTradeParty', agr)),
    delivery: {
      date: date('ram:ActualDeliverySupplyChainEvent/ram:OccurrenceDateTime', dlv),
      locationId: s('ram:ShipToTradeParty/ram:ID', dlv) || s('ram:ShipToTradeParty/ram:GlobalID', dlv),
      partyName: s('ram:ShipToTradeParty/ram:Name', dlv),
      address: address(first('ram:ShipToTradeParty/ram:PostalTradeAddress', dlv)),
    },
    paymentMeans: nodes('ram:SpecifiedTradeSettlementPaymentMeans', stl).map((pm) => ({
      code: s('ram:TypeCode', pm), text: s('ram:Information', pm), paymentId: s('ram:PaymentReference', stl),
      accounts: nodes('ram:PayeePartyCreditorFinancialAccount', pm).map((a) => ({ id: s('ram:IBANID', a) || s('ram:ProprietaryID', a), name: s('ram:AccountName', a), bic: s('ram:PayeeSpecifiedCreditorFinancialInstitution/ram:BICID', pm) })),
      card: s('ram:ApplicableTradeSettlementFinancialCard/ram:ID', pm),
      mandate: s('ram:SpecifiedTradePaymentTerms/ram:DirectDebitMandateID', stl),
      debitedAccount: s('ram:PayerPartyDebtorFinancialAccount/ram:IBANID', pm),
    })),
    paymentTerms: nodes('ram:SpecifiedTradePaymentTerms/ram:Description', stl).map((n) => n.textContent.trim()).join(' '),
    allowanceCharges: nodes('ram:SpecifiedTradeAllowanceCharge', stl).map((a) => allowanceCharge(a, 'ram:CategoryTradeTax')),
    taxTotal: mainTax ? mainTax.textContent.trim() : '',
    taxTotalAccounting: taxTotals.filter((t) => t !== mainTax).map((t) => ({ amount: t.textContent.trim(), currency: t.getAttribute('currencyID') || '' })),
    vatBreakdown: nodes('ram:ApplicableTradeTax', stl).map((t) => ({
      taxable: s('ram:BasisAmount', t), tax: s('ram:CalculatedAmount', t), category: s('ram:CategoryCode', t), rate: s('ram:RateApplicablePercent', t),
      exemptionReason: s('ram:ExemptionReason', t), exemptionCode: s('ram:ExemptionReasonCode', t),
    })),
    totals: {
      lineExtension: s('ram:LineTotalAmount', sum), taxExclusive: s('ram:TaxBasisTotalAmount', sum),
      taxInclusive: s('ram:GrandTotalAmount', sum), allowanceTotal: s('ram:AllowanceTotalAmount', sum),
      chargeTotal: s('ram:ChargeTotalAmount', sum), prepaid: s('ram:TotalPrepaidAmount', sum),
      rounding: s('ram:RoundingAmount', sum), payable: s('ram:DuePayableAmount', sum),
    },
    lines,
  };
}
