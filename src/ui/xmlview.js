// XML presentation components: syntax-highlighted source with line numbers,
// and an expandable/collapsible element tree with search and selection.
import { h, esc } from './dom.js';
import { prefixedName, nodePath, lineOf, childElements, directText } from '../core/xml.js';

/** Highlight a single line of XML text (tolerant, line-based tokenizer). */
function highlightLine(line, state) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (state.inComment) {
      const end = line.indexOf('-->', i);
      const seg = end < 0 ? line.slice(i) : line.slice(i, end + 3);
      out += `<span class="x-com">${esc(seg)}</span>`;
      i += seg.length;
      if (end >= 0) state.inComment = false;
      continue;
    }
    if (state.inTag) {
      const m = /^(\s+)|^([\w:.-]+)(=)?|^("[^"]*"|'[^']*')|^(\/?>|\?>)/.exec(line.slice(i));
      if (!m) {
        // unterminated attribute value spanning lines
        const q = line.slice(i).match(/^("[^"]*|'[^']*)/);
        if (q) { out += `<span class="x-val">${esc(q[0])}</span>`; i += q[0].length; continue; }
        out += esc(line[i]); i++; continue;
      }
      if (m[1]) out += m[1];
      else if (m[2]) out += `<span class="x-attr">${esc(m[2])}</span>${m[3] ? '=' : ''}`;
      else if (m[4]) out += `<span class="x-val">${esc(m[4])}</span>`;
      else if (m[5]) { out += `<span class="x-tag">${esc(m[5])}</span>`; state.inTag = false; }
      i += m[0].length;
      continue;
    }
    if (line.startsWith('<!--', i)) { state.inComment = true; continue; }
    if (line.startsWith('<?', i)) {
      const end = line.indexOf('?>', i);
      const seg = end < 0 ? line.slice(i) : line.slice(i, end + 2);
      out += `<span class="x-pi">${esc(seg)}</span>`; i += seg.length; continue;
    }
    if (line[i] === '<') {
      const m = /^<\/?[\w:.-]*/.exec(line.slice(i));
      out += `<span class="x-tag">${esc(m[0])}</span>`;
      i += m[0].length;
      state.inTag = true;
      continue;
    }
    const next = line.indexOf('<', i);
    const seg = next < 0 ? line.slice(i) : line.slice(i, next);
    out += esc(seg);
    i += seg.length;
  }
  return out;
}

/** Source view. highlights: Map(line -> 'hl'|'hl-err'). Returns element with scrollToLine(). */
export function sourceView(text, { highlights = new Map(), maxLines = 20000 } = {}) {
  const lines = text.split(/\r?\n/);
  const state = {};
  const parts = [];
  const limit = Math.min(lines.length, maxLines);
  for (let i = 0; i < limit; i++) {
    const cls = highlights.get(i + 1) ? ` ${highlights.get(i + 1)}` : '';
    parts.push(`<div class="ln${cls}" data-l="${i + 1}"><span class="n">${i + 1}</span><span class="c">${highlightLine(lines[i], state) || ' '}</span></div>`);
  }
  if (lines.length > limit) parts.push(`<div class="ln"><span class="n"></span><span class="c muted">… ${lines.length - limit} more lines not shown</span></div>`);
  const el = h('div.code', { html: parts.join('') });
  const lineEl = (n) => el.querySelector(`[data-l="${n}"]`);
  /**
   * Mark a selected element: its first line strongly, the lines it spans lightly (up to SEL_MAX lines, so a finding
   * on the whole invoice doesn't shade everything), and scroll it into view. select(null) clears the marking.
   */
  el.select = (range) => {
    el.querySelectorAll('.ln.sel-line, .ln.sel-range').forEach((x) => x.classList.remove('sel-line', 'sel-range'));
    if (!range) return;
    const start = range.start, end = Math.max(range.end ?? start, start);
    const first = lineEl(start);
    if (!first) return;
    if (end - start <= SEL_MAX) for (let n = start + 1; n <= end; n++) lineEl(n)?.classList.add('sel-range');
    first.classList.add('sel-line');
    // Position relative to this scroll box (offsetTop would be relative to the page): the element starts near
    // the top, with a few lines of context above it.
    const top = first.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTop = Math.max(0, top - el.clientHeight * 0.12);
    // and make sure the panel itself is on screen (on small screens it is below the findings)
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight - 80) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  el.scrollToLine = (n) => el.select({ start: n, end: n });
  return el;
}

