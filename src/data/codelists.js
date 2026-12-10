// Code list catalogue. Valid code values come from the EN 16931 validation
// artefacts (data/codelists-cen.json, EUPL-1.2), names below are short labels
// written for this tool from the public UN/CEFACT, ISO and CEF code lists.
// Country and currency names are produced offline by Intl.DisplayNames.
import cen from '../../data/codelists-cen.json' with { type: 'json' };

const N = (pairs) => Object.fromEntries(pairs);

export const NAMES = {
  UNCL1001: N([
    ['71', 'Request for payment'], ['80', 'Debit note related to goods or services'], ['81', 'Credit note related to goods or services'],
    ['82', 'Metered services invoice'], ['83', 'Credit note related to financial adjustments'], ['84', 'Debit note related to financial adjustments'],
    ['102', 'Tax notification'], ['130', 'Invoicing data sheet'], ['202', 'Direct payment valuation'], ['203', 'Provisional payment valuation'],
    ['204', 'Payment valuation'], ['211', 'Interim application for payment'], ['218', 'Final payment request based on completion of work'],
    ['219', 'Payment request for completed units'], ['261', 'Self billed credit note'], ['262', 'Consolidated credit note - goods and services'],
    ['295', 'Price variation invoice'], ['296', 'Credit note for price variation'], ['308', 'Delcredere credit note'],
    ['325', 'Proforma invoice'], ['326', 'Partial invoice'], ['331', 'Commercial invoice which includes a packing list'],
    ['380', 'Commercial invoice'], ['381', 'Credit note'], ['382', 'Commission note'], ['383', 'Debit note'], ['384', 'Corrected invoice'],
    ['385', 'Consolidated invoice'], ['386', 'Prepayment invoice'], ['387', 'Hire invoice'], ['388', 'Tax invoice'], ['389', 'Self-billed invoice'],
    ['390', 'Delcredere invoice'], ['393', 'Factored invoice'], ['394', 'Lease invoice'], ['395', 'Consignment invoice'], ['396', 'Factored credit note'],
    ['420', 'Optical Character Reading (OCR) payment credit note'], ['456', 'Debit advice'], ['457', 'Reversal of debit'], ['458', 'Reversal of credit'],
    ['471', 'Self billed debit note'], ['472', 'Forwarder\'s credit note'], ['473', 'Forwarder\'s invoice discrepancy report'],
    ['500', 'Insurer\'s invoice'], ['501', 'Forwarder\'s invoice'], ['502', 'Port charges documents'], ['503', 'Invoice information for accounting purposes'],
    ['527', 'Self billed debit note'], ['532', 'Forwarder\'s credit note'], ['553', 'Forwarder\'s invoice discrepancy report'], ['575', 'Insurer\'s invoice'],
    ['623', 'Forwarder\'s invoice'], ['633', 'Port charges documents'], ['751', 'Invoice information for accounting purposes'],
    ['780', 'Freight invoice'], ['817', 'Claim notification'], ['870', 'Consular invoice'], ['875', 'Partial construction invoice'],
    ['876', 'Partial final construction invoice'], ['877', 'Final construction invoice'], ['935', 'Customs invoice'],
  ]),
  UNCL5305: N([
    ['S', 'Standard rate'], ['Z', 'Zero rated goods'], ['E', 'Exempt from tax'], ['AE', 'VAT reverse charge'],
    ['K', 'VAT exempt for EEA intra-community supply of goods and services'], ['G', 'Free export item, VAT not charged'],
    ['O', 'Services outside scope of tax'], ['L', 'Canary Islands general indirect tax (IGIC)'],
    ['M', 'Tax for production, services and importation in Ceuta and Melilla (IPSI)'], ['B', 'Transferred (VAT), Italy only'],
  ]),
  UNCL4461: N([
    ['1', 'Instrument not defined'], ['10', 'In cash'], ['20', 'Cheque'], ['30', 'Credit transfer'], ['31', 'Debit transfer'],
    ['42', 'Payment to bank account'], ['48', 'Bank card'], ['49', 'Direct debit'], ['54', 'Credit card'], ['55', 'Debit card'],
    ['57', 'Standing agreement'], ['58', 'SEPA credit transfer'], ['59', 'SEPA direct debit'], ['68', 'Online payment service'],
    ['97', 'Clearing between partners'], ['ZZZ', 'Mutually defined'],
  ]),
  UNCL2005: N([['3', 'Invoice document issue date time'], ['35', 'Delivery date/time, actual'], ['432', 'Paid to date']]),
  UNCL5189: N([
    ['41', 'Bonus for works ahead of schedule'], ['42', 'Other bonus'], ['60', 'Manufacturer\'s consumer discount'],
    ['62', 'Due to military status'], ['63', 'Due to work accident'], ['64', 'Special agreement'], ['65', 'Production error discount'],
    ['66', 'New outlet discount'], ['67', 'Sample discount'], ['68', 'End-of-range discount'], ['70', 'Incoterm discount'],
    ['71', 'Point of sales threshold allowance'], ['88', 'Material surcharge/deduction'], ['95', 'Discount'],
    ['100', 'Special rebate'], ['102', 'Fixed long term'], ['103', 'Temporary'], ['104', 'Standard'], ['105', 'Yearly turnover'],
  ]),
  UNCL7161: N([
    ['AA', 'Advertising'], ['AAA', 'Telecommunication'], ['ABK', 'Miscellaneous'], ['ABL', 'Additional packaging'], ['ADR', 'Other services'],
    ['ADT', 'Pick-up'], ['FC', 'Freight service'], ['FI', 'Financing'], ['LA', 'Labelling'], ['PC', 'Packing'], ['SAA', 'Shipping and handling'],
    ['SH', 'Special handling'], ['TAC', 'Testing'], ['TV', 'Transportation'], ['ZZZ', 'Mutually defined'],
  ]),
  UNCL4451: N([
    ['AAA', 'Goods item description'], ['AAB', 'Payment term'], ['AAI', 'General information'], ['AAK', 'Price conditions'],
    ['ABL', 'Government information'], ['ACB', 'Additional information'], ['ADU', 'Note'], ['PMT', 'Payment information'],
    ['PRF', 'Price calculation formula'], ['REG', 'Regulatory information'], ['SUR', 'Supplier remarks'], ['TXD', 'Tax declaration'],
  ]),
  UNCL7143: N([
    ['AA', 'Product version number'], ['CG', 'Commodity grouping'], ['CV', 'Customs article number'], ['GN', 'National product group code'],
    ['HS', 'Harmonised system'], ['IB', 'ISBN'], ['MP', 'Product/service identification number'], ['SRV', 'GS1 Global Trade Item Number'],
    ['STI', 'Standard Text Identifier'], ['TSN', 'Common Procurement Vocabulary (CPV)'], ['ZZZ', 'Mutually defined'],
  ]),
  VATEX: N([
    ['VATEX-EU-79-C', 'Exempt based on article 79, point c of Council Directive 2006/112/EC'],
    ['VATEX-EU-132', 'Exempt based on article 132 of Council Directive 2006/112/EC'],
    ['VATEX-EU-143', 'Exempt based on article 143 of Council Directive 2006/112/EC'],
    ['VATEX-EU-148', 'Exempt based on article 148 of Council Directive 2006/112/EC'],
    ['VATEX-EU-151', 'Exempt based on article 151 of Council Directive 2006/112/EC'],
    ['VATEX-EU-309', 'Exempt based on article 309 of Council Directive 2006/112/EC'],
    ['VATEX-EU-AE', 'Reverse charge'], ['VATEX-EU-D', 'Intra-Community acquisition from second hand means of transport'],
    ['VATEX-EU-F', 'Intra-Community acquisition of second hand goods'], ['VATEX-EU-G', 'Export outside the EU'],
    ['VATEX-EU-I', 'Intra-Community acquisition of works of art'], ['VATEX-EU-IC', 'Intra-Community supply'],
    ['VATEX-EU-O', 'Not subject to VAT'], ['VATEX-EU-J', 'Intra-Community acquisition of collectors items and antiques'],
    ['VATEX-FR-FRANCHISE', 'France domestic VAT franchise in base'], ['VATEX-FR-CNWVAT', 'France domestic Credit Notes without VAT'],
  ]),
  EAS: N([
    ['0002', 'System Information et Repertoire des Entreprise et des Etablissements (SIRENE)'], ['0007', 'Organisationsnummer (Swedish legal entities)'],
    ['0009', 'SIRET-CODE'], ['0037', 'LY-tunnus (Finnish organization identifier)'], ['0060', 'Data Universal Numbering System (D-U-N-S)'],
    ['0088', 'Global Location Number (GLN)'], ['0096', 'DANISH CHAMBER OF COMMERCE Scheme (EDIRA compliant)'], ['0097', 'FTI - Ediforum Italia'],
    ['0106', 'Vereniging van Kamers van Koophandel en Fabrieken in Nederland (KvK)'], ['0130', 'Directorates of the European Commission'],
    ['0135', 'SIA Object Identifiers'], ['0142', 'SECETI Object Identifiers'], ['0151', 'Australian Business Number (ABN)'],
    ['0183', 'Swiss Unique Business Identification Number (UIDB)'], ['0184', 'DIGSTORG (Danish)'], ['0188', 'Corporate Number of The Social Security and Tax Number System (Japan)'],
    ['0190', 'Dutch Originator\'s Identification Number (OIN)'], ['0191', 'Centre of Registers and Information Systems of the Ministry of Justice (Estonia)'],
    ['0192', 'Enhetsregisteret ved Bronnoysundregisterne (Norway)'], ['0193', 'UBL.BE party identifier'], ['0194', 'KOIOS Open Technical Dictionary'],
    ['0195', 'Singapore UEN identifier'], ['0196', 'Kennitala - Iceland legal id'], ['0198', 'ERSTORG'], ['0199', 'Legal Entity Identifier (LEI)'],
    ['0200', 'Legal entity code (Lithuania)'], ['0201', 'Codice Univoco Unità Organizzativa iPA'], ['0202', 'Indirizzo di Posta Elettronica Certificata'],
    ['0203', 'eDelivery Network Participant identifier'], ['0204', 'Leitweg-ID'], ['0205', 'CODDEST'], ['0208', 'Numero d\'entreprise / ondernemingsnummer / Unternehmensnummer (Belgium)'],
    ['0209', 'GS1 identification keys'], ['0210', 'CODICE FISCALE'], ['0211', 'PARTITA IVA'], ['0212', 'Finnish Organization Identifier'],
    ['0213', 'Finnish Organization Value Add Tax Identifier'], ['0215', 'Net service ID'], ['0216', 'OVTcode'], ['0217', 'The Netherlands Chamber of Commerce and Industry establishment number'],
    ['0218', 'Unified registration number (Latvia)'], ['0221', 'The registered number of the qualified invoice issuer (Japan)'], ['0225', 'FRCTC ELECTRONIC ADDRESS'],
    ['0230', 'National e-Invoicing Framework (Malaysia)'], ['0235', 'UAE Tax Identification Number (TIN)'], ['0240', 'Register of legal persons (Luxembourg)'],
    ['9901', 'Danish Ministry of the Interior and Health'], ['9910', 'Hungary VAT number'], ['9913', 'Business Registers Network'], ['9914', 'Österreichische Umsatzsteuer-Identifikationsnummer'],
    ['9915', 'Österreichisches Verwaltungs bzw. Organisationskennzeichen'], ['9918', 'SOCIETY FOR WORLDWIDE INTERBANK FINANCIAL TELECOMMUNICATION S.W.I.F.T'],
    ['9919', 'Kennziffer des Unternehmensregisters'], ['9920', 'Agencia Española de Administración Tributaria'], ['9922', 'Andorra VAT number'],
    ['9923', 'Albania VAT number'], ['9924', 'Bosnia and Herzegovina VAT number'], ['9925', 'Belgium VAT number'], ['9926', 'Bulgaria VAT number'],
    ['9927', 'Switzerland VAT number'], ['9928', 'Cyprus VAT number'], ['9929', 'Czech Republic VAT number'], ['9930', 'Germany VAT number'],
    ['9931', 'Estonia VAT number'], ['9932', 'United Kingdom VAT number'], ['9933', 'Greece VAT number'], ['9934', 'Croatia VAT number'],
    ['9935', 'Ireland VAT number'], ['9936', 'Liechtenstein VAT number'], ['9937', 'Lithuania VAT number'], ['9938', 'Luxemburg VAT number'],
    ['9939', 'Latvia VAT number'], ['9940', 'Monaco VAT number'], ['9941', 'Montenegro VAT number'], ['9942', 'Macedonia, the former Yugoslav Republic of VAT number'],
    ['9943', 'Malta VAT number'], ['9944', 'Netherlands VAT number'], ['9945', 'Poland VAT number'], ['9946', 'Portugal VAT number'],
    ['9947', 'Romania VAT number'], ['9948', 'Serbia VAT number'], ['9949', 'Slovenia VAT number'], ['9950', 'Slovakia VAT number'],
    ['9951', 'San Marino VAT number'], ['9952', 'Turkey VAT number'], ['9953', 'Holy See (Vatican City State) VAT number'], ['9957', 'French VAT number'],
    ['9959', 'Employer Identification Number (EIN, USA)'], ['AN', 'O.F.T.P. (ODETTE File Transfer Protocol)'], ['AQ', 'X.400 address for mail text'],
    ['AS', 'AS2 exchange'], ['AU', 'File Transfer Protocol'], ['EM', 'Electronic mail'],
  ]),
  REC20: N([
    ['C62', 'One (unit)'], ['H87', 'Piece'], ['EA', 'Each'], ['XPP', 'Piece (package)'], ['SET', 'Set'], ['PR', 'Pair'], ['DZN', 'Dozen'],
    ['KGM', 'Kilogram'], ['GRM', 'Gram'], ['TNE', 'Tonne (metric ton)'], ['MGM', 'Milligram'], ['LTR', 'Litre'], ['MLT', 'Millilitre'], ['MTQ', 'Cubic metre'],
    ['MTR', 'Metre'], ['CMT', 'Centimetre'], ['MMT', 'Millimetre'], ['KMT', 'Kilometre'], ['MTK', 'Square metre'], ['HAR', 'Hectare'],
    ['SEC', 'Second'], ['MIN', 'Minute'], ['HUR', 'Hour'], ['DAY', 'Day'], ['WEE', 'Week'], ['MON', 'Month'], ['QAN', 'Quarter (of a year)'], ['ANN', 'Year'],
    ['KWH', 'Kilowatt hour'], ['MWH', 'Megawatt hour'], ['KWT', 'Kilowatt'], ['E48', 'Service unit'], ['LS', 'Lump sum'], ['ZZ', 'Mutually defined'],
    ['XBX', 'Box'], ['XPK', 'Package'], ['XPA', 'Packet'], ['XCT', 'Carton'], ['XPX', 'Pallet'], ['XBO', 'Bottle'], ['XRO', 'Roll'], ['NAR', 'Number of articles'],
    ['E49', 'Working day'], ['NPR', 'Number of pairs'],
  ]),
  ICD: N([
    ['0002', 'SIRENE'], ['0007', 'Organisationsnummer (SE)'], ['0009', 'SIRET-CODE'], ['0037', 'LY-tunnus (FI)'], ['0060', 'D-U-N-S Number'],
    ['0088', 'GS1 Global Location Number (GLN)'], ['0096', 'DANISH CHAMBER OF COMMERCE'], ['0106', 'KvK (NL)'], ['0135', 'SIA Object Identifiers'],
    ['0151', 'Australian Business Number'], ['0160', 'GS1 Global Trade Item Number (GTIN)'], ['0177', 'Odette International Limited'],
    ['0183', 'Swiss UIDB'], ['0184', 'DIGSTORG'], ['0190', 'Dutch OIN'], ['0191', 'Estonian register code'], ['0192', 'Norwegian organisation number'],
    ['0195', 'Singapore UEN'], ['0196', 'Kennitala (IS)'], ['0199', 'Legal Entity Identifier (LEI)'], ['0200', 'Lithuanian legal entity code'],
    ['0201', 'IPA (IT)'], ['0204', 'Leitweg-ID (DE)'], ['0208', 'Belgian enterprise number'], ['0209', 'GS1 identification keys'],
    ['0210', 'Codice fiscale (IT)'], ['0211', 'Partita IVA (IT)'], ['0212', 'Finnish Organization Identifier'], ['0213', 'Finnish VAT identifier'],
  ]),
};

