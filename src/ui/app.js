// Application shell: navigation, theme, global document state, drag & drop.
import { h, mount, toast, readFile, dropZone } from './dom.js';
import { parseXml, detectDocumentType, unwrapSbdh, XmlParseError } from '../core/xml.js';
import { validateXml } from '../validation/engine.js';
import { parseInvoice } from '../invoice/parser.js';
import { parseCiiInvoice } from '../invoice/cii-parser.js';

const SETTINGS_KEY = 'eiw.settings.v1';
const USER_RULES_KEY = 'eiw.userRules.v1';
const RECENT_KEY = 'eiw.recent.v1';

export class App {
  constructor({ views, registry, structure, ciiStructure, buildInfo, samples = [] }) {
    this.ciiStructure = ciiStructure;
    this.samples = samples;
    this.views = views;
    this.registry = registry;
    this.structure = structure;
    this.buildInfo = buildInfo;
    this.listeners = new Set();
    this.current = null; // { text, name, dom, type, invoice, error }
    this.report = null;
    this.settings = { theme: 'auto', collapsed: false, autoValidate: true, autoSelectRules: true, rememberDocument: false, rememberDraft: true, disabledSets: [], ...load(SETTINGS_KEY, {}) };
    for (const id of this.settings.disabledSets) { const s = registry.get(id); if (s) s.enabled = false; }
    for (const r of load(USER_RULES_KEY, [])) registry.add({ ...r, user: true, enabled: r.enabled !== false });
  }

