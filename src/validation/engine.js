// Validation pipeline:
//   1. XML well-formedness           (layer XML)
//   2. Schema structure / datatypes  (layer UBL-XSD from the OASIS UBL 2.1 schemas,
//                                     or CII-XSD from the UN/CEFACT CII D16B schemas)
//   3. Schematron rule sets          (EN 16931 CEN rules, Peppol BIS rules, user rules);
//      a rule set with a `syntax` ('UBL' | 'CII') only runs on documents of that syntax.
import { parseXml, XmlParseError, detectDocumentType, unwrapSbdh, lineOf } from '../core/xml.js';
import { validateStructure, validateCiiStructure } from './structure.js';
import { compileSchematron, runSchematron, ruleCatalogue } from '../schematron/schematron.js';

export class RuleSetRegistry {
  constructor() { this.sets = new Map(); }
  /**
   * @param {{id, name, description?, text, builtin?, syntax?: 'UBL'|'CII',
   *   appliesTo?: (customization: string, doc: Document) => (string|null|boolean)}} def
   *   appliesTo returns null/true when the set applies to the document, otherwise false or the reason it is skipped.
   */
  add(def) {
    this.sets.set(def.id, { enabled: true, ...def, compiled: null, compileError: null });
    return this;
  }
  remove(id) { this.sets.delete(id); }
  list() { return Array.from(this.sets.values()); }
  get(id) { return this.sets.get(id); }
  compile(id) {
    const s = this.sets.get(id);
    if (!s) throw new Error(`Unknown rule set ${id}`);
    if (!s.compiled && !s.compileError) {
      try {
        s.compiled = compileSchematron(parseXml(s.text), { sourceName: s.name });
      } catch (e) { s.compileError = e.message; }
    }
    if (s.compileError) throw new Error(s.compileError);
    return s.compiled;
  }
  catalogue(id) {
    const s = this.sets.get(id);
    return ruleCatalogue(this.compile(id), s.name);
  }
}

/**
 * Validate an XML text.
 * @param {string} text
 * @param {{registry: RuleSetRegistry, structure?: object, ciiStructure?: object, ruleSets?: string[], autoSelect?: boolean}} opts
 *   structure: data/ubl-structure.json, ciiStructure: data/cii-structure.json
 */
export function validateXml(text, { registry, structure, ciiStructure, ruleSets, autoSelect = true } = {}) {
  const t0 = now();
  const report = {
    ok: false, documentType: null, issues: [], layers: [], counts: { fatal: 0, warning: 0, information: 0 },
    durationMs: 0, engineErrors: [], doc: null,
  };
  let doc;
  try {
    doc = parseXml(text);
  } catch (e) {
    const err = e instanceof XmlParseError ? e : new XmlParseError(e.message);
    report.issues.push({ layer: 'XML', id: 'XML-WELLFORMED', flag: 'fatal', message: err.message, line: err.line, location: '' });
    report.layers.push({ id: 'XML', name: 'XML well-formedness', status: 'failed', count: 1 });
    finish(report, t0);
    return report;
  }
  report.layers.push({ id: 'XML', name: 'XML well-formedness', status: 'passed', count: 0 });
  doc = unwrapSbdh(doc);
  report.doc = doc;
  report.documentType = detectDocumentType(doc);

  const syntax = report.documentType.syntax;
  if (syntax !== 'UBL' && syntax !== 'CII') {
    report.issues.push({ layer: 'XML', id: 'DOC-TYPE', flag: 'fatal', message: `Unsupported document: ${report.documentType.label}. The validator supports UBL 2.1 Invoice / CreditNote and UN/CEFACT CII.`, location: '/', line: 1 });
    finish(report, t0);
    return report;
  }

  if (syntax === 'UBL' && structure) {
    const s = validateStructure(doc, structure);
    report.issues.push(...s);
    report.layers.push({ id: 'UBL-XSD', name: 'UBL 2.1 schema structure (OASIS XSD)', status: s.some((x) => x.flag === 'fatal') ? 'failed' : 'passed', count: s.length });
  }
  if (syntax === 'CII' && ciiStructure) {
    const s = validateCiiStructure(doc, ciiStructure);
    report.issues.push(...s);
    report.layers.push({ id: 'CII-XSD', name: 'CII D16B schema structure (UN/CEFACT XSD)', status: s.some((x) => x.flag === 'fatal') ? 'failed' : 'passed', count: s.length });
  }

  const sets = (ruleSets || registry.list().filter((r) => r.enabled).map((r) => r.id)).map((id) => registry.get(id))
    .filter((set) => set && (!set.syntax || set.syntax === syntax));
  const customization = customizationOf(doc);
  for (const set of sets) {
    if (autoSelect && !ruleSets && set.appliesTo) {
      const r = set.appliesTo(customization, doc);
      if (r !== null && r !== undefined && r !== true) {
        const why = typeof r === 'string' ? r : `CustomizationID "${customization || '(none)'}" does not claim this specification`;
        report.layers.push({ id: set.id, name: set.name, status: 'skipped', count: 0, error: `skipped – ${why}` });
        continue;
      }
    }
    let compiled;
    try { compiled = registry.compile(set.id); } catch (e) {
      report.engineErrors.push({ set: set.name, message: e.message });
      report.layers.push({ id: set.id, name: set.name, status: 'error', count: 0, error: e.message });
      continue;
    }
    const r = runSchematron(compiled, doc);
    const issues = r.results.map((x) => ({
      layer: set.id, layerName: set.name, id: x.id, flag: x.flag, message: x.message, location: x.location, line: lineOf(x.node),
      test: x.test, context: x.context, node: x.node, engineError: !!x.engineError,
      terms: Array.from(new Set((x.message.match(/\b(BT|BG)-\d+[a-z]?\b/g) || []))),
    }));
    report.issues.push(...issues);
    report.engineErrors.push(...r.errors.map((e) => ({ set: set.name, ...e })));
    report.layers.push({ id: set.id, name: set.name, status: issues.some((x) => x.flag === 'fatal') ? 'failed' : 'passed', count: issues.length, fired: r.fired, ms: Math.round(r.durationMs), rules: compiled.checks.length });
  }
  finish(report, t0);
  return report;
}

