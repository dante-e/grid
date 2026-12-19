import { PAGE } from './projection.js';
import { windows } from './large.js';
import { JSONGrid } from './JSONGrid.js';
import { resetPathState } from './state.js';
import { toJSONPointer, toJSONPath } from './path.js';
import { highlightTextNodes } from './search.js';

const isGroup = value => value !== null && typeof value === 'object';
const isRecord = value => isGroup(value) && !Array.isArray(value);
const count = value => windows.get(value)?.total ?? (Array.isArray(value) ? value.length : Object.keys(value).length);

export function describe(value) {
  if (!isGroup(value)) return value === null ? 'null' : typeof value;
  const n = count(value);
  return (Array.isArray(value) ? 'Array · ' : 'Object · ') + n.toLocaleString() +
    (Array.isArray(value) ? ' item' : ' field') + (n === 1 ? '' : 's');
}

// Index matching children by object identity. No DOM, cloned records or path
// strings are needed for branches outside the current page.
export async function findBranches(root, query, scope, cancelled = () => false) {
  const matches = new WeakMap();
  const needle = query.toLowerCase();
  let visited = 0;
  const stack = [root];
  const order = [];
  while (stack.length) {
    const value = stack.pop();
    if (!isGroup(value)) continue;
    order.push(value);
    for (const k in value) {
      if (Object.hasOwn(value, k) && isGroup(value[k])) stack.push(value[k]);
    }
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const value = order[i];
    const array = Array.isArray(value);
    let keys;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      if (++visited % 30000 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (cancelled()) return null;
      }
      const child = value[key];
      if ((!array && scope !== 'values' && key.toLowerCase().includes(needle)) ||
          (isGroup(child) ? matches.has(child) :
            scope !== 'keys' && String(child).toLowerCase().includes(needle))) {
        (keys ??= new Set()).add(array ? Number(key) : key);
      }
    }
    if (keys) matches.set(value, keys);
  }
  return matches;
}

function node(tag, cls, label) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (label !== undefined) el.textContent = label;
  return el;
}

function action(label, run, cls) {
  const el = node('button', cls, label);
  el.onclick = run;
  return el;
}

export class Inspector extends JSONGrid {
  expanded = new Map();
  columns = new Map();
  transposed = new Set();
  pages = new Map();
  searchPages = new Map();
  query = '';
  searchCollapsed = new Set();
  scope = 'all';
  only = false;
  matches = new WeakMap();
  mode = 'auto';
  generation = 0;
  current = 0;
  marks = [];

  async search(query, scope, only) {
    const id = ++this.generation;
    if (!this.query && query) this.origin = [this.container.scrollLeft, this.container.scrollTop];
    const data = this.remote ? await this.remote.search({ path: this.path, query, scope,
      pages: query ? new Map() : this.pages }) : this.data;
    if (this.generation !== id) return;
    const hits = query ? await findBranches(data, query, scope, () => this.generation !== id) : new WeakMap();
    if (!hits || this.generation !== id) return;
    this.data = data;
    this.matches = hits;
    this.scope = scope;
    this.only = only;
    this.query = query;
    this.searchPages.clear();
    this.searchCollapsed = new Set();
    this.draw();
    if (query) this.jump(0);
    else if (this.origin) this.container.scrollTo(...this.origin);
    if (!query) this.origin = null;
  }

  jump(step) {
    if (!this.marks.length) return;
    this.marks[this.current].classList.remove('highlight-active');
    this.current = (this.current + step + this.marks.length) % this.marks.length;
    const mark = this.marks[this.current];
    mark.classList.add('highlight-active');
    mark.scrollIntoView({ block: 'center', inline: 'nearest' });
    this.updateCount();
  }

  updateCount() {
    const suffix = this.paged ? ' on page' : '';
    document.getElementById('search-count').textContent = !this.query ? '' :
      this.marks.length ? (this.current + 1) + ' / ' + this.marks.length + suffix : 'No matches' + suffix;
    for (const id of ['search-prev', 'search-next']) document.getElementById(id).hidden = !this.marks.length;
  }

