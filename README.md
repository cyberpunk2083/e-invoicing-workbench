# E-Invoicing Workbench

An offline, single-file workbench for e-invoicing consultants, developers and EDI specialists working with
**UBL 2.1**, **EN 16931** and **Peppol BIS Billing 3.0**.

Download `e-invoicing-workbench.html` from the [latest release](https://github.com/cyberpunk2083/e-invoicing-workbench/releases/latest) and open it in any modern browser. There's nothing to install, no backend and no network access.
Invoices never leave your machine.

## What it does

| Module | Purpose |
|---|---|
| **Dashboard** | Current document status, top findings, embedded rule sets, quick start with samples |
| **Invoice Viewer** | Human-readable rendering of UBL Invoice / CreditNote: header, references, parties, lines, allowances/charges, VAT breakdown, totals, payment, attachments (downloadable), plus an arithmetic recalculation check |
| **Invoice Validator** | Layered validation (XML → UBL 2.1 structure → EN 16931 CEN rules → Peppol BIS rules); filterable findings with line numbers, XPath, business terms and fix hints; SVRL, CSV, HTML and text export |
| **Invoice Generator** | Form-based creation of Peppol BIS 3 / EN 16931 / XRechnung-style UBL with automatic line, VAT and total calculation, live XML preview and validation |
| **XML Explorer** | Expandable tree for any XML, element details (definition, EN 16931 term, related rules, findings), search, and an XPath 2.0 console |
| **XML Comparison** | Structural diff (with ignore-whitespace, ignore-order and ignore-path options) plus a side-by-side line diff |
| **Schematron Workbench** | Write, compile and run ISO Schematron (XPath 2.0 / XSLT 2.0 functions) against any document; coverage view; use as an extra validation rule set |
| **Peppol Rule Explorer** | All 1,276 embedded rules (CEN + Peppol + national), searchable by id, message or XPath, with pretty-printed tests, linked business terms and "test on current document" |
| **UBL Reference** | The UBL 2.1 Invoice/CreditNote content model from the OASIS XSD with definitions and cardinalities |
| **Mapping Explorer** | EN 16931 BT/BG ↔ UBL XPath ↔ business rules ↔ values in the current document; CSV export |
| **Code Lists** | UNTDID 1001/4461/5189/5305/7161/7143/4451/2005, CEF EAS & VATEX, ISO 6523 ICD, ISO 3166, ISO 4217, UN/ECE Rec 20, with "used in this document" highlighting |
| **VAT Calculator** | EN 16931 calculation model with step-by-step rounding, and recalculation of the loaded invoice |
| **Settings** | Light/dark theme, rule-set management, import of your own `.sch` files, local data controls, licences |

Drag and drop an XML file anywhere, or paste XML with Ctrl+V.

## Validation accuracy

The official rule files are executed **as published**. They are not re-implemented by hand. The application contains its own
XPath 2.0 / Schematron engine written in JavaScript, because browsers only support XPath 1.0. Its accuracy is measured
against the official unit-test suites shipped with the rules:

| Suite | Assertions | Result |
|---|---|---|
| CEN EN 16931 UBL – Invoice | 917 | ✔ 100 % |
| CEN EN 16931 UBL – CreditNote | 216 | ✔ 100 % |
| Peppol BIS 3 – core | 369 | ✔ 100 % |
| Peppol BIS 3 – national rules DE, DK, GR, IT, NL, NO, SE, SK | 397 | ✔ 100 % |
| **Total** | **1,899** | **✔ 100 %** |

All 11 official EN 16931 UBL examples validate without errors against the structure check and the CEN rules.
Run `npm run conformance` to reproduce.

## Quick start (development)

Requirements: Node.js 18+ (development only).

```bash
npm install
npm run fetch-sources   # downloads the official CEN, Peppol and OASIS artefacts
npm run build-data      # extracts UBL structure and code lists
npm test                # unit tests
npm run conformance     # official unit-test suites (1,899 assertions)
npm run build           # dist/e-invoicing-workbench.html
```

`npm run build -- --no-peppol` builds without the Peppol rule file. `npm run dev` serves `dist/` on
http://127.0.0.1:5178 for testing. You can also open the HTML file directly.

## Offline and privacy

* Everything (code, styles, rules, schemas data, code lists, samples) is inlined into one HTML file.
* A strict Content-Security-Policy (`default-src 'none'; connect-src 'none'`) blocks any network request. There are no CDNs,
  remote fonts, analytics or telemetry.
* Verified with networking disabled (headless Chrome, DNS and proxy blocked).
* Only your preferences, imported rule sets and the generator draft are stored, in the browser's localStorage. Keeping the last document is opt-in.

## Scope and limitations

* Viewing, generation and validation target **UBL 2.1 Invoice and CreditNote** (Peppol BIS 3, EN 16931, CIUS based on them).
  UN/CEFACT CII and SBDH are detected; SBDH envelopes are unwrapped automatically. CII validation isn't included yet.
* The UBL schema layer checks element names, order, cardinality and the core data types derived from the OASIS XSD.
  It is not a full XML Schema validator: facets of other types and `ext:UBLExtensions` content aren't checked.
* User-supplied Schematron may use XPath 2.0 / XSLT 2.0 features outside the implemented subset. Such rules are
  reported as "not compiled" instead of being silently skipped.
* EDIFACT and ANSI X12 aren't supported yet.

## Licence and sources

EUPL-1.2. See [`LICENSE`](LICENSE) and [`documentation/ATTRIBUTION.md`](documentation/ATTRIBUTION.md) for the embedded
CEN (EUPL-1.2), OASIS and OpenPeppol artefacts and the open-source projects studied.
The OpenPeppol rule file isn't stored in this repository. It's downloaded by `npm run fetch-sources`. The release HTML embeds it unmodified, with its OpenPeppol copyright notice.

Architecture and engine design: [`documentation/ARCHITECTURE.md`](documentation/ARCHITECTURE.md).
