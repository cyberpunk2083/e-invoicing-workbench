import { h, mount, card, pill, toast, dropZone, download } from '../dom.js';
import { pageHead } from '../app.js';
import { compileSchematron } from '../../schematron/schematron.js';
import { parseXml } from '../../core/xml.js';

export default {
  id: 'settings', title: 'Settings', icon: '⚙︎', group: 'System',
  render(main, app) {
    const s = app.settings;
    const draw = () => {
      const sets = app.registry.list();
      const ruleRows = sets.map((set) => {
        let info;
        try { const c = app.registry.compile(set.id); info = `${c.checks.length} rules · ${c.issues.length ? c.issues.length + ' compile issue(s)' : 'compiled'}`; } catch (e) { info = `error: ${e.message}`; }
        return h('tr', h('td', h('input', { type: 'checkbox', checked: set.enabled, onchange: (e) => { set.enabled = e.target.checked; s.disabledSets = sets.filter((x) => !x.enabled).map((x) => x.id); app.saveSettings(); if (set.user) app.saveUserRules(); app.report = null; } })),
          h('td', h('strong', set.name), h('div.small.muted', set.description || '')), h('td.small', info), h('td', set.user ? pill('info', 'user') : pill('neutral', 'embedded')),
          h('td', h('button.btn.sm', { onclick: () => download(`${set.id}.sch`, set.text) }, 'Download'), ' ',
            set.user ? h('button.btn.sm', { onclick: () => { app.registry.remove(set.id); app.saveUserRules(); app.report = null; draw(); toast('Rule set removed'); } }, 'Remove') : null));
      });
      const importSch = (text, name) => {
        try {
          const c = compileSchematron(parseXml(text), { sourceName: name });
          app.registry.add({ id: `user-${Date.now()}`, name: c.title && c.title !== 'Schematron' ? c.title : name, description: `Imported from ${name} (stored in this browser only)`, text, user: true });
          app.saveUserRules(); app.report = null; draw();
          toast(`Imported ${c.checks.length} rules${c.issues.length ? ` (${c.issues.length} not executable)` : ''}`);
        } catch (e) { toast(`Cannot import: ${e.message}`, 'err'); }
      };
      const lic = app.buildInfo?.attribution || '';
      mount(main, pageHead('Settings', 'Preferences, rule sets and licences. Settings are stored only in this browser (localStorage).'),
        card('Appearance & behaviour', h('div.form-grid',
          h('label.f', h('span', 'Theme'), h('select', { onchange: (e) => { s.theme = e.target.value; app.saveSettings(); app.applyTheme(); } }, [['auto', 'Follow system'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('option', { value: v, selected: s.theme === v }, l)))),
          h('label.small', h('input', { type: 'checkbox', checked: s.autoValidate, onchange: (e) => { s.autoValidate = e.target.checked; app.saveSettings(); } }), ' Validate automatically when a document is loaded'),
          h('label.small', h('input', { type: 'checkbox', checked: s.autoSelectRules, onchange: (e) => { s.autoSelectRules = e.target.checked; app.saveSettings(); app.report = null; } }), ' Apply Peppol and national rules (XRechnung, NLCIUS, France CTC) only to invoices that claim them in BT-24 – French rules also to French domestic invoices'),
          h('label.small', h('input', { type: 'checkbox', checked: s.rememberDocument, onchange: (e) => { s.rememberDocument = e.target.checked; app.saveSettings(); if (!e.target.checked) localStorage.removeItem('eiw.lastDoc.v1'); } }), ' Remember the last document between sessions (stored locally)'),
          h('label.small', h('input', { type: 'checkbox', checked: s.rememberDraft !== false, onchange: (e) => { s.rememberDraft = e.target.checked; app.saveSettings(); if (!e.target.checked) localStorage.removeItem('eiw.generator.v1'); } }), ' Keep the Invoice Generator draft between sessions (stored locally; turning this off deletes it)'),
          h('label.small', h('input', { type: 'checkbox', checked: s.collapsed, onchange: (e) => { s.collapsed = e.target.checked; app.saveSettings(); document.querySelector('.app').classList.toggle('collapsed', s.collapsed); } }), ' Collapsed navigation'))),
        card('Validation rule sets', h('div',
          h('table.t', h('thead', h('tr', h('th', 'On'), h('th', 'Rule set'), h('th', 'Status'), h('th', 'Origin'), h('th', ''))), h('tbody', ruleRows)),
          h('div', { style: { marginTop: '12px' } }, h('strong', 'Import a Schematron rule set'), h('div.small.muted', 'ISO Schematron with XPath 2.0 / XSLT 2.0 query binding, e.g. a national CIUS or a newer Peppol release. The file stays in this browser.'),
            dropZone('Import .sch file', importSch, '.sch,.xml')))),
        card('Data & privacy', h('div',
          h('p.small', 'This application performs all processing locally. It contains no analytics, makes no network requests and never transmits documents. Only the preferences above, user rule sets, the generator draft and (optionally) the last document are stored in localStorage.'),
          h('button.btn', { onclick: () => { if (confirm('Remove all locally stored settings, rule sets and drafts?')) { Object.keys(localStorage).filter((k) => k.startsWith('eiw.')).forEach((k) => localStorage.removeItem(k)); toast('Local data cleared – reloading'); setTimeout(() => location.reload(), 600); } } }, 'Clear all local data'))),
        card('About, sources & licences', h('div.small',
          h('p', h('strong', 'E-Invoicing Workbench '), app.buildInfo?.version || 'dev', ` · built ${app.buildInfo?.date || ''}`),
          app.buildInfo?.conformance ? h('p', h('strong', 'Engine conformance: '), app.buildInfo.conformance) : null,
          app.buildInfo?.sources?.length ? h('p', h('strong', 'Embedded rule versions: '), app.buildInfo.sources.map((r, i) => [i ? ' · ' : '', `${r.github} ${r.version} (${r.commit})`])) : null,
          h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px' } }, lic))));
    };
    draw();
  },
};
