// Practical remediation hints for frequently failing EN 16931 / Peppol rules.
// Written for this tool from consulting experience; the normative text is the
// rule message itself.

const HINTS = {
  'BR-01': 'Add cbc:CustomizationID (BT-24). For Peppol use urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0.',
  'BR-02': 'Add the invoice number in cbc:ID (BT-1).',
  'BR-03': 'Add cbc:IssueDate (BT-2) in YYYY-MM-DD format.',
  'BR-04': 'Add cbc:InvoiceTypeCode (or CreditNoteTypeCode) – usually 380 for invoices, 381 for credit notes.',
  'BR-05': 'Add cbc:DocumentCurrencyCode (BT-5), e.g. EUR.',
  'BR-06': 'Add the seller legal name in cac:AccountingSupplierParty/cac:Party/cac:PartyLegalEntity/cbc:RegistrationName.',
  'BR-07': 'Add the buyer legal name in cac:AccountingCustomerParty/cac:Party/cac:PartyLegalEntity/cbc:RegistrationName.',
  'BR-08': 'Add cac:PostalAddress to the seller party.',
  'BR-09': 'Add cac:Country/cbc:IdentificationCode (ISO 3166-1 alpha-2) to the seller postal address.',
  'BR-10': 'Add cac:PostalAddress to the buyer party.',
  'BR-11': 'Add cac:Country/cbc:IdentificationCode to the buyer postal address.',
  'BR-12': 'Add cac:LegalMonetaryTotal/cbc:LineExtensionAmount – the sum of all line net amounts.',
  'BR-13': 'Add cac:LegalMonetaryTotal/cbc:TaxExclusiveAmount.',
  'BR-14': 'Add cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount.',
  'BR-15': 'Add cac:LegalMonetaryTotal/cbc:PayableAmount.',
  'BR-16': 'An invoice needs at least one cac:InvoiceLine (cac:CreditNoteLine for credit notes).',
  'BR-21': 'Every line needs a unique cbc:ID.',
  'BR-22': 'Every line needs cbc:InvoicedQuantity (CreditedQuantity).',
  'BR-23': 'Add the unitCode attribute to the quantity (UN/ECE Rec 20, e.g. C62, H87, HUR).',
  'BR-24': 'Every line needs cbc:LineExtensionAmount.',
  'BR-25': 'Every line needs cac:Item/cbc:Name.',
  'BR-26': 'Every line needs cac:Price/cbc:PriceAmount.',
  'BR-27': 'Item net price must not be negative – express returns with a negative quantity instead.',
  'BR-CO-10': 'LegalMonetaryTotal/LineExtensionAmount must equal the exact sum of all line LineExtensionAmount values. Recalculate after rounding each line to 2 decimals.',
  'BR-CO-13': 'TaxExclusiveAmount = LineExtensionAmount − AllowanceTotalAmount + ChargeTotalAmount.',
  'BR-CO-14': 'TaxTotal/TaxAmount must equal the sum of all TaxSubtotal/TaxAmount values.',
  'BR-CO-15': 'TaxInclusiveAmount = TaxExclusiveAmount + TaxTotal/TaxAmount (in document currency).',
  'BR-CO-16': 'PayableAmount = TaxInclusiveAmount − PrepaidAmount + PayableRoundingAmount.',
  'BR-CO-17': 'VAT category tax amount must equal taxable amount × rate ÷ 100, rounded to 2 decimals (±1 cent tolerance per category).',
  'BR-CO-18': 'Provide at least one cac:TaxTotal/cac:TaxSubtotal (VAT breakdown).',
  'BR-CO-26': 'Provide at least one seller identifier: cac:PartyIdentification/cbc:ID, PartyLegalEntity/cbc:CompanyID or a VAT number.',
  'BR-S-08': 'For category S, each VAT breakdown taxable amount must equal Σ line net amounts + Σ document charges − Σ document allowances with that category and rate.',
  'BR-S-09': 'For category S, TaxSubtotal/TaxAmount = TaxableAmount × Percent ÷ 100 (rounded).',
  'BR-AE-02': 'Reverse charge (AE) requires the seller VAT identifier and the buyer VAT identifier (or buyer legal registration).',
  'BR-AE-10': 'Reverse charge (AE) VAT breakdown needs an exemption reason (cbc:TaxExemptionReason or code VATEX-EU-AE).',
  'BR-E-10': 'Exempt (E) VAT breakdown needs cbc:TaxExemptionReasonCode or cbc:TaxExemptionReason.',
  'BR-IC-11': 'Intra-community supply (K) requires an actual delivery date or invoicing period.',
  'BR-IC-12': 'Intra-community supply (K) requires the deliver-to country code.',
  'BR-CL-14': 'Use an ISO 3166-1 alpha-2 country code (e.g. DE, NL, BE; Greece is GR).',
  'BR-CL-23': 'Use a UN/ECE Recommendation 20/21 unit code – e.g. C62 (one), H87 (piece), HUR (hour), KGM (kilogram), EA (each).',
  'BR-CL-25': 'cbc:EndpointID/@schemeID must be a CEF EAS code, e.g. 0088 (GLN), 0192 (NO), 0208 (BE), 9930 (DE VAT), 9944 (NL VAT).',
  'PEPPOL-EN16931-R001': 'Add cbc:ProfileID – urn:fdc:peppol.eu:2017:poacc:billing:01:1.0.',
  'PEPPOL-EN16931-R004': 'CustomizationID must be urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0 (or a registered national extension).',
  'PEPPOL-EN16931-R007': 'ProfileID must use the Peppol format urn:fdc:peppol.eu:2017:poacc:billing:NN:1.0.',
  'PEPPOL-EN16931-R008': 'Remove empty elements – Peppol forbids elements without content.',
  'PEPPOL-EN16931-R010': 'Add the buyer electronic address cbc:EndpointID with @schemeID.',
  'PEPPOL-EN16931-R020': 'Add the seller electronic address cbc:EndpointID with @schemeID.',
  'PEPPOL-EN16931-R040': 'Allowance/charge amount must equal base amount × percentage ÷ 100 when both are given.',
  'PEPPOL-EN16931-R041': 'When a percentage is given on an allowance/charge, the base amount must also be given.',
  'PEPPOL-EN16931-R044': 'Charges on the price level (cac:Price/cac:AllowanceCharge) are not allowed – only discounts (ChargeIndicator=false).',
  'PEPPOL-EN16931-R046': 'Item net price must equal gross price − item price discount.',
  'PEPPOL-EN16931-R053': 'Exactly one cac:TaxTotal must contain the VAT breakdown (cac:TaxSubtotal).',
  'PEPPOL-EN16931-R054': 'When a VAT accounting currency (BT-6) is given, add exactly one extra cac:TaxTotal without subtotals holding the VAT total in that currency.',
  'PEPPOL-EN16931-R061': 'Mandate reference is required for direct debit (PaymentMeansCode 49 or 59).',
  'PEPPOL-EN16931-R120': 'Line net amount must equal quantity × (price ÷ base quantity) + charges − allowances, rounded to 2 decimals.',
  'PEPPOL-EN16931-R121': 'Base quantity must be a positive number above zero.',
  'PEPPOL-COMMON-R040': 'GLN (0088) identifiers must be 13 digits with a valid GS1 check digit.',
  'PEPPOL-COMMON-R043': 'Belgian enterprise numbers (0208) must be 10 digits starting with 0 or 1 with a valid modulo-97 check.',
  'PEPPOL-COMMON-R049': 'Swedish organisation numbers (0007) must be 10 digits with a valid Luhn check digit.',
};

export function explainRule(issue) {
  if (!issue?.id) return null;
  if (HINTS[issue.id]) return HINTS[issue.id];
  if (issue.id.startsWith('XSD-ORDER')) return 'UBL elements must follow the XSD sequence. Move the element to its schema position (see UBL Reference).';
  if (issue.id.startsWith('XSD-UNEXPECTED')) return 'The element is not defined at this position in UBL 2.1. Check spelling, namespace prefix and parent element in the UBL Reference.';
  if (issue.id.startsWith('XSD-MISSING')) return 'Add the mandatory element required by the UBL 2.1 schema.';
  if (issue.id.startsWith('XSD-DATATYPE')) return 'Correct the value format: amounts/quantities use a dot as decimal separator and no thousands separators; dates are YYYY-MM-DD.';
  if (/^BR-CL-/.test(issue.id)) return 'The value is not in the required code list – see Code Lists for allowed values.';
  if (/^BR-CO-/.test(issue.id)) return 'Calculation rule – use the VAT Calculator to recompute totals with EN 16931 rounding.';
  return null;
}