  draw() {
    resetPathState();
    document.getElementById('json-path-display').textContent = toJSONPath(this.path);
    document.getElementById('copy-value').hidden = true;
    this.paged = false;
    this.detailIndex = 0;
    this.budget = 10000;
    this.limited = false;
    document.getElementById('root-transpose')?.remove();
    const body = isGroup(this.data) ? this.table(this.data, this.path) : this.leaf(this.data, this.path);
    this.container.replaceChildren(body);
    if (this.limited) this.container.prepend(node('div', 'empty', 'Some branches remain collapsed. Focus a branch to inspect it.'));
    if (!isGroup(this.data)) {
      const root = node('table');
      root.insertRow().insertCell().append(body);
      this.container.replaceChildren(root);
    }
    this.current = 0;
    this.marks = [...this.container.querySelectorAll('mark')];
    this.marks[0]?.classList.add('highlight-active');
    this.updateCount();
    this._attachListeners(this.container);
  }

  label(el) {
    if (this.query && this.scope !== 'values') highlightTextNodes(el, this.query);
    return el;
  }

  leaf(value, path) {
    const el = this.generateLeafDOM(path, value, { editable: false });
    el.tabIndex = 0;
    el.title = 'Click to select · Double-click to edit';
    if (this.query && this.scope !== 'keys') highlightTextNodes(el, this.query);
    return el;
  }

  cell(value, path, details) {
    const td = node('td');
    if (!isGroup(value)) {
      td.append(this.leaf(value, path));
      return td;
    }
    const id = toJSONPointer(path);
    const n = count(value);
    const column = typeof path.at(-2) === 'number' ?
      JSON.stringify([...path.slice(0, -2), path.at(-1)]) : null;
    const auto = this.mode === 'auto' && path.length === this.path.length + 1 && n <= 30;
    const open = n > 0 && this.budget > 0 && !this.searchCollapsed.has(id) && (this.matches.has(value) ||
      (this.expanded.get(id) ?? this.columns.get(column) ?? (auto || [...this.deep].some(prefix => id.startsWith(prefix + '/')) || this.mode === 'all')));
    if (this.budget <= 0 && n) this.limited = true;
    const bar = node('div', 'branch');
    const caption = details ? (Array.isArray(value) ? '[' + n + ']' : '{' + n + '}') : describe(value);
    const toggle = action(caption, event => {
      if (this.query && this.matches.has(value)) {
        if (open) this.searchCollapsed.add(id);
        else this.searchCollapsed.delete(id);
      } else if (event.altKey) {
        this.descendants(id, !open);
      } else this.expanded.set(id, !open);
      this.redrawAt(toggle, id);
    }, 'disclose');
    toggle.dataset.branch = id;
    toggle.disabled = !n;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', path.at(-1) + ' · ' + describe(value));
    toggle.title = describe(value) + ' · Alt + click to toggle descendants';
    bar.append(toggle);
    const menu = node('div', 'branch-menu');
    menu.popover = 'auto';
    const more = action('⋯', () => {
      if (menu.matches(':popover-open')) return menu.hidePopover();
      menu.showPopover();
      const rect = more.getBoundingClientRect();
      menu.style.left = Math.max(6, Math.min(rect.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 6)) + 'px';
      menu.style.top = (rect.bottom + menu.offsetHeight + 6 < innerHeight ?
        rect.bottom + 3 : Math.max(6, rect.top - menu.offsetHeight - 3)) + 'px';
    }, 'branch-more');
    more.setAttribute('aria-label', 'Actions for ' + path.at(-1));
    more.title = 'More actions';
    menu.addEventListener('click', () => { if (menu.matches(':popover-open')) menu.hidePopover(); });
    bar.append(more, menu);
    if (column) {
      const similar = action(open ? 'Fold column' : 'Open column', () => {
        this.columns.set(column, !open);
        const parent = toJSONPointer(path.slice(0, -2)) + '/';
        const suffix = toJSONPointer(path.slice(-1));
        for (const key of this.expanded.keys()) {
          if (key.startsWith(parent) && key.endsWith(suffix) &&
              /^\d+$/.test(key.slice(parent.length, -suffix.length))) this.expanded.delete(key);
        }
        this.redrawAt(toggle, id);
      }, 'similar');
      menu.append(similar);
    }
    if (open && Array.isArray(value) && value.length && value.slice(0, PAGE).every(isRecord)) {
      menu.append(this.transposeButton(id));
    }
    const focus = node('button', 'focus-node', 'Focus');
    focus.dataset.jsonSegments = JSON.stringify(path);
    focus.setAttribute('aria-label', 'Focus ' + path.at(-1));
    menu.prepend(focus);
    td.className = 'group';
    td.append(bar);
    if (open) {
      const child = this.table(value, path);
      if (!details) td.append(child);
      else {
        // Keep the record's column widths independent of its expanded content.
        const section = node('section', 'record-detail');
        const close = action('×', () => toggle.click(), 'close-detail');
        close.setAttribute('aria-label', 'Close ' + path.at(-1));
        const heading = node('div', 'detail-heading');
        heading.append(node('strong', '', path.at(-1)), node('span', '', describe(value)), close);
        section.id = 'detail-' + this.detailIndex++;
        toggle.setAttribute('aria-controls', section.id);
        section.append(heading, child);
        details.push(section);
        td.classList.add('expanded-cell');
      }
    }
    return td;
  }

