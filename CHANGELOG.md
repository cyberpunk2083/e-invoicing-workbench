# Changelog

## 1.2.3 – 2026-12-11

### Added
* **Invoice Validator: clicking a finding takes you to its element** in the Document panel. The element's first line
  is marked in blue and the lines it spans (down to its end tag) get a blue bar; clicking the finding again clears it.
  Very large elements (for example a finding on the whole invoice) only mark their first line.

### Fixed
* Selecting a finding didn't reliably scroll the Source view to its line: the position was measured against the page
  instead of the Document panel.

### Tests
* The line-number sweep over all official test files now also checks the line on which every element ends.

## 1.2.2 – 2026-12-11

### Fixed
* **Line numbers of findings in SBDH-wrapped invoices** were counted from the start of the invoice inside the envelope
  instead of from the start of the file, so they pointed at the wrong lines in the Source view (off by the length of
  the envelope header). They now refer to the original file.
* A processing instruction (`<?…?>`) containing "<" no longer shifts the line numbers of the elements after it.
* **UBL schema check: empty numbers, dates and true/false values** (for example `<cbc:TaxAmount currencyID="EUR"/>`)
  are now reported ("cbc:TaxAmount is empty; it must be a decimal number"), as XML Schema requires and as the CII
  check already did. Before, only the business rules failed with "Cannot cast "" to xs:decimal". Empty text values
  stay schema-valid (Peppol R008 reports them).

### Tests
* Every element of all 1,261 XML files of the official test suites must report the line of its start tag: as-is,
  wrapped in an SBDH envelope and with CRLF line endings.
* Empty-value checks for UBL and CII.

## 1.2.1 – 2026-12-11

### Security
* Files that declare XML entities in a DOCTYPE are refused with a clear message. Invoices never need them, and they're
  how "XML bomb" (billion laughs) and external-entity attacks work.

### Added
* Settings: "Keep the Invoice Generator draft between sessions" (on by default). Turning it off deletes the stored draft
  and stops saving it.

### Fixed
* Removed a line in the mapping path normaliser that did nothing.
* All GitHub code-scanning findings are resolved (fixed, or dismissed with a written reason).

## 1.2.0 – 2026-12-11

### Added
* **National rules for Germany, the Netherlands and France**, from their openly licensed official sources:
  * **XRechnung 3.0** (KoSIT XRechnung Schematron 2.6.0, Apache-2.0): 77 UBL and 74 CII rules (BR-DE, BR-DEX, BR-TMP and
    the Peppol rules XRechnung adopts). Runs when BT-24 claims XRechnung.
  * **SI-UBL 2.0 / NLCIUS** (Dutch Peppol Authority, release 2026-05-21, MIT): 43 UBL and 34 CII BR-NL rules. Runs when
    BT-24 claims NLCIUS.
  * **France CTC e-invoicing reform** (FNFE-MPE BR-FR rules 1.4.0.04, "fatal" mode): 175 UBL and 171 CII / Factur-X
    rules. Runs for French domestic invoices (seller and buyer in France) or when BT-24 claims a French CTC profile.
* Four official national sample invoices (XRechnung UBL and CII, FNFE-MPE UC1 UBL and CII).
* Rule Explorer (renamed from "Peppol Rule Explorer"): 2,755 rules, with families for XRechnung, NLCIUS and France CTC.
* A skipped rule set now says why it was skipped (for example "not a French domestic invoice").
* `npm run conformance` also runs the XRechnung XML-Mutate tests, the XRechnung test suite and the FNFE-MPE examples.
* `tools/differential.mjs` has modes for every national rule set.

### Fixed
* Schematron: a `<let>` directly inside a `<pattern>` is now a global variable (as in the ISO skeleton and SchXslt), and
  `xsl:function` bodies can use global variables. XRechnung relies on both.
* XPath: `fn:string()` with more than one item, and an `xsl:function` argument that breaks the declared cardinality
  (for example two values for `xs:string?`), now raise XPTY0004, as in Saxon, instead of silently using the first value.
* The weekly rule update check no longer flags files that come from a release download.

### Conformance
* Official test suites: 4,185 of 4,185 checks (was 2,268; adds 1,790 XRechnung XML-Mutate tests, 86 XRechnung test
  suite invoices and 41 FNFE-MPE examples).
* Differential test against the official XSLT (SaxonJS): identical results for all XRechnung (5,246), NLCIUS (6,923) and
  France CTC (5,441) documents, EN 16931 UBL 3,311 / 3,311, and EN 16931 CII 3,610 / 3,612 (the 2 differ only in
  CII-SR-039/040, a known difference between the CEN and Peppol copies of the CII rules).

## 1.1.0 – 2026-12-10

### Added
* **UN/CEFACT CII D16B support**: CII schema structure check (from the UN/CEFACT XSD), the official EN 16931 CII rules
  (810 rules) and the Peppol BIS 3 CII rules (95 rules). CII invoices open in the Invoice Viewer, VAT Calculator and
  Batch Validation, and can be converted to UBL with the Invoice Generator ("Convert to UBL").
* **Batch Validation**: validate several files, a whole folder or ZIP archives at once; summary per file, most frequent
  findings, summary and findings CSV export. Dropping several files or a ZIP anywhere opens it.
* Print / save-as-PDF layout for the Invoice Viewer (always light, page breaks avoided inside cards and table rows).
* `sources.json`: the upstream artefacts are pinned to exact commits, so builds are reproducible.
* `npm run check-updates`: reports newer official rule versions; a weekly GitHub Action opens an issue when there are any.
* GitHub Actions: CI on every push, releases from version tags, and deployment to GitHub Pages.
* `tools/differential.mjs`: differential testing against the official XSLT run by SaxonJS (optional).
* Settings shows the embedded rule versions.

### Fixed
* **Invoice Validator view failed to render in 1.0.0** ("refocus is not defined"). Fixed; a new smoke test
  (`npm run smoke`, also in CI) renders every view with every sample in headless Chrome so this can't slip through again.
* XPath: comparing or calculating with a non-numeric untyped value now raises FORG0001, as in Saxon, instead of
  evaluating to false. Example: a price of "X" used to make BR-27 fail; it now reports that the rule could not be
  evaluated (the schema layer already reports the invalid number).
* Schematron: an XPath error while matching a rule context now means "no match" for that node (XSLT 2.0 §5.5.3),
  instead of skipping the whole rule.
* Browser XML parser messages no longer include Chrome's "This page contains the following errors" wrapper.

### Conformance
* Official unit-test suites: 2,268 of 2,268 assertions (was 1,899; adds the CEN and Peppol CII suites).
* Differential test against the official XSLT: CII 7,224 / 7,224 and UBL 3,311 / 3,311 documents identical.

## 1.0.0 – 2026-12-10

First release: UBL 2.1 viewer, validator (UBL structure, EN 16931 CEN rules, Peppol BIS 3 rules), generator, XML tools,
Schematron workbench, rule explorer, UBL reference, mapping explorer, code lists, VAT calculator and settings, in one
offline HTML file. 1,899 of 1,899 official unit-test assertions.
