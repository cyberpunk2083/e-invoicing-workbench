// EN 16931-1 semantic model (business groups BG-x and business terms BT-x)
// with the UBL 2.1 syntax binding (EN 16931-3-2). Names and cardinalities
// follow the standard; short descriptions are written for this tool.
// Paths are relative to the parent group's UBL element ('/' = document root).
// For credit notes, Invoice* elements become CreditNote* (see ublPathFor()).

// [id, name, cardinality, ublPath, dataType, description]
const T = (id, name, card, path, type, desc = '') => ({ id, name, card, path, type, desc });

export const MODEL = [
  T('BT-1', 'Invoice number', '1..1', 'cbc:ID', 'Identifier', 'Unique, sequential identification of the invoice.'),
  T('BT-2', 'Invoice issue date', '1..1', 'cbc:IssueDate', 'Date', 'Date the invoice was issued (YYYY-MM-DD).'),
  T('BT-3', 'Invoice type code', '1..1', 'cbc:InvoiceTypeCode', 'Code', 'UNTDID 1001 document type, e.g. 380 invoice, 381 credit note.'),
  T('BT-5', 'Invoice currency code', '1..1', 'cbc:DocumentCurrencyCode', 'Code', 'ISO 4217 currency of all amounts except BT-111.'),
  T('BT-6', 'VAT accounting currency code', '0..1', 'cbc:TaxCurrencyCode', 'Code', 'Currency used for VAT accounting when different from BT-5.'),
  T('BT-7', 'Value added tax point date', '0..1', 'cbc:TaxPointDate', 'Date', 'Date when VAT becomes accountable, if different from issue date.'),
  T('BT-8', 'Value added tax point date code', '0..1', 'cac:InvoicePeriod/cbc:DescriptionCode', 'Code', 'UNTDID 2005 subset (3, 35, 432).'),
  T('BT-9', 'Payment due date', '0..1', 'cbc:DueDate', 'Date', 'Date the payment is due. Credit notes: cac:PaymentMeans/cbc:PaymentDueDate.'),
  T('BT-10', 'Buyer reference', '0..1', 'cbc:BuyerReference', 'Text', 'Identifier assigned by the buyer for internal routing (e.g. Leitweg-ID).'),
  T('BT-11', 'Project reference', '0..1', 'cac:ProjectReference/cbc:ID', 'Document reference', 'Project identifier. Credit notes: AdditionalDocumentReference with DocumentTypeCode 50.'),
  T('BT-12', 'Contract reference', '0..1', 'cac:ContractDocumentReference/cbc:ID', 'Document reference', 'Contract identifier.'),
  T('BT-13', 'Purchase order reference', '0..1', 'cac:OrderReference/cbc:ID', 'Document reference', 'Buyer purchase order number.'),
  T('BT-14', 'Sales order reference', '0..1', 'cac:OrderReference/cbc:SalesOrderID', 'Document reference', 'Seller sales order number.'),
  T('BT-15', 'Receiving advice reference', '0..1', 'cac:ReceiptDocumentReference/cbc:ID', 'Document reference', ''),
  T('BT-16', 'Despatch advice reference', '0..1', 'cac:DespatchDocumentReference/cbc:ID', 'Document reference', ''),
  T('BT-17', 'Tender or lot reference', '0..1', 'cac:OriginatorDocumentReference/cbc:ID', 'Document reference', ''),
  T('BT-18', 'Invoiced object identifier', '0..1', "cac:AdditionalDocumentReference[cbc:DocumentTypeCode='130']/cbc:ID", 'Identifier', 'Identifier of the object invoiced (scheme in @schemeID, BT-18-1).'),
  T('BT-19', 'Buyer accounting reference', '0..1', 'cbc:AccountingCost', 'Text', 'Buyer accounting string.'),
  T('BT-20', 'Payment terms', '0..1', 'cac:PaymentTerms/cbc:Note', 'Text', 'Textual description of payment terms.'),
  { id: 'BG-1', name: 'INVOICE NOTE', card: '0..n', path: 'cbc:Note', group: true, children: [
    T('BT-21', 'Invoice note subject code', '0..1', 'cbc:Note (#CODE# prefix)', 'Code', 'UNTDID 4451, written as #CODE# at the start of the note in Peppol.'),
    T('BT-22', 'Invoice note', '1..1', 'cbc:Note', 'Text', 'Free-text note.'),
  ] },
  { id: 'BG-2', name: 'PROCESS CONTROL', card: '1..1', path: '/', group: true, children: [
    T('BT-23', 'Business process type', '0..1', 'cbc:ProfileID', 'Text', 'Peppol: urn:fdc:peppol.eu:2017:poacc:billing:01:1.0.'),
    T('BT-24', 'Specification identifier', '1..1', 'cbc:CustomizationID', 'Identifier', 'Identifies the CIUS / specification the invoice conforms to.'),
  ] },
  { id: 'BG-3', name: 'PRECEDING INVOICE REFERENCE', card: '0..n', path: 'cac:BillingReference/cac:InvoiceDocumentReference', group: true, children: [
    T('BT-25', 'Preceding Invoice reference', '1..1', 'cbc:ID', 'Document reference', ''),
    T('BT-26', 'Preceding Invoice issue date', '0..1', 'cbc:IssueDate', 'Date', ''),
  ] },
  { id: 'BG-4', name: 'SELLER', card: '1..1', path: 'cac:AccountingSupplierParty/cac:Party', group: true, children: [
    T('BT-27', 'Seller name', '1..1', 'cac:PartyLegalEntity/cbc:RegistrationName', 'Text', 'Full formal (registered) name.'),
    T('BT-28', 'Seller trading name', '0..1', 'cac:PartyName/cbc:Name', 'Text', ''),
    T('BT-29', 'Seller identifier', '0..n', 'cac:PartyIdentification/cbc:ID', 'Identifier', 'Scheme in @schemeID (BT-29-1, ISO 6523 ICD).'),
    T('BT-30', 'Seller legal registration identifier', '0..1', 'cac:PartyLegalEntity/cbc:CompanyID', 'Identifier', 'Company registration number, scheme BT-30-1.'),
    T('BT-31', 'Seller VAT identifier', '0..1', "cac:PartyTaxScheme[cac:TaxScheme/cbc:ID='VAT']/cbc:CompanyID", 'Identifier', 'VAT number with ISO 3166 country prefix.'),
    T('BT-32', 'Seller tax registration identifier', '0..1', "cac:PartyTaxScheme[cac:TaxScheme/cbc:ID!='VAT']/cbc:CompanyID", 'Identifier', 'Local tax identification.'),
    T('BT-33', 'Seller additional legal information', '0..1', 'cac:PartyLegalEntity/cbc:CompanyLegalForm', 'Text', 'e.g. share capital.'),
    T('BT-34', 'Seller electronic address', '0..1', 'cbc:EndpointID', 'Identifier', 'Peppol participant identifier (mandatory in Peppol); scheme BT-34-1 = EAS.'),
    { id: 'BG-5', name: 'SELLER POSTAL ADDRESS', card: '1..1', path: 'cac:PostalAddress', group: true, children: [
      T('BT-35', 'Seller address line 1', '0..1', 'cbc:StreetName', 'Text'),
      T('BT-36', 'Seller address line 2', '0..1', 'cbc:AdditionalStreetName', 'Text'),
      T('BT-162', 'Seller address line 3', '0..1', 'cac:AddressLine/cbc:Line', 'Text'),
      T('BT-37', 'Seller city', '0..1', 'cbc:CityName', 'Text'),
      T('BT-38', 'Seller post code', '0..1', 'cbc:PostalZone', 'Text'),
      T('BT-39', 'Seller country subdivision', '0..1', 'cbc:CountrySubentity', 'Text'),
      T('BT-40', 'Seller country code', '1..1', 'cac:Country/cbc:IdentificationCode', 'Code', 'ISO 3166-1 alpha-2.'),
    ] },
    { id: 'BG-6', name: 'SELLER CONTACT', card: '0..1', path: 'cac:Contact', group: true, children: [
      T('BT-41', 'Seller contact point', '0..1', 'cbc:Name', 'Text'),
      T('BT-42', 'Seller contact telephone number', '0..1', 'cbc:Telephone', 'Text'),
      T('BT-43', 'Seller contact email address', '0..1', 'cbc:ElectronicMail', 'Text'),
    ] },
  ] },
  { id: 'BG-7', name: 'BUYER', card: '1..1', path: 'cac:AccountingCustomerParty/cac:Party', group: true, children: [
    T('BT-44', 'Buyer name', '1..1', 'cac:PartyLegalEntity/cbc:RegistrationName', 'Text'),
    T('BT-45', 'Buyer trading name', '0..1', 'cac:PartyName/cbc:Name', 'Text'),
    T('BT-46', 'Buyer identifier', '0..1', 'cac:PartyIdentification/cbc:ID', 'Identifier', 'Scheme BT-46-1.'),
    T('BT-47', 'Buyer legal registration identifier', '0..1', 'cac:PartyLegalEntity/cbc:CompanyID', 'Identifier', 'Scheme BT-47-1.'),
    T('BT-48', 'Buyer VAT identifier', '0..1', "cac:PartyTaxScheme[cac:TaxScheme/cbc:ID='VAT']/cbc:CompanyID", 'Identifier'),
    T('BT-49', 'Buyer electronic address', '0..1', 'cbc:EndpointID', 'Identifier', 'Peppol: mandatory; scheme BT-49-1 = EAS.'),
    { id: 'BG-8', name: 'BUYER POSTAL ADDRESS', card: '1..1', path: 'cac:PostalAddress', group: true, children: [
      T('BT-50', 'Buyer address line 1', '0..1', 'cbc:StreetName', 'Text'),
      T('BT-51', 'Buyer address line 2', '0..1', 'cbc:AdditionalStreetName', 'Text'),
      T('BT-163', 'Buyer address line 3', '0..1', 'cac:AddressLine/cbc:Line', 'Text'),
      T('BT-52', 'Buyer city', '0..1', 'cbc:CityName', 'Text'),
      T('BT-53', 'Buyer post code', '0..1', 'cbc:PostalZone', 'Text'),
      T('BT-54', 'Buyer country subdivision', '0..1', 'cbc:CountrySubentity', 'Text'),
      T('BT-55', 'Buyer country code', '1..1', 'cac:Country/cbc:IdentificationCode', 'Code'),
    ] },
    { id: 'BG-9', name: 'BUYER CONTACT', card: '0..1', path: 'cac:Contact', group: true, children: [
      T('BT-56', 'Buyer contact point', '0..1', 'cbc:Name', 'Text'),
      T('BT-57', 'Buyer contact telephone number', '0..1', 'cbc:Telephone', 'Text'),
      T('BT-58', 'Buyer contact email address', '0..1', 'cbc:ElectronicMail', 'Text'),
    ] },
  ] },
  { id: 'BG-10', name: 'PAYEE', card: '0..1', path: 'cac:PayeeParty', group: true, children: [
    T('BT-59', 'Payee name', '1..1', 'cac:PartyName/cbc:Name', 'Text', 'Only when the payee differs from the seller.'),
    T('BT-60', 'Payee identifier', '0..1', 'cac:PartyIdentification/cbc:ID', 'Identifier'),
    T('BT-61', 'Payee legal registration identifier', '0..1', 'cac:PartyLegalEntity/cbc:CompanyID', 'Identifier'),
  ] },
  { id: 'BG-11', name: 'SELLER TAX REPRESENTATIVE PARTY', card: '0..1', path: 'cac:TaxRepresentativeParty', group: true, children: [
    T('BT-62', 'Seller tax representative name', '1..1', 'cac:PartyName/cbc:Name', 'Text'),
    T('BT-63', 'Seller tax representative VAT identifier', '1..1', 'cac:PartyTaxScheme/cbc:CompanyID', 'Identifier'),
    { id: 'BG-12', name: 'SELLER TAX REPRESENTATIVE POSTAL ADDRESS', card: '1..1', path: 'cac:PostalAddress', group: true, children: [
      T('BT-64', 'Tax representative address line 1', '0..1', 'cbc:StreetName', 'Text'),
      T('BT-65', 'Tax representative address line 2', '0..1', 'cbc:AdditionalStreetName', 'Text'),
      T('BT-164', 'Tax representative address line 3', '0..1', 'cac:AddressLine/cbc:Line', 'Text'),
      T('BT-66', 'Tax representative city', '0..1', 'cbc:CityName', 'Text'),
      T('BT-67', 'Tax representative post code', '0..1', 'cbc:PostalZone', 'Text'),
      T('BT-68', 'Tax representative country subdivision', '0..1', 'cbc:CountrySubentity', 'Text'),
      T('BT-69', 'Tax representative country code', '1..1', 'cac:Country/cbc:IdentificationCode', 'Code'),
    ] },
  ] },
  { id: 'BG-13', name: 'DELIVERY INFORMATION', card: '0..1', path: 'cac:Delivery', group: true, children: [
    T('BT-70', 'Deliver to party name', '0..1', 'cac:DeliveryParty/cac:PartyName/cbc:Name', 'Text'),
    T('BT-71', 'Deliver to location identifier', '0..1', 'cac:DeliveryLocation/cbc:ID', 'Identifier', 'Scheme BT-71-1 (e.g. GLN 0088).'),
    T('BT-72', 'Actual delivery date', '0..1', 'cbc:ActualDeliveryDate', 'Date'),
    { id: 'BG-15', name: 'DELIVER TO ADDRESS', card: '0..1', path: 'cac:DeliveryLocation/cac:Address', group: true, children: [
      T('BT-75', 'Deliver to address line 1', '0..1', 'cbc:StreetName', 'Text'),
      T('BT-76', 'Deliver to address line 2', '0..1', 'cbc:AdditionalStreetName', 'Text'),
      T('BT-165', 'Deliver to address line 3', '0..1', 'cac:AddressLine/cbc:Line', 'Text'),
      T('BT-77', 'Deliver to city', '0..1', 'cbc:CityName', 'Text'),
      T('BT-78', 'Deliver to post code', '0..1', 'cbc:PostalZone', 'Text'),
      T('BT-79', 'Deliver to country subdivision', '0..1', 'cbc:CountrySubentity', 'Text'),
      T('BT-80', 'Deliver to country code', '1..1', 'cac:Country/cbc:IdentificationCode', 'Code'),
    ] },
  ] },
  { id: 'BG-14', name: 'INVOICING PERIOD', card: '0..1', path: 'cac:InvoicePeriod', group: true, children: [
    T('BT-73', 'Invoicing period start date', '0..1', 'cbc:StartDate', 'Date'),
    T('BT-74', 'Invoicing period end date', '0..1', 'cbc:EndDate', 'Date'),
  ] },
  { id: 'BG-16', name: 'PAYMENT INSTRUCTIONS', card: '0..1', path: 'cac:PaymentMeans', group: true, children: [
    T('BT-81', 'Payment means type code', '1..1', 'cbc:PaymentMeansCode', 'Code', 'UNTDID 4461, e.g. 30 credit transfer, 58 SEPA credit transfer, 59 SEPA direct debit.'),
    T('BT-82', 'Payment means text', '0..1', 'cbc:PaymentMeansCode/@name', 'Text'),
    T('BT-83', 'Remittance information', '0..1', 'cbc:PaymentID', 'Text', 'Payment reference to quote when paying.'),
    { id: 'BG-17', name: 'CREDIT TRANSFER', card: '0..n', path: 'cac:PayeeFinancialAccount', group: true, children: [
      T('BT-84', 'Payment account identifier', '1..1', 'cbc:ID', 'Identifier', 'IBAN for SEPA payments.'),
      T('BT-85', 'Payment account name', '0..1', 'cbc:Name', 'Text'),
      T('BT-86', 'Payment service provider identifier', '0..1', 'cac:FinancialInstitutionBranch/cbc:ID', 'Identifier', 'BIC.'),
    ] },
    { id: 'BG-18', name: 'PAYMENT CARD INFORMATION', card: '0..1', path: 'cac:CardAccount', group: true, children: [
      T('BT-87', 'Payment card primary account number', '1..1', 'cbc:PrimaryAccountNumberID', 'Text', 'Only the last 4–6 digits may be shown.'),
      T('BT-88', 'Payment card holder name', '0..1', 'cbc:HolderName', 'Text'),
    ] },
    { id: 'BG-19', name: 'DIRECT DEBIT', card: '0..1', path: 'cac:PaymentMandate', group: true, children: [
      T('BT-89', 'Mandate reference identifier', '0..1', 'cbc:ID', 'Identifier'),
      T('BT-90', 'Bank assigned creditor identifier', '0..1', "/cac:AccountingSupplierParty/cac:Party/cac:PartyIdentification/cbc:ID[@schemeID='SEPA']", 'Identifier'),
      T('BT-91', 'Debited account identifier', '0..1', 'cac:PayerFinancialAccount/cbc:ID', 'Identifier'),
    ] },
  ] },
  { id: 'BG-20', name: 'DOCUMENT LEVEL ALLOWANCES', card: '0..n', path: 'cac:AllowanceCharge[cbc:ChargeIndicator=false()]', group: true, children: [
    T('BT-92', 'Document level allowance amount', '1..1', 'cbc:Amount', 'Amount'),
    T('BT-93', 'Document level allowance base amount', '0..1', 'cbc:BaseAmount', 'Amount'),
    T('BT-94', 'Document level allowance percentage', '0..1', 'cbc:MultiplierFactorNumeric', 'Percentage'),
    T('BT-95', 'Document level allowance VAT category code', '1..1', 'cac:TaxCategory/cbc:ID', 'Code'),
    T('BT-96', 'Document level allowance VAT rate', '0..1', 'cac:TaxCategory/cbc:Percent', 'Percentage'),
    T('BT-97', 'Document level allowance reason', '0..1', 'cbc:AllowanceChargeReason', 'Text'),
    T('BT-98', 'Document level allowance reason code', '0..1', 'cbc:AllowanceChargeReasonCode', 'Code', 'UNTDID 5189.'),
  ] },
  { id: 'BG-21', name: 'DOCUMENT LEVEL CHARGES', card: '0..n', path: 'cac:AllowanceCharge[cbc:ChargeIndicator=true()]', group: true, children: [
    T('BT-99', 'Document level charge amount', '1..1', 'cbc:Amount', 'Amount'),
    T('BT-100', 'Document level charge base amount', '0..1', 'cbc:BaseAmount', 'Amount'),
    T('BT-101', 'Document level charge percentage', '0..1', 'cbc:MultiplierFactorNumeric', 'Percentage'),
    T('BT-102', 'Document level charge VAT category code', '1..1', 'cac:TaxCategory/cbc:ID', 'Code'),
    T('BT-103', 'Document level charge VAT rate', '0..1', 'cac:TaxCategory/cbc:Percent', 'Percentage'),
    T('BT-104', 'Document level charge reason', '0..1', 'cbc:AllowanceChargeReason', 'Text'),
    T('BT-105', 'Document level charge reason code', '0..1', 'cbc:AllowanceChargeReasonCode', 'Code', 'UNTDID 7161.'),
  ] },
  { id: 'BG-22', name: 'DOCUMENT TOTALS', card: '1..1', path: 'cac:LegalMonetaryTotal', group: true, children: [
    T('BT-106', 'Sum of Invoice line net amount', '1..1', 'cbc:LineExtensionAmount', 'Amount', 'Σ BT-131.'),
    T('BT-107', 'Sum of allowances on document level', '0..1', 'cbc:AllowanceTotalAmount', 'Amount', 'Σ BT-92.'),
    T('BT-108', 'Sum of charges on document level', '0..1', 'cbc:ChargeTotalAmount', 'Amount', 'Σ BT-99.'),
    T('BT-109', 'Invoice total amount without VAT', '1..1', 'cbc:TaxExclusiveAmount', 'Amount', 'BT-106 − BT-107 + BT-108.'),
    T('BT-110', 'Invoice total VAT amount', '0..1', '/cac:TaxTotal/cbc:TaxAmount', 'Amount', 'TaxTotal whose amount is in the invoice currency.'),
    T('BT-111', 'Invoice total VAT amount in accounting currency', '0..1', '/cac:TaxTotal/cbc:TaxAmount', 'Amount', 'TaxTotal in the VAT accounting currency (BT-6).'),
    T('BT-112', 'Invoice total amount with VAT', '1..1', 'cbc:TaxInclusiveAmount', 'Amount', 'BT-109 + BT-110.'),
    T('BT-113', 'Paid amount', '0..1', 'cbc:PrepaidAmount', 'Amount'),
    T('BT-114', 'Rounding amount', '0..1', 'cbc:PayableRoundingAmount', 'Amount'),
    T('BT-115', 'Amount due for payment', '1..1', 'cbc:PayableAmount', 'Amount', 'BT-112 − BT-113 + BT-114.'),
  ] },
  { id: 'BG-23', name: 'VAT BREAKDOWN', card: '1..n', path: 'cac:TaxTotal/cac:TaxSubtotal', group: true, children: [
    T('BT-116', 'VAT category taxable amount', '1..1', 'cbc:TaxableAmount', 'Amount'),
    T('BT-117', 'VAT category tax amount', '1..1', 'cbc:TaxAmount', 'Amount'),
    T('BT-118', 'VAT category code', '1..1', 'cac:TaxCategory/cbc:ID', 'Code', 'UNTDID 5305 subset.'),
    T('BT-119', 'VAT category rate', '0..1', 'cac:TaxCategory/cbc:Percent', 'Percentage'),
    T('BT-120', 'VAT exemption reason text', '0..1', 'cac:TaxCategory/cbc:TaxExemptionReason', 'Text'),
    T('BT-121', 'VAT exemption reason code', '0..1', 'cac:TaxCategory/cbc:TaxExemptionReasonCode', 'Code', 'CEF VATEX.'),
  ] },
  { id: 'BG-24', name: 'ADDITIONAL SUPPORTING DOCUMENTS', card: '0..n', path: 'cac:AdditionalDocumentReference', group: true, children: [
    T('BT-122', 'Supporting document reference', '1..1', 'cbc:ID', 'Document reference'),
    T('BT-123', 'Supporting document description', '0..1', 'cbc:DocumentDescription', 'Text'),
    T('BT-124', 'External document location', '0..1', 'cac:Attachment/cac:ExternalReference/cbc:URI', 'Text'),
    T('BT-125', 'Attached document', '0..1', 'cac:Attachment/cbc:EmbeddedDocumentBinaryObject', 'Binary object', 'Base64; mime code BT-125-1, file name BT-125-2.'),
  ] },
  { id: 'BG-25', name: 'INVOICE LINE', card: '1..n', path: 'cac:InvoiceLine', group: true, children: [
    T('BT-126', 'Invoice line identifier', '1..1', 'cbc:ID', 'Identifier'),
    T('BT-127', 'Invoice line note', '0..1', 'cbc:Note', 'Text'),
    T('BT-128', 'Invoice line object identifier', '0..1', 'cac:DocumentReference/cbc:ID', 'Identifier'),
    T('BT-129', 'Invoiced quantity', '1..1', 'cbc:InvoicedQuantity', 'Quantity'),
    T('BT-130', 'Invoiced quantity unit of measure code', '1..1', 'cbc:InvoicedQuantity/@unitCode', 'Code', 'UN/ECE Rec 20 / 21.'),
    T('BT-131', 'Invoice line net amount', '1..1', 'cbc:LineExtensionAmount', 'Amount', 'Quantity × net price ÷ base quantity + charges − allowances.'),
    T('BT-132', 'Referenced purchase order line reference', '0..1', 'cac:OrderLineReference/cbc:LineID', 'Document reference'),
    T('BT-133', 'Invoice line Buyer accounting reference', '0..1', 'cbc:AccountingCost', 'Text'),
    { id: 'BG-26', name: 'INVOICE LINE PERIOD', card: '0..1', path: 'cac:InvoicePeriod', group: true, children: [
      T('BT-134', 'Invoice line period start date', '0..1', 'cbc:StartDate', 'Date'),
      T('BT-135', 'Invoice line period end date', '0..1', 'cbc:EndDate', 'Date'),
    ] },
    { id: 'BG-27', name: 'INVOICE LINE ALLOWANCES', card: '0..n', path: 'cac:AllowanceCharge[cbc:ChargeIndicator=false()]', group: true, children: [
      T('BT-136', 'Invoice line allowance amount', '1..1', 'cbc:Amount', 'Amount'),
      T('BT-137', 'Invoice line allowance base amount', '0..1', 'cbc:BaseAmount', 'Amount'),
      T('BT-138', 'Invoice line allowance percentage', '0..1', 'cbc:MultiplierFactorNumeric', 'Percentage'),
      T('BT-139', 'Invoice line allowance reason', '0..1', 'cbc:AllowanceChargeReason', 'Text'),
      T('BT-140', 'Invoice line allowance reason code', '0..1', 'cbc:AllowanceChargeReasonCode', 'Code'),
    ] },
    { id: 'BG-28', name: 'INVOICE LINE CHARGES', card: '0..n', path: 'cac:AllowanceCharge[cbc:ChargeIndicator=true()]', group: true, children: [
      T('BT-141', 'Invoice line charge amount', '1..1', 'cbc:Amount', 'Amount'),
      T('BT-142', 'Invoice line charge base amount', '0..1', 'cbc:BaseAmount', 'Amount'),
      T('BT-143', 'Invoice line charge percentage', '0..1', 'cbc:MultiplierFactorNumeric', 'Percentage'),
      T('BT-144', 'Invoice line charge reason', '0..1', 'cbc:AllowanceChargeReason', 'Text'),
      T('BT-145', 'Invoice line charge reason code', '0..1', 'cbc:AllowanceChargeReasonCode', 'Code'),
    ] },
    { id: 'BG-29', name: 'PRICE DETAILS', card: '1..1', path: 'cac:Price', group: true, children: [
      T('BT-146', 'Item net price', '1..1', 'cbc:PriceAmount', 'Unit price amount', 'Must not be negative.'),
      T('BT-147', 'Item price discount', '0..1', 'cac:AllowanceCharge/cbc:Amount', 'Unit price amount'),
      T('BT-148', 'Item gross price', '0..1', 'cac:AllowanceCharge/cbc:BaseAmount', 'Unit price amount'),
      T('BT-149', 'Item price base quantity', '0..1', 'cbc:BaseQuantity', 'Quantity'),
      T('BT-150', 'Item price base quantity unit of measure code', '0..1', 'cbc:BaseQuantity/@unitCode', 'Code'),
    ] },
    { id: 'BG-30', name: 'LINE VAT INFORMATION', card: '1..1', path: 'cac:Item/cac:ClassifiedTaxCategory', group: true, children: [
      T('BT-151', 'Invoiced item VAT category code', '1..1', 'cbc:ID', 'Code'),
      T('BT-152', 'Invoiced item VAT rate', '0..1', 'cbc:Percent', 'Percentage'),
    ] },
    { id: 'BG-31', name: 'ITEM INFORMATION', card: '1..1', path: 'cac:Item', group: true, children: [
      T('BT-153', 'Item name', '1..1', 'cbc:Name', 'Text'),
      T('BT-154', 'Item description', '0..1', 'cbc:Description', 'Text'),
      T('BT-155', "Item Seller's identifier", '0..1', 'cac:SellersItemIdentification/cbc:ID', 'Identifier'),
      T('BT-156', "Item Buyer's identifier", '0..1', 'cac:BuyersItemIdentification/cbc:ID', 'Identifier'),
      T('BT-157', 'Item standard identifier', '0..1', 'cac:StandardItemIdentification/cbc:ID', 'Identifier', 'e.g. GTIN with schemeID 0160.'),
      T('BT-158', 'Item classification identifier', '0..n', 'cac:CommodityClassification/cbc:ItemClassificationCode', 'Identifier', 'listID from UNTDID 7143.'),
      T('BT-159', 'Item country of origin', '0..1', 'cac:OriginCountry/cbc:IdentificationCode', 'Code'),
      { id: 'BG-32', name: 'ITEM ATTRIBUTES', card: '0..n', path: 'cac:AdditionalItemProperty', group: true, children: [
        T('BT-160', 'Item attribute name', '1..1', 'cbc:Name', 'Text'),
        T('BT-161', 'Item attribute value', '1..1', 'cbc:Value', 'Text'),
      ] },
    ] },
  ] },
];

