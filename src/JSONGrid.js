import { DOMHelper } from './DOMHelper.js';
import { state, lockPath, unlockPath } from './state.js';
import { toJSONPath, toJSONPointer } from './path.js';

const _originalTexts = new WeakMap();
const _containerAbortControllers = new WeakMap();

export class JSONGrid {
  static instances = 0;

  /**
   * @param {*}           data
   * @param {HTMLElement} [container]
   * @param {Array}       [path]  segments (raw keys/indices) from the root
   * @param {Function}    [onDataChange]
   */
  constructor(data, container, path = [], onDataChange) {
    this.data = data;
    this.container = container instanceof HTMLElement ? container : null;
    this.path = path;
    this.instanceNumber = JSONGrid.instances;
    JSONGrid.instances++;
    this.onDataChange = onDataChange;
  }

  static resetInstanceCounter() {
    JSONGrid.instances = 0;
  }

  // ─── Array processing ────────────────────────────────────────────────────────

  _processArray() {
    const keys = [];
    this.data.forEach((val) => {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        Object.keys(val).forEach((k) => { if (!keys.includes(k)) keys.push(k); });
      }
    });

    const headerRow = DOMHelper.createElement('tr');
    headerRow.appendChild(DOMHelper.createElement('th'));
    keys.forEach((key) => {
      const th = DOMHelper.createElement('th');
      th.textContent = key;
      headerRow.appendChild(th);
    });

    const rows = this.data.map((obj, index) => {
      const tr = DOMHelper.createElement('tr');
      const elementPath = [...this.path, index];

      const firstTd = DOMHelper.createElement('td', 'number');
      const indexSpan = this.generateLeafDOM(elementPath, index, { editable: false });
      indexSpan.setAttribute('data-row-index', 'true');
      firstTd.appendChild(indexSpan);
      tr.appendChild(firstTd);

      if (obj !== null && typeof obj === 'object' && !Array.isArray(obj)) {
        keys.forEach((key) => {
          const value = obj[key];
          const childPath = [...elementPath, key];
          const td = DOMHelper.createElement('td', typeof value, 'table-wrapper');
          td.appendChild(
            new JSONGrid(value ?? null, null, childPath, this.onDataChange).generateDOM(key)
          );
          tr.appendChild(td);
        });
      } else {
        const singleTd = DOMHelper.createElement('td', typeof obj, 'table-wrapper');
        singleTd.colSpan = Math.max(keys.length, 1);
        singleTd.appendChild(
          new JSONGrid(obj, null, elementPath, this.onDataChange).generateDOM(index)
        );
        tr.appendChild(singleTd);
      }

      return tr;
    });

