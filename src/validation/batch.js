// Batch validation: validates many documents one after another and produces a
// compact summary per file (no DOM kept), plus CSV exports.
import { validateXml } from './engine.js';
import { parseInvoice } from '../invoice/parser.js';
import { parseCiiInvoice } from '../invoice/cii-parser.js';
import { isZip, listZip } from '../core/zip.js';

const decoder = new TextDecoder('utf-8');

/** Expand File/Blob-like inputs ({name, bytes}) into XML documents, unpacking ZIP archives. */
export async function expandInputs(inputs) {
  const out = [];
  for (const f of inputs) {
    const bytes = f.bytes;
    if (isZip(bytes)) {
      let entries;
      try { entries = listZip(bytes); } catch (e) { out.push({ name: f.name, error: e.message }); continue; }
      for (const e of entries.filter((x) => /\.xml$/i.test(x.name))) {
        try { out.push({ name: `${f.name}/${e.name}`, text: decoder.decode(await e.read()) }); } catch (err) { out.push({ name: `${f.name}/${e.name}`, error: err.message }); }
      }
    } else {
      out.push({ name: f.name, text: decoder.decode(bytes) });
    }
  }
  return out;
}

/** Validate one document and return a summary row. */
export function validateOne(doc, opts) {
  const row = { name: doc.name, size: doc.text ? doc.text.length : 0, status: 'error', type: '', customization: '', id: '', seller: '', buyer: '', payable: '', currency: '', counts: { fatal: 0, warning: 0, information: 0 }, issues: [], ms: 0, note: '' };
  if (doc.error) { row.note = doc.error; return row; }
  const r = validateXml(doc.text, opts);
  row.ms = r.durationMs;
  row.counts = { ...r.counts };
  row.issues = r.issues.map(({ layer, layerName, id, flag, message, line, location }) => ({ layer: layerName || layer, id, flag, message, line, location }));
  row.type = r.documentType ? r.documentType.label : 'Not well-formed XML';
  if (!r.doc) { row.status = 'malformed'; return row; }
  const syntax = r.documentType.syntax;
  if (syntax !== 'UBL' && syntax !== 'CII') { row.status = 'unsupported'; return row; }
  try {
    const inv = syntax === 'CII' ? parseCiiInvoice(r.doc) : parseInvoice(r.doc);
    Object.assign(row, { customization: inv.customizationId, id: inv.id, seller: inv.seller?.name || '', buyer: inv.buyer?.name || '', payable: inv.totals.payable, currency: inv.currency });
  } catch { /* summary fields stay empty */ }
  row.skipped = r.layers.filter((l) => l.status === 'skipped').map((l) => l.name);
  row.status = r.ok ? 'valid' : 'invalid';
  return row;
}

/** Most frequent rules over all rows: [{id, flag, files, occurrences, message}] */
export function ruleStats(rows) {
  const m = new Map();
  for (const r of rows) {
    const seen = new Set();
    for (const i of r.issues) {
      const k = `${i.id}|${i.flag}`;
      const e = m.get(k) || { id: i.id, flag: i.flag, files: 0, occurrences: 0, message: i.message };
      e.occurrences++;
      if (!seen.has(k)) { e.files++; seen.add(k); }
      m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => b.files - a.files || b.occurrences - a.occurrences);
}

const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
export function summaryCsv(rows) {
  const out = [['File', 'Status', 'Document type', 'Specification (BT-24)', 'Invoice number', 'Seller', 'Buyer', 'Amount due', 'Currency', 'Errors', 'Warnings', 'Rules failed', 'Note'].join(',')];
  for (const r of rows) {
    const ids = [...new Set(r.issues.filter((i) => i.flag === 'fatal').map((i) => i.id))].join(' ');
    out.push([r.name, r.status, r.type, r.customization, r.id, r.seller, r.buyer, r.payable, r.currency, r.counts.fatal, r.counts.warning, ids, r.note].map(q).join(','));
  }
  return out.join('\r\n');
}
export function findingsCsv(rows) {
  const out = [['File', 'Severity', 'Rule', 'Layer', 'Line', 'Location', 'Message'].join(',')];
  for (const r of rows) for (const i of r.issues) out.push([r.name, i.flag, i.id, i.layer, i.line ?? '', i.location, i.message].map(q).join(','));
  return out.join('\r\n');
}
