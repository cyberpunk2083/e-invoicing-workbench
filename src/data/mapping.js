// Links between XML paths, EN 16931 business terms and Schematron rules.
import { flattenModel } from './en16931.js';

const cache = new Map();
const strip = (p) => p.replace(/\[[^\]]*\]/g, '').replace(/\/@/g, '/@');

/** Map of generic path (no predicates/indices) → [terms] */
export function termIndex(docType = 'Invoice') {
  if (cache.has(docType)) return cache.get(docType);
  const m = new Map();
  for (const t of flattenModel(docType)) {
    const p = strip(t.absPath);
    if (!m.has(p)) m.set(p, []);
    m.get(p).push(t);
  }
  cache.set(docType, m);
  return m;
}

/** Terms bound to a concrete node path like /Invoice/cac:InvoiceLine[2]/cbc:ID */
export function termsForPath(path, docType) {
  return termIndex(docType).get(strip(path)) || [];
}

/** Rules (from rule catalogues) whose message mentions a term id. */
export function rulesForTerm(catalogues, termId) {
  const re = new RegExp(`\\b${termId}\\b`);
  return catalogues.filter((r) => re.test(r.message));
}

/** Rules whose context or test mentions the element's local name (heuristic). */
export function rulesForElement(catalogues, prefixedName) {
  const re = new RegExp(`${prefixedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`);
  return catalogues.filter((r) => re.test(r.context) || re.test(r.test));
}