/** Flattened list with parent ids and absolute UBL paths. */
export function flattenModel(docType = 'Invoice') {
  const out = [];
  const root = docType === 'CreditNote' ? '/CreditNote' : '/Invoice';
  const walk = (items, parentPath, parent, depth) => {
    for (const it of items) {
      let p = it.path;
      if (docType === 'CreditNote') {
        p = p.replace('cac:InvoiceLine', 'cac:CreditNoteLine').replace('cbc:InvoicedQuantity', 'cbc:CreditedQuantity').replace('cbc:InvoiceTypeCode', 'cbc:CreditNoteTypeCode');
        if (it.id === 'BT-9') p = 'cac:PaymentMeans/cbc:PaymentDueDate';
        if (it.id === 'BT-11') p = "cac:AdditionalDocumentReference[cbc:DocumentTypeCode='50']/cbc:ID";
      }
      let abs;
      if (p === '/') abs = parentPath;
      else if (p.startsWith('/')) abs = root + p;
      else abs = `${parentPath}/${p}`;
      out.push({ ...it, children: undefined, parent, depth, absPath: abs.replace(/ \(.*\)$/, '') });
      if (it.children) walk(it.children, it.path === '/' ? parentPath : abs, it.id, depth + 1);
    }
  };
  walk(MODEL, root, null, 0);
  return out;
}
