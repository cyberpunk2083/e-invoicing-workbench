# E-Invoicing Workbench

[![CI](https://github.com/cyberpunk2083/e-invoicing-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/cyberpunk2083/e-invoicing-workbench/actions/workflows/ci.yml)

An offline, single-file workbench for e-invoicing consultants, developers and EDI specialists working with
**UBL 2.1**, **UN/CEFACT CII**, **EN 16931** and **Peppol BIS Billing 3.0**, with the national rules of
**Germany (XRechnung)**, **the Netherlands (SI-UBL 2.0 / NLCIUS)** and **France (CTC e-invoicing reform, BR-FR)**.

* **Use it online:** https://cyberpunk2083.github.io/e-invoicing-workbench/ (the page still runs entirely in your browser)
* **Use it offline:** download `e-invoicing-workbench.html` from the [latest release](https://github.com/cyberpunk2083/e-invoicing-workbench/releases/latest) and open it in any modern browser.

There's nothing to install, no backend and no network access. Invoices never leave your machine.

## What it does

| Module | Purpose |
|---|---|
| **Dashboard** | Current document status, top findings, embedded rule sets, quick start with samples |
| **Invoice Viewer** | Human-readable rendering of UBL Invoice / CreditNote and CII invoices: header, references, parties, lines, allowances/charges, VAT breakdown, totals, payment, attachments (downloadable), an arithmetic recalculation check, and a print / save-as-PDF layout |
| **Invoice Validator** | Layered validation (XML → UBL 2.1 or CII D16B schema structure → EN 16931 CEN rules → Peppol BIS rules → national rules); filterable findings with line numbers, XPath, business terms and fix hints; SVRL, CSV, HTML and text export |
| **Batch Validation** | Validate many invoices at once: several files, a whole folder or ZIP archives. Summary per file, most frequent findings, summary and findings CSV export |
| **Invoice Generator** | Form-based creation of Peppol BIS 3 / EN 16931 / XRechnung-style UBL with automatic line, VAT and total calculation, live XML preview and validation. Also converts a loaded CII invoice to UBL |
| **XML Explorer** | Expandable tree for any XML, element details (definition, EN 16931 term, related rules, findings), search, and an XPath 2.0 console |
| **XML Comparison** | Structural diff (with ignore-whitespace, ignore-order and ignore-path options) plus a side-by-side line diff |
| **Schematron Workbench** | Write, compile and run ISO Schematron (XPath 2.0 / XSLT 2.0 functions) against any document; coverage view; use as an extra validation rule set |
| **Rule Explorer** | All 2,755 embedded rules (CEN, Peppol, XRechnung, NLCIUS and France CTC, for UBL and CII), searchable by id, message or XPath, with pretty-printed tests, linked business terms and "test on current document" |
| **UBL Reference** | The UBL 2.1 Invoice/CreditNote content model from the OASIS XSD with definitions and cardinalities |
| **Mapping Explorer** | EN 16931 BT/BG ↔ UBL XPath ↔ business rules ↔ values in the current document; CSV export |
| **Code Lists** | UNTDID 1001/4461/5189/5305/7161/7143/4451/2005, CEF EAS & VATEX, ISO 6523 ICD, ISO 3166, ISO 4217, UN/ECE Rec 20, with "used in this document" highlighting |
| **VAT Calculator** | EN 16931 calculation model with step-by-step rounding, and recalculation of the loaded invoice |
| **Settings** | Light/dark theme, rule-set management, import of your own `.sch` files, local data controls, licences |

Drag and drop an XML file anywhere, or paste XML with Ctrl+V. Dropping several files or a ZIP archive opens Batch Validation.

## Validation accuracy

The official rule files are executed **as published**. They are not re-implemented by hand. The application contains its own
XPath 2.0 / Schematron engine written in JavaScript, because browsers only support XPath 1.0. Its accuracy is measured
in two ways.

**1. The official unit-test suites** shipped with the rules (`npm run conformance`):

| Suite | Checks | Result |
|---|---|---|
| CEN EN 16931 UBL – Invoice | 917 | ✔ 100 % |
| CEN EN 16931 UBL – CreditNote | 216 | ✔ 100 % |
| CEN EN 16931 CII | 9 | ✔ 100 % |
| Peppol BIS 3 UBL – core | 369 | ✔ 100 % |
| Peppol BIS 3 UBL – national rules DE, DK, GR, IT, NL, NO, SE, SK | 397 | ✔ 100 % |
| Peppol BIS 3 CII – core | 164 | ✔ 100 % |
| Peppol BIS 3 CII – national rules DK, IT, NL, NO, SE | 196 | ✔ 100 % |
| XRechnung rules – KoSIT XML-Mutate tests (UBL Invoice / CreditNote / CII) | 657 / 477 / 656 | ✔ 100 % |
| XRechnung test suite – all business cases must be valid (UBL / CII) | 45 / 41 | ✔ 100 % |
| France CTC – FNFE-MPE examples must be valid (UBL / CII / Factur-X) | 13 / 13 / 15 | ✔ 100 % |
| **Total** | **4,185** | **✔ 100 %** |

**2. Differential testing against the reference XSLT processor** (`tools/differential.mjs`): the official, pre-compiled
XSLT of each rule set is run with SaxonJS and compared with this engine on the official examples and thousands of randomly
mutated variants of them (removed, duplicated and changed elements and attributes). Where Saxon stops with an XPath
error, the engine must stop too. Results of the 1.2.0 run:

| Rule set | Documents | Failed assertions reported by the official XSLT | Identical results |
|---|---|---|---|
| EN 16931 UBL | 3,311 | 4,091 (132 different rules) | ✔ 3,311 (100 %) |
| EN 16931 CII | 3,612 | 5,176 (143 different rules) | ✔ 3,610 – the other 2 only differ in CII-SR-039/040, see note |
| XRechnung UBL | 2,745 | 2,385 (56 different rules) | ✔ 2,745 (100 %) |
| XRechnung CII | 2,501 | 2,473 (52 different rules) | ✔ 2,501 (100 %) |
| NLCIUS UBL | 3,311 | 13,977 (26 different rules) | ✔ 3,311 (100 %) |
| NLCIUS CII | 3,612 | 20,812 (24 different rules) | ✔ 3,612 (100 %) |
| France CTC UBL | 2,613 | 1,718 (69 different rules) | ✔ 2,613 (100 %) |
| France CTC CII / Factur-X | 2,828 | 1,852 (77 different rules) | ✔ 2,828 (100 %) |

Note: the official CII XSLT is generated from the CEN repository's copy of the CII rules, while the workbench embeds the
Peppol copy. In the CEN copy two rules share one context, so CII-SR-039 / CII-SR-040 (warnings about several line notes)
can never fire; the Peppol copy merges them, so they do.

All 11 official EN 16931 UBL examples and all 12 CII examples validate without errors against the schema structure
check and the CEN rules.

## Quick start (development)

Requirements: Node.js 22+ (development only).

```bash
npm install
npm run fetch-sources   # downloads the official CEN, Peppol, XRechnung, NLCIUS, FNFE-MPE, OASIS and UN/CEFACT artefacts (pinned in sources.json)
npm run build-data      # extracts UBL and CII structure and code lists
npm test                # unit tests
npm run conformance     # official test suites (4,185 checks)
npm run build           # dist/e-invoicing-workbench.html
npm run smoke           # opens the built file in headless Chrome (offline) and renders every view with every sample
npm run check-updates   # are there newer official rule versions?
```

`npm run build -- --no-peppol` builds without the Peppol rule files. `npm run dev` serves `dist/` on
http://127.0.0.1:5178 for testing. You can also open the HTML file directly.

### Automation (GitHub Actions)

* **CI** (`.github/workflows/ci.yml`): on every push and pull request, downloads the pinned artefacts, checks the generated
  data is current, runs the unit tests and the official conformance suites, builds the HTML file and smoke-tests it in
  headless Chrome with networking disabled.
* **Release** (`.github/workflows/release.yml`): pushing a tag such as `v1.1.0` (matching `package.json`) builds and tests
  the app, creates the GitHub Release with the HTML file attached and deploys it to GitHub Pages.
* **Rule update check** (`.github/workflows/update-check.yml`): every Monday, compares the pinned rule files with the
  latest upstream versions and opens an issue labelled `rule-update` when there is something new.
* **Code scanning**: GitHub CodeQL (default setup) analyses the JavaScript and the workflows on every push and weekly;
  findings appear under *Security → Code scanning*.
* **Dependabot** (`.github/dependabot.yml`): security alerts and fixes for the build tools, plus a grouped monthly
  update proposal for npm packages and GitHub Actions. CI tests each proposal before anything is merged.

### Upgrading the official rules

1. `npm run check-updates` (or the weekly issue) shows what changed upstream.
2. Change `commit` and `version` for that repository in `sources.json`. For XRechnung, also change the `asset` download URL (the release ZIP).
3. Run `npm run fetch-sources && npm run build-data && npm run conformance && npm test && npm run build`.
4. Optionally run the differential test (see the header of `tools/differential.mjs`), then commit, bump the version and tag a release.

## National rules

| Country | Rules | Version | Licence | Runs when |
|---|---|---|---|---|
| Germany | XRechnung 3.0 (KoSIT): BR-DE, BR-DEX (extension), BR-TMP and the Peppol rules XRechnung adopts | XRechnung Schematron 2.6.0 | Apache-2.0 | BT-24 claims XRechnung (`urn:xeinkauf.de:kosit:xrechnung_3.0`, also the extension) |
| Netherlands | SI-UBL 2.0 / NLCIUS (Dutch Peppol Authority): BR-NL | SI-UBL 2.0.3.13 / NLCIUS-CII 1.0.3.13 (release 2026-05-21) | MIT | BT-24 claims NLCIUS (`urn:fdc:nen.nl:nlcius:v1.0`) |
| France | E-invoicing reform (FNFE-MPE, XP Z12-012 "Flux 2"): BR-FR | 1.4.0.04, "fatal" mode | Apache-2.0 / EUPL | Seller and buyer are both in France, or BT-24 claims a French CTC profile |

The EN 16931 (CEN) rules always run as well. The Dutch and French packages bundle their own copy of the CEN rules; those
copies are left out because the CEN rule set already runs. Settings can switch the "runs when" selection off, to run
every rule set on every invoice. The Peppol BIS rules include their own national checks (DE, DK, GR, IT, NL, NO, SE, SK),
as before.

## Offline and privacy

* Everything (code, styles, rules, schemas data, code lists, samples) is inlined into one HTML file.
* A strict Content-Security-Policy (`default-src 'none'; connect-src 'none'`) blocks any network request. There are no CDNs,
  remote fonts, analytics or telemetry.
* Verified with networking disabled (headless Chrome, DNS and proxy blocked).
* Only your preferences, imported rule sets and the generator draft are stored, in the browser's localStorage. Keeping the
  last document is opt-in; keeping the generator draft can be turned off in Settings (which also deletes it).
* Files that declare XML entities in a DOCTYPE are refused. Invoices never need them, and they're how "XML bomb" and
  external-entity attacks work.

## Scope and limitations

* Viewing and validation cover **UBL 2.1 Invoice / CreditNote** and **UN/CEFACT CII D16B** (Peppol BIS 3, EN 16931,
  CIUS based on them). The generator produces UBL. SBDH envelopes are unwrapped automatically.
* The schema layers check element names, order, cardinality, attributes (CII) and the core data types derived from the
  OASIS UBL and UN/CEFACT CII schemas. They aren't full XML Schema validators: facets of other types and
  `ext:UBLExtensions` content aren't checked. Code values are checked by the EN 16931 rules (BR-CL-*).
* The Mapping Explorer and the element definitions in the XML Explorer use the UBL binding only.
* ZIP archives in Batch Validation: standard "stored" and "deflate" entries; encrypted and ZIP64 archives aren't supported.
* User-supplied Schematron may use XPath 2.0 / XSLT 2.0 features outside the implemented subset. Such rules are
  reported as "not compiled" instead of being silently skipped.
* National rules: the Dutch g-account extension, the French EXTENDED-CTC-FR extension rules (only BR-FR runs; the
  CEN rules run unmodified), Factur-X profile rules (MINIMUM, BASIC WL), French Flux 10 e-reporting and CDAR status
  messages aren't included. The Dutch rules are the version in force; the next release (adding warnings BR-NL-36 to
  BR-NL-39 from February 2027) is flagged by the update check once it's published as final.
* EDIFACT and ANSI X12 aren't supported yet.

## Licence and sources

EUPL-1.2. See [`LICENSE`](LICENSE) and [`documentation/ATTRIBUTION.md`](documentation/ATTRIBUTION.md) for the embedded
CEN (EUPL-1.2), OASIS, UN/CEFACT, OpenPeppol, KoSIT (Apache-2.0), Dutch Peppol Authority (MIT) and FNFE-MPE artefacts, and
the open-source projects studied. The national licence texts are in [`documentation/licenses/`](documentation/licenses/).
The OpenPeppol rule files aren't stored in this repository. They're downloaded by `npm run fetch-sources`. The release HTML and
the GitHub Pages site embed them unmodified, with the OpenPeppol copyright notice.

Changes per version: [`CHANGELOG.md`](CHANGELOG.md).

Architecture and engine design: [`documentation/ARCHITECTURE.md`](documentation/ARCHITECTURE.md).
