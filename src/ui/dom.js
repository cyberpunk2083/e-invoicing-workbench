// Small DOM helpers used by all views (no framework).

/** h('div.card#id', {attrs/on...}, ...children) */
export function h(sel, props, ...children) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { children.unshift(props); props = {}; }
  const m = /^([a-z0-9-]+)?((?:[.#][^.#]+)*)$/i.exec(sel);
  const el = document.createElement(m[1] || 'div');
  for (const part of (m[2] || '').match(/[.#][^.#]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function mount(el, ...children) { clear(el); append(el, children); return el; }

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let toastHost;
export function toast(msg, kind = '') {
  if (!toastHost) { toastHost = h('div.toasts'); document.body.appendChild(toastHost); }
  const t = h(`div.toast${kind ? '.' + kind : ''}`, msg);
  toastHost.appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 2600);
}

export async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', left: '-9999px' } }, text);
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(label);
}

export function download(name, text, mime = 'application/xml') {
  const blob = text instanceof Blob ? text : new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

/** File picker + drag & drop zone. onText(text, name) */
export function dropZone(label, onText, accept = '.xml,.sch,.txt,application/xml,text/xml') {
  const input = h('input', { type: 'file', accept, class: 'hidden' });
  const zone = h('div.drop', { tabindex: 0, role: 'button' }, h('strong', label), h('div.small', 'Drag & drop a file here, click to browse, or paste XML'));
  const load = async (f) => { if (f) onText(await readFile(f), f.name); };
  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') input.click(); });
  input.addEventListener('change', () => load(input.files[0]));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('over'); document.body.classList.remove('dragging'); load(e.dataTransfer.files[0]); });
  return h('div', zone, input);
}

export function pill(flag, text) { return h(`span.pill.${flag}`, text ?? flag); }

export function fmtAmount(v, cur) {
  if (v === '' || v == null) return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const s = n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, (String(v).split('.')[1] || '').length) });
  return cur ? `${s} ${cur}` : s;
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Simple sortable/filterable table builder. cols: [{key, label, cls, render(row)}] */
export function table(cols, rows, { onRow, rowClass, empty = 'No data' } = {}) {
  const tbody = h('tbody');
  if (!rows.length) tbody.appendChild(h('tr', h('td.empty', { colspan: cols.length }, empty)));
  for (const r of rows) {
    const tr = h('tr', { class: rowClass ? rowClass(r) || '' : '' }, cols.map((c) => h('td', { class: c.cls || '' }, c.render ? c.render(r) : r[c.key] ?? '')));
    if (onRow) { tr.style.cursor = 'pointer'; tr.addEventListener('click', () => onRow(r, tr)); }
    tbody.appendChild(tr);
  }
  return h('table.t', h('thead', h('tr', cols.map((c) => h('th', { class: c.cls || '' }, c.label)))), tbody);
}

export function card(title, body, { right, flush, id } = {}) {
  return h('div.card', { id }, title ? h('div.card-h', title, right ? h('div.right', right) : null) : null, h(`div.card-b${flush ? '.flush' : ''}`, body));
}

export function field(label, input, bt) {
  return h('label.f', h('span', label, bt ? h('span.bt', ` ${bt}`) : null), input);
}
