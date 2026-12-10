# Architecture

```
index.html                  HTML shell + Content-Security-Policy (template for the build)
src/
  main.js                   entry: embeds data, registers rule sets and views
  core/
    decimal.js              BigInt decimal arithmetic (exact xs:decimal semantics, rounding)
    xml.js                  parsing with line numbers, paths, pretty print, SBDH unwrapping
  xpath2/
    parser.js               XPath 2.0 lexer + recursive-descent parser → AST
    evaluator.js            AST → closures; paths/axes, comparisons, for/some/every, casts
    functions.js            ~80 F&O functions (strings, regex, numerics, sequences, dates)
    types.js                data model: untypedAtomic, xs:string/decimal/integer/double/date
  schematron/
    schematron.js           ISO Schematron compiler/runner; interprets xsl:function bodies
  validation/
    structure.js            UBL 2.1 content-model + datatype checks (from the OASIS XSD)
    engine.js               pipeline (XML → UBL-XSD → rule sets), SVRL/CSV export
    explain.js              remediation hints for common rule failures
  invoice/
    parser.js               UBL → business model (EN 16931 terms)
    calc.js                 EN 16931 calculation model (lines, allowances, VAT breakdown)
    generator.js            form model → Peppol BIS 3 UBL (XSD element order enforced)
  compare/diff.js           structural XML diff + LCS line diff
  data/                     EN 16931 model, code-list names, path↔term↔rule mapping
  ui/                       shell (app.js), components (dom.js, xmlview.js), 13 views
data/                       generated JSON (UBL structure, code lists, conformance result)
schemas/                    OASIS UBL 2.1 XSD (source for data/ubl-structure.json)
schematron/cen|peppol/      official Schematron rule files
samples/                    official EN 16931 example documents
tests/                      node:test unit tests
tools/                      fetch-sources, build-data, build, conformance, dev-server
```

## Why a custom XPath 2.0 engine?

The official EN 16931 and Peppol rules are written in XPath 2.0 with XSLT 2.0 functions. Browsers only provide XPath 1.0
(`document.evaluate`) and XSLT 1.0, and Saxon-JS is not open source. The workbench therefore contains its own
XPath 2.0 implementation covering everything those rule files use: all axes, general/value/node comparisons,
`for`/`some`/`every`/`if`, `castable as`/`cast as`/`instance of`, ranges, union/intersect/except, regex functions,
`xs:decimal` arithmetic with exact decimals (essential for BR-CO-* totals) and XSLT 2.0 `xsl:function` definitions
(`param`, `variable`, `sequence`, `choose`, `if`).

**Conformance** is measured with the official unit-test sets: `npm run conformance` executes every
`<test>` of the CEN (Invoice + CreditNote) and Peppol (core + DE, DK, GR, IT, NL, NO, SE, SK) suites and compares
each expected `success` / `error` / `warning` with the engine's result. Current result: **1,899 of 1,899 assertions (100 %)**.

## Validation layers

1. **XML** – well-formedness (DOMParser), error line/column.
2. **UBL-XSD** – the browser cannot run XML Schema, so `structure.js` checks the content models extracted from the
   OASIS XSD: unknown elements, sequence order, min/max occurrence, required attributes on amounts/binaries, and the
   lexical form of the UDT types (Amount, Quantity, Measure, Numeric, Percent, Date, Time, Indicator). XSD facets of
   other types and the contents of `ext:UBLExtensions` are not checked.
3. **Schematron** – each enabled rule set is compiled once and run; results carry rule id, flag, message with
   `value-of` expansion, location XPath and source line. The Peppol rule set is applied only to documents whose
   `cbc:CustomizationID` claims Peppol (switchable in Settings).

## Offline guarantee

* The build inlines all JavaScript, CSS and data into one HTML file; there are no `src`/`href` references except an
  inline `data:` favicon.
* A `Content-Security-Policy` (`default-src 'none'; connect-src 'none'; …`) makes the browser refuse any network
  request, so a regression cannot silently go online.
* `tools/build.mjs` aborts if a remote `src`/`href` appears in the output.
* Verified in headless Chrome with DNS and proxy disabled, and with the page's `performance` resource list (0 entries).

## Build pipeline

```
npm run fetch-sources   # official artefacts → vendor/, schematron/, schemas/, samples/   (network, dev only)
npm run build-data      # XSD + CEN code lists → data/*.json
npm run conformance     # official unit tests → data/conformance.json
npm test                # unit tests
npm run build           # → dist/e-invoicing-workbench.html (single file)
```
