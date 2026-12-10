# Source attribution and licences

E-Invoicing Workbench is licensed under the **European Union Public Licence v1.2 (EUPL-1.2)** (see `LICENSE`).
EUPL-1.2 was chosen because the application embeds the EN 16931 validation artefacts, which are themselves EUPL-1.2.

All JavaScript code in `src/` and `tools/` is original work written for this project. No third-party
runtime library is included in the built application.

## Embedded data and artefacts

| Artefact | Source | Licence / terms | Use in this project |
|---|---|---|---|
| EN 16931 validation artefacts – `CEN-EN16931-UBL.sch` (v1.3.x), unit tests, UBL examples (`samples/ubl-tc434-*.xml`) | CEN/TC 434 via ConnectingEurope/eInvoicing-EN16931 (https://github.com/ConnectingEurope/eInvoicing-EN16931); the `.sch` copy is taken from OpenPEPPOL/peppol-bis-invoice-3 `rules/sch/` | EUPL-1.2 (licence notice preserved in the file header). Business terms reproduced with permission from CEN as stated in the artefacts. | Embedded unmodified; executed by the built-in Schematron engine; code values extracted into `data/codelists-cen.json`; unit tests used for conformance testing. |
| OASIS UBL 2.1 XML Schemas (`schemas/*.xsd`) | OASIS UBL TC, https://docs.oasis-open.org/ubl/os-UBL-2.1/ | Copyright © OASIS Open 2013. OASIS IPR Policy permits copying and distribution of specifications and schemas, with the copyright notice retained. | Element order, cardinality, data types and definitions extracted into `data/ubl-structure.json`. Original files kept in `schemas/` with their notices. |
| Peppol BIS Billing 3.0 rules – `PEPPOL-EN16931-UBL.sch`, unit tests | OpenPeppol AISBL, https://github.com/OpenPEPPOL/peppol-bis-invoice-3 | © OpenPeppol AISBL. The BIS introduction states that the BIS may not be modified or redistributed without OpenPeppol's prior consent. No open-source licence is declared in the repository. | **Not stored in this repository.** `npm run fetch-sources` downloads it to the developer's machine; `npm run build` embeds it unmodified, with its copyright notice, in the built HTML. The release file published on GitHub includes it. Use `npm run build -- --no-peppol` for a build without it. Users can also import any `.sch` at runtime (Settings). |
| Country / currency names | The browser's built-in `Intl.DisplayNames` (CLDR) | – | Displayed at runtime; nothing is embedded. |
| Code list labels (UNTDID 1001/4461/5189/5305/7161/7143/2005/4451, CEF EAS & VATEX, ISO 6523 ICD, UN/ECE Rec 20) | Public UN/CEFACT, ISO and CEF code lists | Public reference data | Short names written for this tool in `src/data/codelists.js`; the set of valid codes comes from the EN 16931 artefacts. |
| EN 16931 semantic model (BT/BG ids, names, cardinalities, UBL binding) | EN 16931-1 / CEN/TS 16931-3-2 | Identifiers and names are facts of the standard | Re-keyed in `src/data/en16931.js` with short descriptions written for this tool. The standard's text is not reproduced. |

## Open-source projects studied (no code copied)

| Project | Licence | What was learnt |
|---|---|---|
| phax/phive-rules – https://github.com/phax/phive-rules | Apache-2.0 (per-module notices; GitHub reports NOASSERTION) | How rule sets are versioned and grouped per jurisdiction; confirmed which Peppol/EN 16931 artefacts are authoritative. |
| phax/ph-ubl – https://github.com/phax/ph-ubl | Apache-2.0 | UBL 2.1 data model coverage and namespace handling. |
| itplr-kosit/validator – https://github.com/itplr-kosit/validator | Apache-2.0 | Layered validation (schema → Schematron), report structure and severity handling (informed the layer view and SVRL export). |
| ZUGFeRD/mustangproject – https://github.com/ZUGFeRD/mustangproject | Apache-2.0 | Invoice generation and calculation of totals (informed `src/invoice/calc.js` design). |
| Appky/einvoice – https://github.com/Appky/einvoice | MIT | Browser-side, zero-dependency e-invoice processing. This project instead executes the official Schematron files directly through its own XPath 2.0 engine. |

Development-only tools (not part of the built application): `esbuild` (MIT) for bundling and `@xmldom/xmldom` (MIT) as a DOM in the Node.js test suite.