const PER_RULE_LIST = {
  'BR-CL-01': 'UNCL1001', 'BR-CL-03': 'ISO4217', 'BR-CL-04': 'ISO4217', 'BR-CL-05': 'ISO4217', 'BR-CL-06': 'UNCL2005',
  'BR-CL-07': 'ICD', 'BR-CL-08': 'UNCL4451', 'BR-CL-10': 'ICD', 'BR-CL-11': 'ICD', 'BR-CL-13': 'UNCL7143', 'BR-CL-14': 'ISO3166',
  'BR-CL-15': 'ISO3166', 'BR-CL-19': 'UNCL5189', 'BR-CL-20': 'UNCL7161', 'BR-CL-21': 'ICD', 'BR-CL-22': 'VATEX', 'BR-CL-23': 'REC20',
  'BR-CL-25': 'EAS', 'BR-CL-26': 'ICD',
};

const LIST_META = {
  UNCL1001: { title: 'Document type code (UNTDID 1001)', terms: 'BT-3' },
  UNCL5305: { title: 'Duty or tax or fee category code (UNTDID 5305, EN 16931 subset)', terms: 'BT-95, BT-102, BT-118, BT-151' },
  UNCL4461: { title: 'Payment means code (UNTDID 4461)', terms: 'BT-81' },
  UNCL2005: { title: 'VAT point date code (UNTDID 2005 subset)', terms: 'BT-8' },
  UNCL5189: { title: 'Allowance reason code (UNTDID 5189)', terms: 'BT-98, BT-140' },
  UNCL7161: { title: 'Charge reason code (UNTDID 7161)', terms: 'BT-105, BT-145' },
  UNCL4451: { title: 'Text subject code qualifier (UNTDID 4451)', terms: 'BT-21' },
  UNCL7143: { title: 'Item type identification code (UNTDID 7143)', terms: 'BT-158-1' },
  VATEX: { title: 'VAT exemption reason code (CEF VATEX)', terms: 'BT-121' },
  EAS: { title: 'Electronic Address Scheme (CEF EAS)', terms: 'BT-34-1, BT-49-1' },
  ICD: { title: 'ISO 6523 International Code Designator (ICD)', terms: 'BT-29-1, BT-30-1, BT-46-1, BT-157-1 …' },
  REC20: { title: 'Unit of measure (UN/ECE Recommendation 20 & 21)', terms: 'BT-130, BT-150' },
  ISO3166: { title: 'Country code (ISO 3166-1 alpha-2)', terms: 'BT-40, BT-55, BT-69, BT-80, BT-159' },
  ISO4217: { title: 'Currency code (ISO 4217 alpha-3)', terms: 'BT-5, BT-6' },
};

