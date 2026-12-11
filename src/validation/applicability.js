// When does a specification-specific rule set apply to a document?
// The EN 16931 (CEN) rules always apply. Peppol and national rule sets only run when the document
// claims that specification in BT-24 (CustomizationID / GuidelineSpecifiedDocumentContextParameter),
// except the French CTC rules: French domestic invoices use the plain EN 16931 identifier, so those
// rules also apply when both seller (BT-40) and buyer (BT-55) are in France.
// Setting "Apply specification rules only to invoices that claim them" (autoSelect) turns this off.

/** Text of the first element reached by following local names from the root (namespace-agnostic). */
function pathText(doc, names) {
  let level = [doc.documentElement];
  for (const n of names) {
    const next = [];
    for (const e of level) for (let c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === n) next.push(c);
    if (!next.length) return '';
    level = next;
  }
  return (level[0].textContent || '').trim().toUpperCase();
}

/** Seller and buyer country codes (BT-40, BT-55) of a UBL or CII invoice. */
export function partyCountries(doc) {
  const root = doc.documentElement.localName;
  if (root === 'CrossIndustryInvoice') {
    const ag = ['SupplyChainTradeTransaction', 'ApplicableHeaderTradeAgreement'];
    return {
      seller: pathText(doc, [...ag, 'SellerTradeParty', 'PostalTradeAddress', 'CountryID']),
      buyer: pathText(doc, [...ag, 'BuyerTradeParty', 'PostalTradeAddress', 'CountryID']),
    };
  }
  return {
    seller: pathText(doc, ['AccountingSupplierParty', 'Party', 'PostalAddress', 'Country', 'IdentificationCode']),
    buyer: pathText(doc, ['AccountingCustomerParty', 'Party', 'PostalAddress', 'Country', 'IdentificationCode']),
  };
}

/** Applicability tests by rule-set family. Each returns null when the set applies, or the reason it was skipped. */
export const APPLIES = {
  peppol: (c) => (/peppol\.eu|urn:peppol:/i.test(c) ? null : `BT-24 "${c || '(none)'}" does not claim Peppol BIS`),
  xrechnung: (c) => (/xeinkauf\.de:kosit:(extension:)?xrechnung/i.test(c) ? null : `BT-24 "${c || '(none)'}" does not claim XRechnung`),
  nlcius: (c) => (/nen\.nl:(nlcius|gaccount)/i.test(c) ? null : `BT-24 "${c || '(none)'}" does not claim SI-UBL 2.0 / NLCIUS`),
  'fr-ctc': (c, doc) => {
    if (/cpro\.gouv\.fr|ctc-fr/i.test(c)) return null;
    const { seller, buyer } = doc ? partyCountries(doc) : {};
    if (seller === 'FR' && buyer === 'FR') return null;
    return `not a French domestic invoice (seller ${seller || '?'}, buyer ${buyer || '?'}) and BT-24 does not claim a French CTC profile`;
  },
};

/** Map a built-in rule set to its applicability family. */
export function appliesFamily(id) {
  if (id.startsWith('peppol')) return 'peppol';
  if (id.startsWith('xrechnung')) return 'xrechnung';
  if (id.startsWith('nlcius')) return 'nlcius';
  if (id.startsWith('fr-ctc')) return 'fr-ctc';
  return null;
}