/** Specification identifier (BT-24) of a UBL or CII document, or ''. */
export function customizationOf(doc) {
  const root = doc.documentElement;
  for (let c = root.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue;
    if (c.localName === 'CustomizationID') return (c.textContent || '').trim();
    if (c.localName === 'ExchangedDocumentContext') {
      for (let g = c.firstChild; g; g = g.nextSibling) {
        if (g.nodeType === 1 && g.localName === 'GuidelineSpecifiedDocumentContextParameter') {
          for (let i = g.firstChild; i; i = i.nextSibling) if (i.nodeType === 1 && i.localName === 'ID') return (i.textContent || '').trim();
        }
      }
      return '';
    }
  }
  return '';
}

function finish(report, t0) {
  for (const i of report.issues) report.counts[i.flag] = (report.counts[i.flag] || 0) + 1;
  report.ok = report.counts.fatal === 0;
  report.durationMs = Math.round(now() - t0);
  report.issues.sort((a, b) => sev(a.flag) - sev(b.flag) || (a.line || 0) - (b.line || 0));
}
const sev = (f) => (f === 'fatal' ? 0 : f === 'warning' ? 1 : 2);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Export a report as SVRL-like XML. */
export function reportToSvrl(report, fileName = '') {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', `<svrl:schematron-output xmlns:svrl="http://purl.oclc.org/dsdl/svrl" title="E-Invoicing Workbench validation report" phase="#ALL">`];
  lines.push(`  <svrl:text>File: ${esc(fileName)} — ${report.ok ? 'VALID' : 'INVALID'} — ${report.counts.fatal} fatal, ${report.counts.warning} warnings</svrl:text>`);
  for (const l of report.layers) lines.push(`  <svrl:active-pattern id="${esc(l.id)}" name="${esc(l.name)}"/>`);
  for (const i of report.issues) {
    lines.push(`  <svrl:failed-assert id="${esc(i.id)}" flag="${esc(i.flag)}" location="${esc(i.location)}"${i.test ? ` test="${esc(i.test)}"` : ''}>`);
    lines.push(`    <svrl:text>${esc(i.message)}</svrl:text>`);
    lines.push('  </svrl:failed-assert>');
  }
  lines.push('</svrl:schematron-output>');
  return lines.join('\n');
}

export function reportToCsv(report) {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [['Severity', 'Rule', 'Layer', 'Line', 'Location', 'Message'].join(',')];
  for (const i of report.issues) rows.push([i.flag, i.id, i.layerName || i.layer, i.line ?? '', i.location, i.message].map(q).join(','));
  return rows.join('\r\n');
}
