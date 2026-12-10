import { h, mount, card, pill, table, toast, download, dropZone } from '../dom.js';
import { pageHead } from '../app.js';
import { parseXml, nodePath, lineOf } from '../../core/xml.js';
import { compileSchematron, runSchematron } from '../../schematron/schematron.js';

const STORE = 'eiw.schWorkbench.v1';
const TEMPLATE = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
  <title>My custom rules</title>
  <ns prefix="cbc" uri="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"/>
  <ns prefix="cac" uri="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"/>
  <let name="currency" value="/*/cbc:DocumentCurrencyCode"/>
  <pattern id="custom">
    <rule context="/*">
      <assert id="CUST-01" flag="fatal" test="cbc:BuyerReference or cac:OrderReference/cbc:ID">[CUST-01]-A buyer reference or purchase order number is required.</assert>
      <assert id="CUST-02" flag="warning" test="$currency = 'EUR'">[CUST-02]-Invoices should be issued in EUR (found <value-of select="$currency"/>).</assert>
    </rule>
    <rule context="cac:InvoiceLine | cac:CreditNoteLine">
      <assert id="CUST-03" flag="warning" test="string-length(cac:Item/cbc:Name) le 100">[CUST-03]-Item name of line <value-of select="cbc:ID"/> exceeds 100 characters.</assert>
      <assert id="CUST-04" flag="fatal" test="xs:decimal(cbc:LineExtensionAmount) = round(xs:decimal(cbc:InvoicedQuantity | cbc:CreditedQuantity) * xs:decimal(cac:Price/cbc:PriceAmount) div (if (cac:Price/cbc:BaseQuantity) then xs:decimal(cac:Price/cbc:BaseQuantity) else 1) * 100) div 100 + sum(cac:AllowanceCharge[cbc:ChargeIndicator='true']/xs:decimal(cbc:Amount)) - sum(cac:AllowanceCharge[cbc:ChargeIndicator='false']/xs:decimal(cbc:Amount))">[CUST-04]-Line <value-of select="cbc:ID"/>: net amount does not equal quantity × price ± allowances/charges.</assert>
    </rule>
  </pattern>
</schema>
`;

export default {
  id: 'schematron', title: 'Schematron Workbench', icon: '⚙', group: 'Rules',
  render(main, app) {
    let schText = localStorage.getItem(STORE) || TEMPLATE;
    if (app.current?.type?.syntax === 'Schematron' && app.pendingSchematron !== app.current.name) { schText = app.current.text; app.pendingSchematron = app.current.name; }
    const editor = h('textarea', { rows: 26, spellcheck: 'false', value: schText, oninput: (e) => { try { localStorage.setItem(STORE, e.target.value); } catch { /* ignore */ } } });
    const out = h('div');
    const target = h('textarea', { rows: 8, spellcheck: 'false', placeholder: 'Target XML – leave empty to use the current document' });

    const compileOnly = () => {
      try {
        const c = compileSchematron(parseXml(editor.value), { sourceName: 'workbench' });
        mount(out, card('Compilation', h('div',
          h('div', c.issues.length ? pill('warning', `${c.issues.length} problem(s)`) : pill('ok', '✔ compiled'), ` ${c.patterns.length} pattern(s), ${c.patterns.reduce((s, p) => s + p.rules.length, 0)} rule(s), ${c.checks.length} assert/report(s), ${c.globalLets.length} global variable(s), ${Object.keys(c.env.functions).length} XSLT function(s)`),
          c.issues.map((i) => h('div.small.mono', `${i.kind} ${i.id || i.context || ''}: ${i.message}`)))));
        return c;
      } catch (e) { mount(out, h('div.verdict.bad', `Cannot compile: ${e.message}`)); return null; }
    };

    const run = () => {
      const c = compileOnly();
      if (!c) return;
      let doc;
      try { doc = target.value.trim() ? parseXml(target.value) : app.current?.dom; } catch (e) { out.appendChild(h('div.verdict.bad', `Target XML: ${e.message}`)); return; }
      if (!doc) { out.appendChild(h('div.verdict.bad', 'No target document. Load a document or paste XML into the target box.')); return; }
      const r = runSchematron(c, doc);
      const coverage = c.checks.map((ch) => ({ ...ch, failed: r.results.filter((x) => x.id === ch.id && x.test === ch.test).length }));
      out.appendChild(h('div', { style: { height: '12px' } }));
      out.appendChild(h(`div.verdict.${r.results.some((x) => x.flag === 'fatal') ? 'bad' : 'ok'}`, `${r.results.length} failed assertion(s) · ${r.fired} rule context(s) fired · ${r.durationMs.toFixed(1)} ms`));
      out.appendChild(card('Results (SVRL-style)', table([
        { label: 'Flag', render: (x) => pill(x.flag) }, { label: 'ID', render: (x) => h('strong.mono', x.id) },
        { label: 'Message', cls: 'wrap', key: 'message' }, { label: 'Location', render: (x) => h('span.mono.small', `${x.location}${lineOf(x.node) ? ` (line ${lineOf(x.node)})` : ''}`) },
      ], r.results, { empty: 'All assertions passed ✔' }), { flush: true }));
      if (r.errors.length) out.appendChild(card('Evaluation errors', r.errors.map((e) => h('div.small.mono', `${e.id || e.context}: ${e.message} ${e.location || ''}`))));
      out.appendChild(card('Assertion coverage', table([
        { label: 'ID', render: (x) => h('span.mono', x.id || '—') }, { label: 'Kind', key: 'kind' }, { label: 'Flag', render: (x) => pill(x.flag === 'fatal' || x.flag === 'error' ? 'fatal' : x.flag === 'warning' ? 'warning' : 'information', x.flag) },
        { label: 'Context', render: (x) => h('span.mono.small', x.context) }, { label: 'Result', render: (x) => (x.error ? pill('fatal', 'not compiled') : x.failed ? pill('fatal', `failed ×${x.failed}`) : pill('ok', 'passed / not fired')) },
      ], coverage), { flush: true }));
    };

    const loadBuiltin = h('select', { onchange: (e) => { const s = app.registry.get(e.target.value); if (s) { editor.value = s.text; toast(`Loaded ${s.name} (${Math.round(s.text.length / 1024)} KiB)`); } e.target.value = ''; } },
      h('option', { value: '' }, 'Load embedded rule set…'), app.registry.list().map((s) => h('option', { value: s.id }, s.name)));

    mount(main, pageHead('Schematron Workbench', 'Write, compile and run ISO Schematron (XPath 2.0 / XSLT 2.0 binding) against any XML – fully offline', [
      loadBuiltin,
      h('button.btn', { onclick: () => { editor.value = TEMPLATE; } }, 'Template'),
      h('button.btn', { onclick: () => download('rules.sch', editor.value) }, 'Download .sch'),
      h('button.btn', { onclick: () => {
        const c = compileOnly(); if (!c) return;
        const id = `user-${Date.now()}`;
        app.registry.add({ id, name: c.title || 'Custom rules', description: 'User rule set (stored in this browser)', text: editor.value, user: true });
        app.saveUserRules(); toast('Added as validation rule set – see Settings'); app.report = null;
      } }, 'Use as validation rule set'),
      h('button.btn.primary', { onclick: run }, '▶ Run'),
    ]),
    h('div.split',
      card('Schematron source', h('div', editor, h('div', { style: { marginTop: '8px' } }, dropZone('Open a .sch file', (t) => { editor.value = t; }, '.sch,.xml')))),
      h('div', card('Target document', h('div', h('div.small.muted', app.current ? `Current document: ${app.current.name}` : 'No document loaded'), target)), out)));
  },
};