    return { headers: [headerRow], rows };
  }

  // ─── Object processing ───────────────────────────────────────────────────────

  _processObject() {
    const rows = Object.keys(this.data).map((key) => {
      const tr = DOMHelper.createElement('tr');
      const keyTd = DOMHelper.createElement('td', 'string', 'rowName');
      keyTd.textContent = key;
      // Mark XML attribute keys (prefixed with @_) for distinct styling
      if (key.startsWith('@_')) {
        keyTd.dataset.keyType = 'attribute';
        keyTd.textContent = key.slice(2); // display without @_ prefix
      }

      const value = this.data[key];
      const childPath = [...this.path, key];
      let content;
      if (value !== null && typeof value === 'object') {
        content = new JSONGrid(value, null, childPath, this.onDataChange).generateDOM(key);
      } else {
        content = this.generateLeafDOM(childPath, value);
      }

      const valTd = DOMHelper.createElement('td', typeof value);
      valTd.appendChild(content);
      tr.appendChild(keyTd);
      tr.appendChild(valTd);
      return tr;
    });

    return { headers: [], rows };
  }

  // ─── Leaf nodes ──────────────────────────────────────────────────────────────

  generateLeafDOM(path, value = this.data, { editable = true } = {}) {
    const typeClass = value === null ? 'null' : typeof value === 'bigint' ? 'number' : typeof value;
    const span = DOMHelper.createElement('span', typeClass, 'value');
    span.textContent = value === null ? 'null' : String(value);
    span.setAttribute('data-json-path', toJSONPath(path));
    span.setAttribute('data-json-pointer', toJSONPointer(path));
    span.setAttribute('data-json-segments', JSON.stringify(path));
    span.setAttribute('data-value-type', typeClass);
    if (editable) {
      span.setAttribute('contenteditable', 'true');
      span.setAttribute('spellcheck', 'false');
      span.classList.add('editable');
    }
    return span;
  }

  // ─── DOM assembly ────────────────────────────────────────────────────────────

  generateDOM(title) {
    if (Array.isArray(this.data)) {
      const { headers, rows } = this._processArray();
      return this._buildTableDOM(headers, rows, title, false);
    }
    if (this.data !== null && typeof this.data === 'object') {
      const { headers, rows } = this._processObject();
      return this._buildTableDOM(headers, rows, title, true);
    }
    return this.generateLeafDOM(this.path, this.data);
  }

  _buildTableDOM(headers, rows, title, isObject) {
    const wrapper = document.createElement('div');
    wrapper.className = DOMHelper.JSON_GRID_ELEMENT_CONTAINER_CLASSNAME;

    const tableId = `table-${this.instanceNumber}`;
    const isOuter = this.instanceNumber === 0;
    const initialClasses = isOuter ? [] : [DOMHelper.TABLE_SHRINKED_CLASSNAME];
    const table = DOMHelper.createElement('table', undefined, initialClasses, tableId);
    table.setAttribute('role', 'grid');
    table.setAttribute('aria-label', String(title ?? 'root'));

    const tbody = DOMHelper.createElement('tbody');
    headers.forEach((h) => tbody.appendChild(h));
    rows.forEach((r) => tbody.appendChild(r));
    table.appendChild(tbody);
    wrapper.appendChild(table);

    if (!isOuter) {
      const expander = DOMHelper.createExpander(
        title ?? rows.length,
        rows.length,
        table,
        isObject,
        this.path,
      );
      expander.dataset.jsonPointer = toJSONPointer(this.path);
      wrapper.insertBefore(expander, table);
    }

    return wrapper;
  }

  // ─── Post-render listeners (no setTimeout hack) ──────────────────────────────

  _cellInfo(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const td = target.closest('td');
    if (!td) return null;
    const directSpan = Array.from(td.children).find(
      (child) => child.hasAttribute && child.hasAttribute('data-json-path')
    );
    const targetSpan = target.closest('[data-json-path]');
    const span = targetSpan && targetSpan.closest('td') === td ? targetSpan : directSpan;
    if (!span) return null;
    return { td, span, path: span.getAttribute('data-json-path') };
  }

  _attachListeners(root) {
    if (!root) return;

    const previous = _containerAbortControllers.get(root);
    if (previous) previous.abort();
    const controller = new AbortController();
    _containerAbortControllers.set(root, controller);
    const options = { signal: controller.signal };

    root.addEventListener('mouseover', (e) => {
      const info = this._cellInfo(e.target);
      if (!info) return;
      info.td.classList.add('cell-hover');
      const pathDisplay = document.getElementById('json-path-display');
      if (!state.pathLocked && pathDisplay) {
        pathDisplay.textContent = info.path;
      }
    }, options);

    root.addEventListener('mouseout', (e) => {
      const td = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('td')
        : null;
      if (td) td.classList.remove('cell-hover');
    }, options);

    root.addEventListener('click', (e) => {
      const info = this._cellInfo(e.target);
      if (!info) return;
      const target = e.target;
      if (target !== info.td && typeof target.closest === 'function'
        && target.closest('[contenteditable]')) return;
      const pathDisplay = document.getElementById('json-path-display');
      if (state.lockedCell === info.td) {
        unlockPath();
        if (pathDisplay) pathDisplay.textContent = this.path.length ? toJSONPath(this.path) : 'Hover over a value to see its path';
      } else {
        lockPath(info.td);
        if (pathDisplay) pathDisplay.textContent = info.path;
      }
    }, options);

    root.addEventListener('focusin', (e) => {
      const target = e.target;
      const span = target && typeof target.closest === 'function'
        ? target.closest('[data-json-path]')
        : null;
      if (!span?.hasAttribute('contenteditable')) return;
      _originalTexts.set(span, span.textContent ?? '');
      const range = document.createRange();
      range.selectNodeContents(span);
      const sel = window.getSelection ? window.getSelection() : null;
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }, options);

    root.addEventListener('keydown', (e) => {
      const target = e.target;
      const span = target && typeof target.closest === 'function'
        ? target.closest('[data-json-path]')
        : null;
      if (!span?.hasAttribute('contenteditable')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        span.blur();
      }
      if (e.key === 'Escape') {
        span.textContent = _originalTexts.get(span) ?? '';
        span.blur();
      }
    }, options);

    root.addEventListener('focusout', (e) => {
      const target = e.target;
      const span = target && typeof target.closest === 'function'
        ? target.closest('[data-json-path]')
        : null;
      if (!span?.hasAttribute('contenteditable')) return;
      const originalText = _originalTexts.get(span) ?? '';
      const raw = span.textContent ?? '';
      if (span.contentEditable === 'plaintext-only') span.removeAttribute('contenteditable');
      if (raw === originalText) return;
      const segments = JSON.parse(span.getAttribute('data-json-segments') ?? '[]');
      const hint = span.getAttribute('data-value-type') ?? 'string';
      const parsed = JSONGrid.parseTypedValue(raw, hint);
      const newType = parsed === null ? 'null' : typeof parsed === 'bigint' ? 'number' : typeof parsed;
      span.className = `value ${newType} editable`;
      span.setAttribute('data-value-type', newType);
      span.textContent = parsed === null ? 'null' : String(parsed);
      _originalTexts.set(span, span.textContent ?? '');

      if (this.onDataChange) {
        this.beforeCommit?.();
        const updated = JSONGrid.setValueAtPath(state.currentData, segments, parsed);
        this.onDataChange(updated);
      }
    }, options);
  }

  // ─── Path / value utilities ──────────────────────────────────────────────────

  static parseTypedValue(raw, hint) {
    if (raw === 'null') return null;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (hint === 'string' && /^0\d+/.test(raw)) return raw;
    if (/^-?\d{16,}$/.test(raw) && !Number.isSafeInteger(Number(raw))) {
      return JSON.rawJSON ? BigInt(raw) : raw;
    }
    if (hint === 'number') {
      return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    }
    if (raw !== '' && Number.isFinite(Number(raw))) return Number(raw);
    return raw;
  }

  static setValueAtPath(root, segments, value) {
    if (!segments || segments.length === 0) return value;

    // Reuse untouched subtrees. Cloning the full response for one cell
    // can double peak memory on large orders.
    const copy = value => Array.isArray(value) ? value.slice() : { ...value };
    let source = root;
    const clone = copy(root);
    let cursor = clone;
    for (let i = 0; i < segments.length; i++) {
      const key = segments[i];
      if (source == null || !Object.hasOwn(source, key)) return root;
      if (i === segments.length - 1) cursor[key] = value;
      else {
        source = source[key];
        cursor = cursor[key] = copy(source);
      }
    }
    return clone;
  }

  // ─── Public render ───────────────────────────────────────────────────────────

  render() {
    if (!this.container) return;
    this.container.innerHTML = '';
    const dom = this.generateDOM();
    this.container.appendChild(dom);
    this.container.classList.add(DOMHelper.JSON_GRID_CONTAINER_CLASSNAME);
    this._attachListeners(this.container);
  }
}
