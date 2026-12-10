# Changelog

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
