import { stringifyJSON } from './json.js';
import { toJSONPointer } from './path.js';

/**
 * Recursively compare two JSON values and return sets of changed paths.
 * Paths match the JSONGrid format: `x`, `x.key`, `x[0].key`, etc.
 *
 * @param {*} left
 * @param {*} right
 * @param {string} [path]
 * @returns {{ added: Set<string>, removed: Set<string>, modified: Set<string>, before: Map<string, string> }}
 */
export function computePathChanges(left, right, path = []) {
  const changes = { added: new Set(), removed: new Set(), modified: new Set(), before: new Map() };
  _diffValues(left, right, path, changes);
  return changes;
}

export function buildDiffDisplayData(left, right) {
  if (_isObj(left) && _isObj(right)) {
    const display = {};
    new Set([...Object.keys(left), ...Object.keys(right)]).forEach((key) => {
      display[key] = key in right
        ? buildDiffDisplayData(left[key], right[key])
        : structuredClone(left[key]);
    });
    return display;
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    return Array.from({ length: Math.max(left.length, right.length) }, (_, index) => (
      index < right.length
        ? buildDiffDisplayData(left[index], right[index])
        : structuredClone(left[index])
    ));
  }

  return structuredClone(right);
}

function _diffValues(left, right, path, changes) {
  // Both plain objects
  if (_isObj(left) && _isObj(right)) {
    const allKeys = new Set([...Object.keys(left), ...Object.keys(right)]);
    allKeys.forEach((key) => {
      const childPath = [...path, key];
      if (!(key in left))       _markAdded(right[key], childPath, changes);
      else if (!(key in right)) _markRemoved(left[key], childPath, changes);
      else                      _diffValues(left[key], right[key], childPath, changes);
    });
    return;
  }

  // Both arrays
  if (Array.isArray(left) && Array.isArray(right)) {
    const maxLen = Math.max(left.length, right.length);
    for (let i = 0; i < maxLen; i++) {
      const childPath = [...path, i];
      if (i >= left.length)   _markAdded(right[i], childPath, changes);
      else if (i >= right.length) _markRemoved(left[i], childPath, changes);
      else _diffValues(left[i], right[i], childPath, changes);
    }
    return;
  }

  // Primitives or type mismatch
  if (stringifyJSON(left) !== stringifyJSON(right)) {
    const pointer = toJSONPointer(path);
    changes.modified.add(pointer);
    changes.before.set(pointer, _formatValue(left));
  }
}

function _formatValue(value) {
  if (value === null) return 'null';
  if (typeof value === 'object') return stringifyJSON(value);
  return String(value);
}

function _markAdded(value, path, changes) {
  changes.added.add(toJSONPointer(path));
  if (_isObj(value))          Object.keys(value).forEach((k) => _markAdded(value[k], [...path, k], changes));
  else if (Array.isArray(value)) value.forEach((v, i) => _markAdded(v, [...path, i], changes));
}

function _markRemoved(value, path, changes) {
  changes.removed.add(toJSONPointer(path));
  if (_isObj(value))          Object.keys(value).forEach((k) => _markRemoved(value[k], [...path, k], changes));
  else if (Array.isArray(value)) value.forEach((v, i) => _markRemoved(v, [...path, i], changes));
}

function _isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// ─── DOM annotation ───────────────────────────────────────────────────────────

export function applyDiffToGrid(container, changes) {
  clearDiffHighlights(container);
  if (changes.modified.has('') && !container.querySelector('[data-json-pointer=""]')) {
    const root = document.createElement('span');
    root.dataset.jsonPointer = '';
    root.dataset.diffRoot = '';
    root.textContent = 'root';
    container.prepend(root);
  }
  // Array indices stand in for records only when there is no separate value target.
  const targets = new Set(Array.from(container.querySelectorAll('[data-json-pointer]:not([data-row-index])'),
    element => element.dataset.jsonPointer));
  container.querySelectorAll('[data-json-pointer]').forEach((span) => {
    const path = span.getAttribute('data-json-pointer');
    if (span.hasAttribute('data-row-index') && targets.has(path)) return;
    let cls = null;
    if      (changes.added.has(path))    cls = 'diff-added';
    else if (changes.removed.has(path))  cls = 'diff-removed';
    else if (changes.modified.has(path)) cls = 'diff-modified';
    if (cls) {
      span.classList.add(cls);
      if (cls === 'diff-modified') {
        const before = changes.before?.get(path);
        if (before !== undefined) {
          span.setAttribute('data-diff-before', before);
          span.setAttribute('title', `Was: ${before}`);
        }
      }
      const td = span.closest('td');
      if (td) td.classList.add(cls);
    }
  });
}

export function clearDiffHighlights(container) {
  container.querySelector('[data-diff-root]')?.remove();
  container
    .querySelectorAll('.diff-added, .diff-removed, .diff-modified')
    .forEach((el) => {
      el.classList.remove('diff-added', 'diff-removed', 'diff-modified');
      if (el.hasAttribute('data-diff-before')) {
        el.removeAttribute('data-diff-before');
        el.removeAttribute('title');
      }
    });
}