  saveSettings() { save(SETTINGS_KEY, this.settings); }
  saveUserRules() {
    save(USER_RULES_KEY, this.registry.list().filter((s) => s.user).map(({ id, name, description, text, enabled }) => ({ id, name, description, text, enabled })));
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) { try { fn(this); } catch (e) { console.error(e); } } this.updateChip(); }

  /** Load a document into the workbench (from file, paste, generator or sample). */
  setDocument(text, name = 'document.xml', { validate } = {}) {
    const cur = { text, name, dom: null, type: null, invoice: null, error: null };
    try {
      cur.dom = unwrapSbdh(parseXml(text));
      cur.type = detectDocumentType(cur.dom);
      if (cur.type.syntax === 'UBL' || cur.type.syntax === 'CII') {
        try { cur.invoice = cur.type.syntax === 'CII' ? parseCiiInvoice(cur.dom) : parseInvoice(cur.dom); } catch (e) { cur.error = `Could not read invoice model: ${e.message}`; }
      }
    } catch (e) {
      cur.error = e instanceof XmlParseError ? `Not well-formed XML${e.line ? ` (line ${e.line})` : ''}: ${e.message}` : e.message;
    }
    this.current = cur;
    this.report = null;
    if ((validate ?? this.settings.autoValidate) && (cur.type?.syntax === 'UBL' || cur.type?.syntax === 'CII')) this.validate();
    addRecent(name, cur.type?.label || 'XML');
    if (this.settings.rememberDocument) save('eiw.lastDoc.v1', { text, name });
    this.emit();
    return cur;
  }

  validate(ruleSets) {
    if (!this.current) return null;
    this.report = validateXml(this.current.text, { registry: this.registry, structure: this.structure, ciiStructure: this.ciiStructure, ruleSets, autoSelect: this.settings.autoSelectRules });
    this.emit();
    return this.report;
  }

  navigate(id, params = {}) {
    this.pendingParams = params;
    if (location.hash !== `#${id}`) location.hash = id;
    else this.render();
  }

  async loadFile(file) {
    const text = await readFile(file);
    this.setDocument(text, file.name);
    toast(`Loaded ${file.name}`);
    const viewId = location.hash.slice(1);
    if (!['viewer', 'validator', 'explorer'].includes(viewId)) this.navigate(this.current.type?.syntax === 'Schematron' ? 'schematron' : 'viewer');
  }

  applyTheme() {
    const t = this.settings.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : this.settings.theme;
    document.documentElement.setAttribute('data-theme', t);
  }

  updateChip() {
    if (!this.chip) return;
    const c = this.current;
    if (!c) { this.chip.textContent = 'No document loaded'; return; }
    const status = this.report ? (this.report.ok ? `✔ valid` : `✖ ${this.report.counts.fatal} errors`) : '';
    this.chip.textContent = `${c.name} · ${c.type ? c.type.label : 'invalid XML'}${status ? ' · ' + status : ''}`;
  }

  start(rootEl) {
    this.applyTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    this.chip = h('div.docchip', { title: 'Current document' });
    const collapseBtn = h('button.icon-btn', { title: 'Collapse navigation', 'aria-label': 'Toggle navigation', onclick: () => { this.settings.collapsed = !this.settings.collapsed; this.saveSettings(); shell.classList.toggle('collapsed', this.settings.collapsed); } }, '☰');
    const themeBtn = h('button.icon-btn', { title: 'Toggle light/dark theme', 'aria-label': 'Toggle theme', onclick: () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      this.settings.theme = dark ? 'light' : 'dark'; this.saveSettings(); this.applyTheme();
    } }, '◐');
    const openInput = h('input', { type: 'file', accept: '.xml,.sch,application/xml,text/xml', class: 'hidden', onchange: (e) => e.target.files[0] && this.loadFile(e.target.files[0]) });
    const topbar = h('header.topbar', collapseBtn,
      h('div.brand', h('div.logo', 'eI'), h('span.lbl', 'E-Invoicing Workbench')),
      h('div.spacer'), this.chip,
      h('span.offline-badge', { title: 'All processing happens locally in this browser tab. No network requests are made.' }, '● Offline · local only'),
      h('button.btn.sm', { onclick: () => openInput.click(), title: 'Open an XML file' }, '📂 Open'), openInput, themeBtn);
    this.nav = h('nav.sidebar', { 'aria-label': 'Main navigation' });
    let lastGroup = null;
    for (const v of this.views) {
      if (v.group !== lastGroup) { this.nav.appendChild(h('div.nav-group', v.group)); lastGroup = v.group; }
      this.nav.appendChild(h('a.nav-item', { href: `#${v.id}`, 'data-id': v.id, title: v.title }, h('span.ico', v.icon), h('span.lbl', v.title)));
    }
    this.main = h('main.main', { id: 'main' });
    const shell = h('div.app', { class: `app${this.settings.collapsed ? ' collapsed' : ''}` }, topbar, this.nav, this.main);
    mount(rootEl, shell);

    // global drag & drop
    let depth = 0;
    window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { depth++; document.body.classList.add('dragging'); } });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dragging'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; document.body.classList.remove('dragging');
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      // several files or a ZIP archive → batch validation; one XML file → open it
      if (files.length > 1 || /\.zip$/i.test(files[0].name)) this.navigate('batch', { files });
      else this.loadFile(files[0]);
    });
    // paste XML anywhere (outside inputs)
    window.addEventListener('paste', (e) => {
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      const t = e.clipboardData?.getData('text');
      if (t && t.trim().startsWith('<')) { this.setDocument(t, 'pasted.xml'); toast('Loaded XML from clipboard'); this.render(); }
    });

    window.addEventListener('hashchange', () => this.render());
    if (this.settings.rememberDocument) { const d = load('eiw.lastDoc.v1', null); if (d) this.setDocument(d.text, d.name, { validate: false }); }
    this.updateChip();
    if (location.hash === '#selftest') { this.selfTest(); return; }
    this.render();
  }

  /**
   * Smoke test (open the file with #selftest): renders every view with no document
   * and with every embedded sample, and writes the result into <pre id="eiw-selftest">.
   * Used by tools/smoke.mjs (headless Chrome) in CI.
   */
  async selfTest() {
    const failures = [];
    let checks = 0;
    const onError = (e) => failures.push(`uncaught: ${e.message || e.reason}`);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    const savedSettings = JSON.stringify(this.settings);
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const docs = [null, ...this.samples];
    for (const s of docs) {
      if (s) this.setDocument(s.text, s.name, { validate: true });
      for (const v of this.views) {
        checks++;
        try {
          if (this.unsub) { this.unsub(); this.unsub = null; }
          const cleanup = v.render(this.main, this, {});
          if (typeof cleanup === 'function') this.unsub = cleanup;
          await tick();
          if (!this.main.textContent.trim()) failures.push(`${s?.name || 'no document'} / ${v.id}: empty view`);
        } catch (e) {
          failures.push(`${s?.name || 'no document'} / ${v.id}: ${e && e.message}`);
        }
      }
    }
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onError);
    this.settings = JSON.parse(savedSettings);
    const ok = failures.length === 0;
    const pre = h('pre', { id: 'eiw-selftest' }, `${ok ? 'SELFTEST PASS' : 'SELFTEST FAIL'}: ${checks} view renders, ${this.samples.length} samples\n${failures.join('\n')}`);
    document.body.appendChild(pre);
    document.title = ok ? 'SELFTEST PASS' : 'SELFTEST FAIL';
  }

  render() {
    const id = location.hash.slice(1) || 'dashboard';
    const view = this.views.find((v) => v.id === id) || this.views[0];
    this.nav.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.id === view.id));
    if (this.unsub) { this.unsub(); this.unsub = null; }
    const params = this.pendingParams || {};
    this.pendingParams = null;
    this.main.scrollTop = 0;
    try {
      const cleanup = view.render(this.main, this, params);
      if (typeof cleanup === 'function') this.unsub = cleanup;
    } catch (e) {
      console.error(e);
      mount(this.main, h('div.card', h('div.card-b', h('h3', 'This view failed to render'), h('pre', String(e.stack || e)))));
    }
    document.title = `${view.title} · E-Invoicing Workbench`;
  }

  recent() { return load(RECENT_KEY, []); }

  /** Drop zone + paste box + embedded sample documents. */
  samplesPicker(after) {
    const done = (text, name) => { this.setDocument(text, name); toast(`Loaded ${name}`); after ? after() : this.render(); };
    const paste = h('textarea', { rows: 4, placeholder: '…or paste XML here and press "Load pasted XML"' });
    return h('div',
      dropZone('Open a UBL or CII invoice', done),
      h('div.toolbar', { style: { marginTop: '10px' } },
        h('button.btn.sm', { onclick: () => paste.value.trim() && done(paste.value, 'pasted.xml') }, 'Load pasted XML'),
        h('span.muted.small', 'Samples:'),
        this.samples.map((s) => h('button.btn.sm', { title: s.description || '', onclick: () => done(s.text, s.name) }, s.label || s.name))),
      paste);
  }
}

function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or disabled */ } }
function addRecent(name, type) {
  const r = load(RECENT_KEY, []).filter((x) => x.name !== name);
  r.unshift({ name, type, at: new Date().toISOString() });
  save(RECENT_KEY, r.slice(0, 8));
}

/** Page header helper used by views. */
export function pageHead(title, sub, actions = []) {
  return h('div.page-head', h('div', h('h1', title), sub ? h('div.sub', sub) : null), actions.length ? h('div.actions', actions) : null);
}

/** Standard "no document" prompt with a drop zone and sample loader. */
export function needDocument(app, message = 'Load a UBL Invoice / CreditNote or a CII invoice to start.') {
  return h('div.card', h('div.card-b',
    h('p.muted', message),
    h('div', { style: { margin: '10px 0' } }, app.samplesPicker()),
  ));
}
