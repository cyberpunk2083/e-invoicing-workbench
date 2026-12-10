# Architecture

```
index.html                  HTML shell + Content-Security-Policy (template for the build)
src/
  main.js                   entry: embeds data, registers rule sets and views
  core/
    decimal.js              BigInt decimal arithmetic (exact xs:decimal semantics, rounding)
    xml.js                  parsing with line numbers, paths, pretty print, SBDH unwrapping
    zip.js                  minimal ZIP reader (stored + deflate via DecompressionStream)
  xpath2/
    parser.js               XPath 2.0 lexer + recursive-descent parser → AST
    evaluator.js            AST → closures; paths/axes, comparisons, for/some/every, casts
    functions.js            ~80 F&O functions (strings, regex, numerics, sequences, dates)
    types.js                data model: untypedAtomic, xs:string/decimal/integer/double/date
  schematron/
    schematron.js           ISO Schematron compiler/runner; interprets xsl:function bodies
  validation/
    structure.js            UBL 2.1 and CII D16B content-model + datatype checks (from the XSDs)
    engine.js               pipeline (XML → UBL-XSD / CII-XSD → rule sets), SVRL/CSV export
    batch.js                batch validation (files, ZIP archives), rule statistics, CSV exports
    explain.js              remediation hints for common rule failures
  invoice/
    parser.js               UBL → business model (EN 16931 terms)
    cii-parser.js           CII → the same business model (EN 16931-3-3 binding)
    calc.js                 EN 16931 calculation model (lines, allowances, VAT breakdown)
    generator.js            form model → Peppol BIS 3 UBL (XSD element order enforced)
  compare/diff.js           structural XML diff + LCS line diff
  data/                     EN 16931 model, code-list names, path↔term↔rule mapping
  ui/                       shell (app.js), components (dom.js, xmlview.js), 14 views
data/                       generated JSON (UBL and CII structure, code lists, conformance result)
schemas/                    OASIS UBL 2.1 XSD; schemas/cii/ UN/CEFACT CII D16B XSD
schematron/cen|peppol/      official Schematron rule files (UBL and CII)
samples/                    official EN 16931 example documents (UBL; samples/cii/ CII)
sources.json                upstream repositories and the exact commits used (pinned)
tests/                      node:test unit tests
tools/                      fetch-sources, build-data, build, conformance, differential, smoke,
                            check-updates, dev-server
.github/workflows/          CI, release + GitHub Pages, weekly rule update check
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
each expected `success` / `error` / `warning` with the engine's result. Current result: **2,268 of 2,268 assertions (100 %)**,
including the CII suites.

**Differential testing** (`tools/differential.mjs`) complements this: it runs the official pre-compiled EN 16931 XSLT
with SaxonJS (the reference processor, installed separately) and this engine on the official examples plus hundreds of
randomly mutated variants per example, and compares the failed assertions (rule id and flag, with multiplicity).
Where Saxon stops with an XPath dynamic error (for example a non-numeric amount), the engine must report an evaluation
error too. Results with the CEN rule files the XSLT was generated from: CII 7,224 of 7,224 and UBL 3,311 of 3,311
documents identical.

The embedded CII rule file comes from the Peppol repository. It differs from the CEN-repository copy in one place: the
CEN copy has two rules with the same context, so the second rule (CII-SR-039 / CII-SR-040, warnings about several line
notes) can never fire there. The Peppol copy merges them, so these warnings do fire.

Two XPath 2.0 / XSLT 2.0 details matter for agreement with Saxon and are implemented accordingly:

* comparing or calculating with an untyped value that isn't a number raises FORG0001 (instead of silently being false);
* an error while matching a rule context (an XSLT match pattern) means "this node doesn't match" (XSLT 2.0 §5.5.3).

## Validation layers

1. **XML** – well-formedness (DOMParser), error line/column.
2. **UBL-XSD / CII-XSD** – the browser cannot run XML Schema, so `structure.js` checks the content models extracted
   from the schemas. UBL: unknown elements, sequence order, min/max occurrence, required attributes on amounts/binaries,
   and the lexical form of the UDT types (Amount, Quantity, Measure, Numeric, Percent, Date, Time, Indicator). CII:
   sequences and choices, min/max occurrence, unknown elements and attributes, fixed attribute values (e.g.
   `listID="1001"`), and decimal / boolean / date / base64 values. XSD facets of other types and the contents of
   `ext:UBLExtensions` are not checked.
3. **Schematron** – each enabled rule set is compiled once and run; results carry rule id, flag, message with
   `value-of` expansion, location XPath and source line. Each embedded rule set declares its syntax (UBL or CII) and only runs
   on documents of that syntax. The Peppol rule sets are applied only to documents whose specification identifier
   (BT-24: `cbc:CustomizationID` / `ram:GuidelineSpecifiedDocumentContextParameter/ram:ID`) claims Peppol
   (switchable in Settings).

## Offline guarantee

* The build inlines all JavaScript, CSS and data into one HTML file; there are no `src`/`href` references except an
  inline `data:` favicon.
* A `Content-Security-Policy` (`default-src 'none'; connect-src 'none'; …`) makes the browser refuse any network
  request, so a regression cannot silently go online.
* `tools/build.mjs` aborts if a remote `src`/`href` appears in the output.
* Verified in headless Chrome with DNS and proxy disabled, and with the page's `performance` resource list (0 entries).

## Build pipeline

```
npm run fetch-sources   # pinned official artefacts (sources.json) → vendor/, schematron/, schemas/, samples/   (network, dev only)
npm run build-data      # UBL + CII XSD, CEN code lists → data/*.json
npm run conformance     # official unit tests → data/conformance.json
npm test                # unit tests
npm run build           # → dist/e-invoicing-workbench.html (single file)
```