  transposeButton(id) {
    const button = action('Transpose', () => {
      if (this.transposed.has(id)) this.transposed.delete(id);
      else this.transposed.add(id);
      this.draw();
    }, 'transpose');
    button.setAttribute('aria-pressed', String(this.transposed.has(id)));
    button.title = 'Switch between one record per row and one record per column';
    return button;
  }

  descendants(id, open) {
    for (const key of this.expanded.keys()) if (key.startsWith(id + '/')) this.expanded.delete(key);
    this.expanded.set(id, open);
    if (open) this.deep.add(id);
    else this.deep.delete(id);
  }

  deep = new Set();

  redrawAt(button, id) {
    const y = button.getBoundingClientRect().top;
    this.draw();
    const next = [...this.container.querySelectorAll('[data-branch]')].find(el => el.dataset.branch === id);
    if (next) {
      this.container.scrollTop += next.getBoundingClientRect().top - y;
      next.focus({ preventScroll: true });
      const detail = document.getElementById(next.getAttribute('aria-controls'));
      if (detail) {
        const viewport = this.container.getBoundingClientRect();
        const bounds = detail.getBoundingClientRect();
        const reveal = Math.min(bounds.bottom + 8, bounds.top + 175) - viewport.bottom;
        if (reveal > 0) this.container.scrollTop += Math.min(reveal, bounds.top - viewport.top - 65);
      }
    }
  }

  appendDetails(body, details, width) {
    if (!details.length) return;
    const cell = body.insertRow().insertCell();
    cell.colSpan = width;
    cell.className = 'detail-cell';
    cell.append(...details);
  }

