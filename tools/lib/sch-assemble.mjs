// Assembles a Schematron file that is split over several files with <include href="…"/>
// into one standalone file (ISO Schematron include semantics: the include element is
// replaced by the referenced element; a referenced <schema> contributes its children).
// Includes whose href matches `exclude` are dropped – used to leave out the copies of the
// CEN EN 16931 rules that national rule packages bundle, because the workbench already
// runs the CEN rules as their own rule set.
import fs from 'node:fs';
import path from 'node:path';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const SCH = 'http://purl.oclc.org/dsdl/schematron';
const parse = (file) => new DOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(`${file}: ${msg}`); } })
  .parseFromString(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), 'application/xml');

/**
 * @param {string} file   main Schematron file
 * @param {{exclude?: RegExp, header?: string, replace?: Record<string,string>}} opts
 * @returns {{xml: string, included: string[], excluded: string[]}}
 */
export function assembleSchematron(file, { exclude = null, header = '', replace = {} } = {}) {
  const included = [], excluded = [];
  const doc = parse(file);
  const expand = (el, base) => {
    for (const inc of Array.from(el.getElementsByTagNameNS(SCH, 'include'))) {
      const href = inc.getAttribute('href');
      if (exclude && exclude.test(href)) { excluded.push(href); inc.parentNode.removeChild(inc); continue; }
      const target = path.resolve(path.dirname(base), href);
      included.push(path.relative(path.dirname(file), target).replace(/\\/g, '/'));
      const sub = parse(target);
      expand(sub.documentElement, target);
      const root = sub.documentElement;
      const nodes = root.localName === 'schema' && root.namespaceURI === SCH ? Array.from(root.childNodes) : [root];
      for (const n of nodes) inc.parentNode.insertBefore(doc.importNode(n, true), inc);
      inc.parentNode.removeChild(inc);
    }
  };
  expand(doc.documentElement, file);
  let xml = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
  for (const [from, to] of Object.entries(replace)) xml = xml.split(from).join(to);
  const comment = header ? `<!--\n${header.replace(/--/g, '- -')}\n-->\n` : '';
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${comment}${xml}\n`, included, excluded };
}