const SEL_MAX = 80;

/**
 * Expandable element tree.
 * opts: { onSelect(node), annotate(node) -> [elements], marks: Map(node -> 'fatal'|'warning'), expandDepth }
 */
export function xmlTree(doc, opts = {}) {
  const { onSelect, annotate, marks = new Map(), expandDepth = 2 } = opts;
  const root = h('div.tree');
  const map = new Map();
  const build = (el, depth) => {
    const kids = childElements(el);
    const li = h('li');
    map.set(el, li);
    const toggle = h('span.tg', kids.length ? '▾' : ' ');
    const attrs = Array.from(el.attributes).filter((a) => !a.nodeName.startsWith('xmlns'))
      .map((a) => [' ', h('span.at', a.nodeName), '=', h('span.av', `"${a.nodeValue}"`)]);
    const name = h('span.nm', { title: nodePath(el) }, prefixedName(el));
    const text = !kids.length ? directText(el).trim() : '';
    const mark = marks.get(el);
    const row = h('span.row', toggle, '<', name, attrs, '>', text ? h('span.tx', text.length > 200 ? text.slice(0, 200) + '…' : text) : null,
      annotate ? annotate(el) : null, mark ? h('span.err-mark', { title: 'Validation issue at or below this element' }, mark === 'fatal' ? '●' : '◐') : null);
    li.appendChild(row);
    if (kids.length) {
      const ul = h('ul');
      // lazy-build deep subtrees for performance
      let built = false;
      const ensure = () => { if (!built) { built = true; for (const k of kids) ul.appendChild(build(k, depth + 1)); } };
      if (depth < expandDepth) ensure(); else li.classList.add('collapsed');
      li.appendChild(ul);
      li._ensure = ensure;
      toggle.addEventListener('click', (e) => { e.stopPropagation(); ensure(); li.classList.toggle('collapsed'); toggle.textContent = li.classList.contains('collapsed') ? '▸' : '▾'; });
      if (li.classList.contains('collapsed')) toggle.textContent = '▸';
    }
    name.addEventListener('click', () => {
      root.querySelectorAll('li.sel').forEach((x) => x.classList.remove('sel'));
      li.classList.add('sel');
      onSelect && onSelect(el);
    });
    return li;
  };
  root.appendChild(h('ul', build(doc.documentElement, 0)));

  root.reveal = (el) => {
    // expand ancestors, building lazily
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentNode) chain.unshift(n);
    for (const n of chain) {
      const li = map.get(n);
      if (li && li._ensure) { li._ensure(); li.classList.remove('collapsed'); const t = li.querySelector(':scope > .row > .tg'); if (t) t.textContent = '▾'; }
    }
    const li = map.get(el);
    if (li) {
      root.querySelectorAll('li.sel').forEach((x) => x.classList.remove('sel'));
      li.classList.add('sel');
      li.scrollIntoView({ block: 'center' });
    }
  };
  root.expandAll = () => {
    const walk = (li) => { if (li._ensure) { li._ensure(); li.classList.remove('collapsed'); const t = li.querySelector(':scope > .row > .tg'); if (t) t.textContent = '▾'; } li.querySelectorAll(':scope > ul > li').forEach(walk); };
    root.querySelectorAll(':scope > ul > li').forEach(walk);
  };
  root.collapseAll = () => {
    root.querySelectorAll('li').forEach((li) => { if (li._ensure) { li.classList.add('collapsed'); const t = li.querySelector(':scope > .row > .tg'); if (t) t.textContent = '▸'; } });
  };
  return root;
}

/** Map issue nodes to their ancestors for tree marks. */
export function issueMarks(issues) {
  const marks = new Map();
  for (const i of issues) {
    let n = i.node;
    if (n && n.nodeType === 2) n = n.ownerElement;
    for (; n && n.nodeType === 1; n = n.parentNode) {
      const cur = marks.get(n);
      if (cur === 'fatal') continue;
      if (i.flag === 'fatal' || !cur) marks.set(n, i.flag === 'fatal' ? 'fatal' : 'warning');
    }
  }
  return marks;
}

export function nodeDetails(el) {
  return { path: nodePath(el), line: lineOf(el), name: prefixedName(el), ns: el.namespaceURI };
}