  table(value, path) {
    const group = node('div', 'block');
    const array = Array.isArray(value);
    const id = toJSONPointer(path);
    const hits = this.matches.get(value);
    const pages = this.query ? this.searchPages : this.pages;
    const total = count(value);
    const window = windows.get(value);
    const filtered = window ? window.filtered : this.query && (this.only || total > PAGE) && hits;
    if (this.query && this.only && !hits && !this.matches.has(this.data)) {
      group.append(node('div', 'empty', 'No matching rows'));
      return group;
    }
    const keys = window ? null : filtered ? [...hits] : array ? null : Object.keys(value);
    const length = window?.length ?? keys?.length ?? total;
    const start = Math.min(pages.get(id) ?? 0, Math.floor(Math.max(0, length - 1) / PAGE) * PAGE);
    const end = Math.min(start + PAGE, length);
    const indices = window?.indices ?? Array.from({length: end - start}, (_, i) => keys ? keys[i + start] : start + i);
    this.budget -= indices.length;
    if (length > PAGE || (filtered && total > PAGE)) {
      const pager = node('div', 'pager');
      const change = async offset => {
        pages.set(id, start + offset);
        if (window) {
          const generation = ++this.generation;
          try {
            const data = await this.remote.request({ path: this.path, query: this.query, scope: this.scope, pages });
            if (generation !== this.generation) return;
            const hits = this.query ? await findBranches(data, this.query, this.scope) : new WeakMap();
            if (generation !== this.generation) return;
            this.data = data;
            this.matches = hits;
          } catch (error) {
            if (error.name !== 'AbortError') console.error(error);
            return;
          }
        }
        const top = pager.getBoundingClientRect().top;
        this.draw();
        const next = [...this.container.querySelectorAll('.pager')].find(el => el.dataset.page === id);
        if (next) this.container.scrollTop += next.getBoundingClientRect().top - top;
      };
      pager.dataset.page = id;
      const prev = action('Previous', () => change(-PAGE));
      const next = action('Next', () => change(PAGE));
      prev.disabled = !start;
      next.disabled = end === length;
      pager.append(node('span', '', (start + 1) + '–' + end + ' of ' + length.toLocaleString() + (filtered ? ' matching rows' : '')), prev, next);
      group.append(pager);
      if (length > PAGE) this.paged = true;
    }
    if (!length) {
      group.append(node('div', 'empty', array ? '[]' : '{}'));
      return group;
    }
    const table = node('table');
    const columns = new Set();
    if (array) {
      for (const i of indices) if (isRecord(value[i])) Object.keys(value[i]).forEach(key => columns.add(key));
      // Sparse records with unrelated keys would create a quadratic matrix.
      if (columns.size * indices.length > 12000) columns.clear();
      this.budget -= indices.length * Math.max(0, columns.size - 1);
      const head = table.createTHead().insertRow();
      head.append(node('th', 'index', '#'));
      if (!columns.size) head.append(node('th', '', 'Value'));
      for (const key of columns) head.append(this.label(node('th', '', key)));
    }
    const body = table.createTBody();
    if (columns.size && indices.every(i => isRecord(value[i]))) {
      if (path.length === this.path.length) {
        const transpose = this.transposeButton(id);
        transpose.id = 'root-transpose';
        document.getElementById('expand').before(transpose);
      }
      if (this.transposed.has(id)) {
        const head = table.tHead.rows[0];
        head.replaceChildren(node('th', '', 'Field'));
        for (const i of indices) head.append(node('th', '', '[' + i + ']'));
        for (const field of columns) {
          const tr = body.insertRow();
          const details = [];
          tr.append(this.label(node('th', 'rowName', field)));
          for (const i of indices) {
            tr.append(Object.hasOwn(value[i], field) ? this.cell(value[i][field], [...path, i, field], details) : node('td', 'missing', '—'));
          }
          this.appendDetails(body, details, indices.length + 1);
        }
        group.append(table);
        return group;
      }
    }
    for (const key of indices) {
      const row = body.insertRow();
      const item = value[key];
      const child = [...path, key];
      if (!array) {
        const th = node('th', 'rowName', key.startsWith('@_') ? key.slice(2) : key);
        th.scope = 'row';
        row.append(this.label(th), this.cell(item, child));
      } else {
        row.append(node('th', 'index', key));
        if (isRecord(item) && columns.size) {
          const details = [];
          for (const field of columns) {
            row.append(Object.hasOwn(item, field) ? this.cell(item[field], [...child, field], details) : node('td', 'missing', '—'));
          }
          this.appendDetails(body, details, columns.size + 1);
        } else {
          const td = this.cell(item, child);
          td.colSpan = Math.max(columns.size, 1);
          row.append(td);
        }
      }
    }
    group.append(table);
    return group;
  }
}