let dnRegion, dnCurrency;
function displayName(kind, code) {
  try {
    if (kind === 'ISO3166') { dnRegion ||= new Intl.DisplayNames(['en'], { type: 'region' }); return dnRegion.of(code); }
    if (kind === 'ISO4217') { dnCurrency ||= new Intl.DisplayNames(['en'], { type: 'currency' }); return dnCurrency.of(code); }
  } catch { /* unknown code */ }
  return '';
}

/** Merged catalogue: [{key, title, terms, rule, codes:[{code, name}]}] */
export function getCodeLists() {
  const lists = new Map();
  for (const [key, meta] of Object.entries(LIST_META)) lists.set(key, { key, ...meta, rules: [], codes: new Map() });
  for (const r of cen) {
    const key = PER_RULE_LIST[r.rule];
    if (!key) continue;
    const l = lists.get(key);
    l.rules.push(r.rule);
    for (const c of r.codes) l.codes.set(c, true);
  }
  // UNCL5305 / 4461 are validated by other rules (BR-CL-17/18/16); seed from names.
  for (const [key, names] of Object.entries(NAMES)) {
    const l = lists.get(key);
    if (l && l.codes.size === 0) for (const c of Object.keys(names)) l.codes.set(c, true);
  }
  return Array.from(lists.values()).map((l) => ({
    key: l.key, title: l.title, terms: l.terms, rules: Array.from(new Set(l.rules)),
    codes: Array.from(l.codes.keys()).map((code) => ({ code, name: (NAMES[l.key] && NAMES[l.key][code]) || displayName(l.key, code) || '' })),
  }));
}

export function codeName(list, code) {
  if (NAMES[list] && NAMES[list][code]) return NAMES[list][code];
  return displayName(list, code) || '';
}
