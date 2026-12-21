import { parseJSON, stringifyJSON } from './json.js';
import { DocumentWorker, WORKER_THRESHOLD } from './large.js';
import { documentTabs } from './tabs.js';
import { JSONGrid } from './JSONGrid.js';
import { DOMHelper } from './DOMHelper.js';
import { lockPath, state, setCurrentData, setMode, setTheme, resetPathState, setInputFormat, setRawOriginal } from './state.js';
import { Inspector, describe } from './inspect.js';
import { copyShareURL, restoreDocument, saveSession, clearSession } from './url.js';
import { downloadSource, downloadJSON, downloadCSV, copyJSONToClipboard, downloadXML } from './export.js';
import { computePathChanges, buildDiffDisplayData, applyDiffToGrid, clearDiffHighlights } from './diff.js';
import { inferSchema, summarizeSchema } from './schema.js';

import { XMLParser } from 'fast-xml-parser';
import { createXMLBuilder } from './xml.js';
import exampleOrders from '../docs/orders.json?raw';

// ─── SAMPLE ───────────────────────────────────────────────────────────────────

const SAMPLE = JSON.stringify({
  squadName: 'Super hero squad',
  homeTown: 'Metro City',
  formed: 2016,
  secretBase: 'Super tower',
  active: true,
  members: [
    { index: 0, isActive: false, age: 21, eyeColor: 'blue',  name: 'Bentley Clayton', gender: 'male'   },
    { index: 1, isActive: false, age: 23, eyeColor: 'blue',  name: 'Lela Ramos',      gender: 'female' },
    { index: 2, isActive: true,  age: 38, eyeColor: 'green', name: 'Milagros Becker', gender: 'female' },
    { index: 3, isActive: false, age: 30, eyeColor: 'brown', name: 'Mccoy Barrera',   gender: 'male'   },
    { index: 4, isActive: false, age: 35, eyeColor: 'brown', name: 'Morton Bennett',  gender: 'male'   },
    { index: 5, isActive: true,  age: 20, eyeColor: 'blue',  name: 'Acosta Bird',     gender: 'male'   },
  ],
}, null, 2);

// ─── DOM REFS ─────────────────────────────────────────────────────────────────

const editorMount   = document.getElementById('editor-cm');
const editorLeft    = document.getElementById('editor-left');
const editorRight   = document.getElementById('editor-right');
const editorSingle  = document.getElementById('editor-single');
const editorDual    = document.getElementById('editor-dual');
const editorPanel   = document.getElementById('editor-panel');
const container     = document.getElementById('container');
const pathDisplay   = document.getElementById('json-path-display');
const dropOverlay   = document.getElementById('drop-overlay');
const exportMenu    = document.getElementById('export-menu');
const searchInput   = document.getElementById('search-input');
const searchClear   = document.getElementById('search-clear');
const searchCount   = document.getElementById('search-count');
const btnTheme      = document.getElementById('btn-theme');
const xmlBadge      = document.getElementById('xml-badge');
const focusBar      = document.getElementById('focus-bar');
const focusBreadcrumb = document.getElementById('focus-breadcrumb');

// ─── MAIN EDITOR ──────────────────────────────────────────────────────────────

let _focusPath = [];

const byId = id => document.getElementById(id);
const source = byId('source');
const tools = byId('tools');
const manual = byId('manual');
let inspector, editor, EditorWrapper, searchTimer;
let raw = '';
let previous = null;
let title = 'Sample';
let hasData = false;

// Keep the editor and its parsing extensions off the initial grid path.
const mainEditor = {
  getValue: () => editor?.getValue() ?? raw,
  setValue(value) {
    raw = value;
    if (!editorPanel.classList.contains('shown') && editor) {
      editor.destroy();
      editor = null;
    }
    editor?.setValue(value);
  },
  setLanguage(language) { editor?.setLanguage(language); },
  setReadOnly(readOnly) { editor?.setReadOnly(readOnly); },
  setTheme(dark) { editor?.setTheme(dark); },
};

async function showSource(open) {
  source.setAttribute('aria-expanded', String(open));
  editorPanel.classList.toggle('shown', open);
  if (!open) return;
  EditorWrapper ??= (await import('./editor.js')).EditorWrapper;
  if (!editorPanel.classList.contains('shown')) return;
  if (!editor) {
    editor = new EditorWrapper(editorMount, raw, undefined, state.theme);
    editor.setLanguage(state.inputFormat);
    editor.setReadOnly(state.inputFormat === 'xml');
  }
}

let remote = null;
let loading = null;
let revision = 0;

function cancelLoad() {
  revision++;
  loading?.close();
  loading = null;
  container.removeAttribute('aria-busy');
}

// Full-document tools must never serialize a sparse page.
function completeData() {
  return remote ? parseJSON(raw) : state.currentData;
}

function materializeForEdit() {
  if (!remote) return;
  const full = completeData();
  remote.close();
  remote = null;
  inspector.remote = null;
  inspector.generation++;
  setCurrentData(full);
  inspector.data = _valueAtPath(_focusPath);
}

let diffLeftEditor  = null;
let diffRightEditor = null;
let _runDiffBound   = null;
let _diffMatchEls   = [];
let _diffIdx        = -1;

// ─── SCHEMA STATE ───────────────────────────────────────────────────────────
let _fullSchema = null;

// ─── GRID RENDER ─────────────────────────────────────────────────────────────

/**
 * Full render: updates state and rebuilds the DOM from canonical data.
 * Call this whenever new data is loaded (paste, file drop, URL, diff).
 */
function renderGrid(data) {
  setCurrentData(data);
  resetPathState();
  _focusPath = [];
  _renderDOM(data);
}

/**
 * DOM-only render: rebuilds the grid from `data` without touching state.currentData.
 */
function _renderDOM(data) {
  resetSearch();
  byId('actions').hidden = true;
  if (inspector) inspector.generation++;
  JSONGrid.resetInstanceCounter();
  inspector = null;
  if (state.mode === 'diff') {
    new JSONGrid(data, container).render();
    container.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
  } else {
    inspector = new Inspector(data, container, _focusPath, updated => {
      setCurrentData(updated);
      inspector.data = _valueAtPath(_focusPath);
      const json = stringifyJSON(updated, raw.length >= WORKER_THRESHOLD ? 0 : 2);
      _exitXMLMode();
      mainEditor.setValue(json);
      saveSession(json, _focusPath);
      if (!byId('schema-panel').classList.contains('hidden')) refreshSchemaPanel();
      if (searchInput.value) runSearch();
      else inspector.draw();
    });
    inspector.beforeCommit = materializeForEdit;
    inspector.remote = remote;
    inspector.draw();
  }
  container.scrollTo(0, 0);
  byId('summary').textContent = describe(data);
  _renderFocusBar();
  // Keep schema panel in sync if it's currently open.
  if (!document.getElementById('schema-panel')?.classList.contains('hidden')) {
    refreshSchemaPanel();
  }
}

function _valueAtPath(path, value = state.currentData) {
  for (const segment of path) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
}

async function _focus(path) {
  let value;
  if (remote) {
    const current = inspector;
    const generation = ++current.generation;
    try { value = await remote.request({path}); }
    catch (error) {
      if (error.name !== 'AbortError') showToast(error.message, 'error');
      return false;
    }
    if (current !== inspector || generation !== current.generation) return false;
  } else value = _valueAtPath(path);
  if (value === undefined) return false;
  _focusPath = path;
  resetPathState();
  _renderDOM(value);
  saveSession(raw, _focusPath);
  return true;
}

function _renderFocusBar() {
  if (!focusBar || !focusBreadcrumb) return;
  focusBar.classList.toggle('hidden', _focusPath.length === 0);
  focusBreadcrumb.innerHTML = '';

  ['root', ..._focusPath].forEach((label, index) => {
    if (index > 0) {
      const separator = document.createElement('span');
      separator.className = 'focus-separator';
      separator.textContent = '\u203a';
      separator.setAttribute('aria-hidden', 'true');
      focusBreadcrumb.appendChild(separator);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-inline focus-crumb';
    button.textContent = String(label);
    button.dataset.jsonSegments = JSON.stringify(_focusPath.slice(0, index));
    focusBreadcrumb.appendChild(button);
  });
}

container?.addEventListener('click', (event) => {
  const button = event.target.closest('.focus-node');
  if (!button || state.mode !== 'normal') return;
  event.stopPropagation();
  _focus(JSON.parse(button.dataset.jsonSegments));
});

focusBreadcrumb?.addEventListener('click', (event) => {
  const button = event.target.closest('.focus-crumb');
  if (button) _focus(JSON.parse(button.dataset.jsonSegments));
});

// ─── SCHEMA ───────────────────────────────────────────────────────────────────

/** Rebuild the schema table from state.currentData and cache the full schema. */
async function refreshSchemaPanel() {
  const panel = document.getElementById('schema-panel');
  if (!panel || !hasData) return;
  const target = remote;
  _fullSchema = null;
  panel.querySelector('tbody').replaceChildren();
  try {
    const schema = target ? await target.request({schema:true}) : inferSchema(state.currentData);
    if (target !== remote) return;
    _fullSchema = schema;
  } catch (error) {
    if (error.name !== 'AbortError') showToast('Could not infer schema.', 'error');
    return;
  }
  const rows = summarizeSchema(_fullSchema);

  const tbody = panel.querySelector('.schema-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  rows.forEach(({ path, depth, types, nullable }) => {
    const tr = document.createElement('tr');

    const pathTd = document.createElement('td');
    pathTd.style.paddingLeft = `${8 + depth * 14}px`;
    pathTd.textContent = path;

    const typesTd = document.createElement('td');
    if (types.length === 0) {
      typesTd.textContent = '-';
    } else {
      types.forEach((type) => {
        const span = document.createElement('span');
        span.className = `type-badge type-${type}`;
        span.textContent = type;
        typesTd.appendChild(span);
      });
    }

    const nullTd = document.createElement('td');
    nullTd.className = 'nullable-cell';
    nullTd.textContent = nullable ? '✓' : '';

    tr.appendChild(pathTd);
    tr.appendChild(typesTd);
    tr.appendChild(nullTd);
    tbody.appendChild(tr);
  });
}

document.getElementById('btn-schema')?.addEventListener('click', () => {
  const panel = document.getElementById('schema-panel');
  if (!panel) return;
  const isHidden = panel.classList.contains('hidden');
  panel.classList.toggle('hidden');
  document.getElementById('btn-schema')?.classList.toggle('active', isHidden);
  if (isHidden) {
    if (!hasData) {
      showToast('Render a grid first to infer schema.', 'error');
      panel.classList.add('hidden');
      document.getElementById('btn-schema')?.classList.remove('active');
      return;
    }
    refreshSchemaPanel();
  }
});

document.getElementById('btn-schema-close')?.addEventListener('click', () => {
  document.getElementById('schema-panel')?.classList.add('hidden');
  document.getElementById('btn-schema')?.classList.remove('active');
});

document.getElementById('btn-copy-schema')?.addEventListener('click', async () => {
  if (!_fullSchema) {
    showToast('No schema to copy \u2014 open the schema panel first.', 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(JSON.stringify(_fullSchema, null, 2));
    flashBtn('btn-copy-schema', 'copied!');
  } catch {
    showToast('Clipboard unavailable.', 'error');
  }
});

// ─── XML HELPERS ─────────────────────────────────────────────────────────────

/** Returns true if the trimmed string looks like XML markup. */
function looksLikeXML(str) {
  const s = str.trimStart();
  return s.startsWith('<?xml') || /^<[A-Za-z]/.test(s);
}

/** Shared XMLParser instance. */
const _xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseAttributeValue: true,
  parseTagValue: true,
  isArray: () => false,
  trimValues: true,
});

/** Shared XMLBuilder instance (used for formatting and XML export). */
const _xmlBuilder = createXMLBuilder();

/** Parse an XML string into a plain JS object tree. */
function _parseXML(xmlStr) {
  return _xmlParser.parse(xmlStr, true);
}

/** Pretty-print an XML string by round-tripping through the parser. */
function _formatXML(xmlStr) {
  return _xmlBuilder.build(_parseXML(xmlStr));
}

/** Activate XML mode: switch editor language, show badge. */
function _enterXMLMode(rawXml) {
  setInputFormat('xml');
  setRawOriginal(rawXml);
  mainEditor.setLanguage('xml');
  mainEditor.setReadOnly(true);
  xmlBadge?.classList.remove('hidden');
}

/** Deactivate XML mode: switch editor language back, hide badge. */
function _exitXMLMode() {
  setInputFormat('json');
  setRawOriginal(null);
  mainEditor.setLanguage('json');
  mainEditor.setReadOnly(false);
  xmlBadge?.classList.add('hidden');
}


async function parseAndRender(text, label = 'Pasted', remember = true) {
  cancelLoad();
  const ticket = revision;
  if (!text?.trim()) { showToast('Paste JSON or XML first.', 'error'); return false; }
  const xml = looksLikeXML(text);
  let data;
  try {
    if (!xml && text.length >= WORKER_THRESHOLD && typeof Worker !== 'undefined') {
      container.setAttribute('aria-busy', 'true');
      byId('summary').textContent = 'Reading JSON…';
      resetSearch();
      loading = new DocumentWorker();
      data = await loading.request({ text });
      if (ticket !== revision) return false;
    } else data = xml ? _parseXML(text) : parseJSON(text);
  } catch (error) {
    if (ticket !== revision) return false;
    cancelLoad();
    byId('summary').textContent = inspector ? describe(inspector.data) : '';
    manual.showModal();
    manual.querySelector('textarea').value = text;
    manual.querySelector('textarea').focus();
    byId('input-error').textContent = error.message;
    return false;
  }
  container.removeAttribute('aria-busy');
  const pendingQuery = loading ? searchInput.value : '';
  remote?.close();
  remote = loading;
  loading = null;
  if (remember) showSource(false);
  if (remember && hasData && raw !== text) previous = { raw, title };
  byId('undo').hidden = !previous;
  if (state.mode === 'diff') exitDiff(false);
  if (xml) _enterXMLMode(text);
  else _exitXMLMode();
  mainEditor.setValue(text);
  hasData = true;
  title = label;
  byId('filename').textContent = label;
  renameTab(label);
  renderGrid(data);
  if (pendingQuery) {
    searchInput.value = pendingQuery;
    runSearch();
  }
  manual.close();
  if (remember) saveSession(text, []);
  return true;
}

async function undoPaste() {
  if (!previous) return;
  const saved = previous;
  previous = null;
  if (await parseAndRender(saved.raw, saved.title, false)) saveSession(raw, []);
}

function showToast(msg, type = 'info') {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    document.body.appendChild(toast);
  }
  toast.setAttribute('role', 'status');
  toast.textContent = msg;
  toast.className = `toast show ${type}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('show'), 3000);
}

// ─── TOOLBAR ─────────────────────────────────────────────────────────────────

document.getElementById('btn-grid')?.addEventListener('click', () => {
  parseAndRender(mainEditor.getValue(), 'Edited');
});

document.getElementById('btn-format')?.addEventListener('click', () => {
  if (state.inputFormat === 'xml') {
    try {
      editor.setValue(_formatXML(mainEditor.getValue()));
    } catch {
      showToast('Cannot format \u2014 invalid XML.', 'error');
    }
    return;
  }
  try {
    editor.setValue(stringifyJSON(parseJSON(mainEditor.getValue()), 2));
  } catch {
    showToast('Cannot format: invalid JSON.', 'error');
  }
});

byId('btn-clear').onclick = () => clearDocument(true);

function clearDocument(remember) {
  cancelLoad();
  remote?.close();
  remote = null;
  if (state.mode === 'diff') exitDiff(false);
  if (remember && hasData) previous = { raw, title };
  if (remember) {
    title = 'Untitled';
    renameTab(title);
  }
  byId('undo').hidden = !previous;
  hasData = false;
  setCurrentData(null);
  resetPathState();
  resetSearch();
  if (inspector) inspector.generation++;
  inspector = null;
  _exitXMLMode();
  mainEditor.setValue('');
  container.textContent = 'Paste JSON or XML, or drop a file here.';
  byId('summary').textContent = '';
  byId('root-transpose')?.remove();
  byId('filename').textContent = '';
  byId('copy-value').hidden = true;
  byId('schema-panel').classList.add('hidden');
  pathDisplay.textContent = 'x';
  _focusPath = [];
  _renderFocusBar();
  clearSession();
}

function snapshotDocument() {
  return {
    raw, title, previous, path: _focusPath, draft: mainEditor.getValue(),
    open: editorPanel.classList.contains('shown'),
  };
}

async function restoreTab(tab) {
  showSource(false);
  clearDocument(false);
  previous = tab.previous ?? null;
  byId('undo').hidden = !previous;
  title = tab.title;
  if (tab.raw) {
    if (!await parseAndRender(tab.raw, title, false)) return;
    if (tab.path.length && !await _focus(tab.path)) return;
    saveSession(raw, _focusPath);
  }
  const ticket = revision;
  if (tab.open || tab.draft !== tab.raw) {
    await showSource(true);
    if (ticket !== revision) return;
    editor?.setValue(tab.draft);
    if (!tab.open) showSource(false);
  }
}

const renameTab = documentTabs(byId('documents'), byId('new-document'), snapshotDocument, restoreTab);


byId('btn-paste').onclick = async () => {
  const ticket = revision;
  let text;
  try { text = await navigator.clipboard.readText(); } catch { /* Keyboard fallback below. */ }
  if (ticket !== revision) return;
  if (text) parseAndRender(text);
  else {
    byId('input-error').textContent = '';
    manual.querySelector('textarea').value = '';
    manual.showModal();
    manual.querySelector('textarea').focus();
  }
};

document.getElementById('btn-unlock-xml')?.addEventListener('click', () => {
  const json = stringifyJSON(state.currentData, 2);
  _exitXMLMode();
  mainEditor.setValue(json);
  saveSession(json, _focusPath);
});

// Share
document.getElementById('btn-share')?.addEventListener('click', async () => {
  try {
    if (!hasData) return showToast('Load a document first.');
    if (raw.length > 100000) return showToast('Too large for a link. Export JSON instead.');
    await copyShareURL(raw, _focusPath);
    showToast('Link copied');
  } catch {
    showToast('Link too large or clipboard unavailable. Export JSON instead.', 'error');
  }
});

// Export dropdown
exportMenu?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-export]');
  if (!btn) return;

  if (!hasData) { showToast('Nothing to export. Render a grid first.', 'error'); return; }
  const fmt = btn.dataset.export;
  if (remote && !_focusPath.length) {
    if (fmt === 'json') return downloadSource(raw);
    if (fmt === 'clipboard') return copy(raw);
  }
  const data = _valueAtPath(_focusPath, completeData());
  if (fmt === 'json')      downloadJSON(data);
  if (fmt === 'csv')       downloadCSV(data);
  if (fmt === 'xml')       downloadXML(data);
  if (fmt === 'clipboard') {
    copyJSONToClipboard(data)
      .then(() => showToast('JSON copied'))
      .catch(() => showToast('Clipboard unavailable.', 'error'));
  }
});



// ─── DIFF MODE ───────────────────────────────────────────────────────────────

document.getElementById('btn-diff')?.addEventListener('click', () => {
  state.mode === 'normal' ? enterDiff() : exitDiff();
});

async function enterDiff() {
  await showSource(true);
  if (state.mode === 'diff') return;
  document.body.classList.add('diff-mode');
  if (inspector) inspector.generation++;
  inspector = null;
  byId('leave-diff').hidden = false;
  byId('schema-panel').classList.add('hidden');
  resetSearch();
  _focusPath = [];
  _renderFocusBar();
  setMode('diff');
  editorSingle.classList.add('hidden');
  editorDual.classList.remove('hidden');
  const btnDiff = document.getElementById('btn-diff');
  btnDiff.textContent = 'Exit diff';
  btnDiff.classList.add('active');
  const cur = mainEditor.getValue();
  const lang = state.inputFormat;
  diffLeftEditor  = new EditorWrapper(editorLeft,  cur, undefined, state.theme);
  diffRightEditor = new EditorWrapper(editorRight, cur, undefined, state.theme);
  if (lang === 'xml') {
    diffLeftEditor.setLanguage('xml');
    diffRightEditor.setLanguage('xml');
  }
  _runDiffBound = runDiff;
  document.getElementById('btn-run-diff')?.addEventListener('click', _runDiffBound);
}

function exitDiff(restore = true) {
  document.body.classList.remove('diff-mode');
  byId('leave-diff').hidden = true;
  showSource(false);
  setMode('normal');
  editorSingle.classList.remove('hidden');
  editorDual.classList.add('hidden');
  const btnDiff = document.getElementById('btn-diff');
  btnDiff.textContent = 'Compare documents';
  btnDiff.classList.remove('active');
  diffLeftEditor?.destroy();  diffLeftEditor  = null;
  diffRightEditor?.destroy(); diffRightEditor = null;
  if (_runDiffBound) {
    document.getElementById('btn-run-diff')?.removeEventListener('click', _runDiffBound);
    _runDiffBound = null;
  }
  clearDiffHighlights(container);
  document.getElementById('diff-legend')?.remove();
  _diffMatchEls = [];
  _diffIdx = -1;
  if (restore && hasData) parseAndRender(raw, title, false);
  else container.replaceChildren();
}

function runDiff() {
  if (!diffLeftEditor || !diffRightEditor) return;
  try {
    const leftStr  = diffLeftEditor.getValue();
    const rightStr = diffRightEditor.getValue();

    // Auto-detect XML or JSON for each panel independently
    const leftIsXML  = looksLikeXML(leftStr);
    const rightIsXML = looksLikeXML(rightStr);
    const left  = leftIsXML  ? _parseXML(leftStr)  : parseJSON(leftStr);
    const right = rightIsXML ? _parseXML(rightStr) : parseJSON(rightStr);

    // Keep each panel's syntax highlighting in sync with its content format
    diffLeftEditor.setLanguage?.(leftIsXML ? 'xml' : 'json');
    diffRightEditor.setLanguage?.(rightIsXML ? 'xml' : 'json');

    const changes = computePathChanges(left, right);
    setCurrentData(right);
    resetPathState();
    _renderDOM(buildDiffDisplayData(left, right));
    applyDiffToGrid(container, changes);

    // Expand all ancestors of changed nodes so they’re visible immediately
    container.querySelectorAll('.diff-added, .diff-removed, .diff-modified').forEach((el) => {
      _expandAncestors(el);
    });

    // Build navigation list in DOM order; querySelectorAll guarantees this.
    _diffMatchEls = [...container.querySelectorAll(
      'span.diff-added, span.diff-removed, span.diff-modified'
    )];
    _diffIdx = _diffMatchEls.length > 0 ? 0 : -1;

    _showDiffLegend(changes);
    _goToDiff(); // jump to first change
  } catch {
    showToast('Both panels must contain valid JSON or XML.', 'error');
  }
}

function _showDiffLegend(changes) {
  document.getElementById('diff-legend')?.remove();
  const total = changes.added.size + changes.removed.size + changes.modified.size;
  const legend = document.createElement('div');
  legend.id = 'diff-legend';

  // Navigation controls (only when there are changes)
  const navHtml = total > 0
    ? `<button class="diff-nav-btn" id="diff-prev" aria-label="Previous change">↑</button>` +
      `<span class="diff-nav-counter" id="diff-nav-counter">${_diffIdx + 1}/${_diffMatchEls.length}</span>` +
      `<button class="diff-nav-btn" id="diff-next" aria-label="Next change">↓</button>`
    : '';

  legend.innerHTML =
    navHtml +
    `<span class="pill added">+${changes.added.size} added</span>` +
    `<span class="pill removed">&#8722;${changes.removed.size} removed</span>` +
    `<span class="pill modified">~${changes.modified.size} modified</span>` +
    `<span class="pill total">${total} change${total !== 1 ? 's' : ''}</span>`;

  container.parentElement?.insertBefore(legend, container);

  document.getElementById('diff-prev')?.addEventListener('click', _diffPrev);
  document.getElementById('diff-next')?.addEventListener('click', _diffNext);
}

function _goToDiff() {
  // Remove previous active highlight
  container.querySelectorAll('.diff-nav-active')
    .forEach((el) => el.classList.remove('diff-nav-active'));
  if (_diffIdx < 0 || !_diffMatchEls[_diffIdx]) return;
  const el = _diffMatchEls[_diffIdx];
  el.classList.add('diff-nav-active');
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const counter = document.getElementById('diff-nav-counter');
  if (counter) counter.textContent = `${_diffIdx + 1}/${_diffMatchEls.length}`;
}

function _diffNext() {
  if (!_diffMatchEls.length) return;
  _diffIdx = (_diffIdx + 1) % _diffMatchEls.length;
  _goToDiff();
}

function _diffPrev() {
  if (!_diffMatchEls.length) return;
  _diffIdx = (_diffIdx - 1 + _diffMatchEls.length) % _diffMatchEls.length;
  _goToDiff();
}

// ─── THEME ────────────────────────────────────────────────────────────────────

function applyTheme(theme) {
  document.body.classList.toggle('light-mode', theme === 'light');
  setTheme(theme);
  mainEditor.setTheme(theme === 'dark');
  diffLeftEditor?.setTheme(theme === 'dark');
  diffRightEditor?.setTheme(theme === 'dark');
  if (btnTheme) btnTheme.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
}

btnTheme?.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

// ─── PATH PANEL ──────────────────────────────────────────────────────────────


function resetSearch() {
  clearTimeout(searchTimer);
  searchInput.value = '';
  searchCount.textContent = '';
  for (const id of ['search-clear', 'search-prev', 'search-next', 'filter']) byId(id).hidden = true;
}
async function runSearch() {
  clearTimeout(searchTimer);
  const q = searchInput.value;
  if (loading) return;
  searchClear.hidden = byId('filter').hidden = !q;
  try {
    if (remote && q) searchCount.textContent = 'Searching…';
    await inspector?.search(q, byId('scope').value, byId('filter').ariaPressed === 'true');
  } catch (error) {
    if (error.name !== 'AbortError') showToast(error.message, 'error');
  }
}
searchInput.oninput = () => {
  clearTimeout(searchTimer);
  if (inspector) inspector.generation++;
  searchTimer = setTimeout(runSearch, 40);
};
searchClear.onclick = () => { searchInput.value = ''; runSearch(); searchInput.focus(); };
byId('scope').onchange = runSearch;
byId('filter').onclick = e => {
  e.currentTarget.ariaPressed = String(e.currentTarget.ariaPressed !== 'true');
  runSearch();
};
byId('search-next').onclick = () => inspector?.jump(1);
byId('search-prev').onclick = () => inspector?.jump(-1);
searchInput.onkeydown = e => {
  if (e.key === 'Enter') inspector?.jump(e.shiftKey ? -1 : 1);
  if (e.key === 'Escape') { searchClear.click(); searchInput.blur(); }
};
for (const id of ['expand', 'collapse']) byId(id).onclick = () => {
  if (!inspector) return;
  inspector.expanded.clear();
  inspector.columns.clear();
  inspector.deep.clear();
  inspector.mode = id === 'expand' ? 'all' : 'closed';
  if (searchInput.value) searchClear.click();
  else inspector.draw();
};

function _expandAncestors(el) {
  let p = el.parentElement;
  while (p) {
    if (p.classList.contains(DOMHelper.TABLE_SHRINKED_CLASSNAME)) {
      p.classList.remove(DOMHelper.TABLE_SHRINKED_CLASSNAME);
      const exp = p.previousElementSibling;
      if (exp?.classList.contains('expander')) {
        const tog = exp.querySelector('.expander-toggle');
        if (tog) tog.textContent = '[-]';
      }
    }
    p = p.parentElement;
  }
}

// ─── DRAG & DROP ─────────────────────────────────────────────────────────────

let _dragCount = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  _dragCount++;
  dropOverlay?.classList.add('visible');
});

document.addEventListener('dragleave', () => {
  if (--_dragCount <= 0) { _dragCount = 0; dropOverlay?.classList.remove('visible'); }
});

document.addEventListener('dragover', (e) => e.preventDefault());

document.addEventListener('drop', (e) => {
  e.preventDefault();
  _dragCount = 0;
  dropOverlay?.classList.remove('visible');
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  const isJSON = file.name.endsWith('.json') || file.type === 'application/json';
  const isXML  = file.name.endsWith('.xml')  || file.type === 'application/xml' || file.type === 'text/xml';
  if (!isJSON && !isXML) {
    showToast('Drop a .json or .xml file.', 'error'); return;
  }
  readFile(file);
});

function readFile(file) {
  cancelLoad();
  const ticket = revision;
  const reader = new FileReader();
  reader.onload = (ev) => {
    if (ticket !== revision) return;
    const content = ev.target?.result;
    parseAndRender(content, file.name);
  };
  reader.onerror = () => showToast('Could not read file.', 'error');
  reader.readAsText(file);
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function flashBtn(id, label, dur = 1500) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const orig = btn.textContent;
  btn.textContent = label;
  setTimeout(() => (btn.textContent = orig), dur);
}


function menu(open) {
  tools.hidden = !open;
  byId('more').ariaExpanded = String(open);
}
byId('more').onclick = () => menu(tools.hidden);
document.addEventListener('click', e => {
  if (!e.target.closest('#more') && (!tools.contains(e.target) || e.target.closest('button'))) menu(false);
});
source.onclick = () => showSource(!editorPanel.classList.contains('shown'));
byId('leave-diff').onclick = () => exitDiff();
byId('open-file').onclick = () => byId('file').click();
byId('file').onchange = e => {
  if (e.target.files[0]) readFile(e.target.files[0]);
  e.target.value = '';
};
byId('undo').onclick = undoPaste;
byId('sample').onclick = () => parseAndRender(SAMPLE, 'Sample');
byId('manual-apply').onclick = () => parseAndRender(manual.querySelector('textarea').value);
const editing = target => target.closest('input, textarea, select, [contenteditable=true], [contenteditable=plaintext-only], .cm-editor');
document.addEventListener('paste', e => {
  if (state.mode !== 'normal' || manual.open) return;
  const text = e.clipboardData?.getData('text/plain');
  if (!text) return;
  if (editing(e.target)) {
    // Pasting a response while the search box has focus is a common workflow.
    if (e.target !== searchInput || !/^(?:\{|\[|<[A-Za-z?])/.test(text.trimStart())) return;
    searchInput.blur();
  }
  e.preventDefault();
  parseAndRender(text);
});

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    showToast('Copied');
  } catch { showToast('Clipboard access unavailable.', 'error'); }
}
byId('copy-path-button').onclick = () => copy(pathDisplay.textContent);
byId('copy-value').onclick = () => {
  const span = state.lockedCell?.querySelector('[data-json-path]');
  if (span) copy(span.textContent);
};
document.addEventListener('click', () => {
  byId('copy-value').hidden = !state.pathLocked;
});
const actions = byId('actions');
container.addEventListener('contextmenu', e => {
  const value = e.target.closest('[data-json-path]');
  if (!inspector || !value || value.isContentEditable) return;
  e.preventDefault();
  lockPath(value.closest('td'));
  pathDisplay.textContent = value.dataset.jsonPath;
  byId('copy-value').hidden = false;
  const path = JSON.parse(value.dataset.jsonSegments);
  const parent = path.slice(0, -1);
  actions.querySelector('[data-action=edit]').hidden = state.inputFormat === 'xml';
  actions.querySelector('[data-action=record]').hidden = !path.length;
  actions.querySelector('[data-action=focus]').hidden = parent.length <= _focusPath.length;
  actions.hidden = false;
  actions.style.left = Math.max(4, Math.min(e.clientX, innerWidth - actions.offsetWidth - 6)) + 'px';
  actions.style.top = Math.max(4, Math.min(e.clientY, innerHeight - actions.offsetHeight - 6)) + 'px';
  actions.onclick = event => {
    const key = event.target.closest('button')?.dataset.action;
    actions.hidden = true;
    if (key === 'value') copy(value.textContent);
    if (key === 'path') copy(value.dataset.jsonPath);
    if (key === 'edit') edit(value);
    if (key === 'record') copy(stringifyJSON(_valueAtPath(parent, completeData()), 2));
    if (key === 'focus') _focus(parent);
  };
});
document.addEventListener('pointerdown', e => { if (!actions.contains(e.target)) actions.hidden = true; });
container.addEventListener('scroll', () => { actions.hidden = true; });

function edit(el) {
  if (!el || !inspector || state.inputFormat === 'xml') return;
  el.blur();
  el.contentEditable = 'plaintext-only';
  el.focus();
}
container.addEventListener('dblclick', e => edit(e.target.closest('[data-json-path]')));


document.addEventListener('keydown', e => {
  if (manual.open) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'Enter') {
    e.preventDefault();
    if (state.mode === 'diff') runDiff();
    else if (editorPanel.classList.contains('shown')) byId('btn-grid').click();
    return;
  }
  if (e.key === 'Escape') {
    actions.hidden = true;
    menu(false);
    byId('btn-schema-close').click();
  }
  if (editing(e.target) || state.mode !== 'normal') return;
  if (e.key === '/' && !mod) {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
  if (mod && e.key.toLowerCase() === 'z' && previous) {
    e.preventDefault();
    undoPaste();
  }
  if (mod && e.key.toLowerCase() === 'c' && state.pathLocked && !window.getSelection().toString()) {
    e.preventDefault();
    byId(e.shiftKey ? 'copy-path-button' : 'copy-value').click();
  }
  if (e.target.matches('[data-json-path]')) {
    if (e.key === 'Enter') e.target.click();
    if (e.key === 'F2') edit(e.target);
  }
});

applyTheme(state.theme);
async function start() {
  // The README example must not replace a document saved in this tab.
  if (location.hash === '#example') {
    return parseAndRender(exampleOrders, 'orders.json', false);
  }
  const ticket = revision;
  const initial = await restoreDocument();
  if (ticket !== revision) return;
  if (initial && await parseAndRender(initial.text, 'Restored', false)) {
    if (initial.path.length) await _focus(initial.path);
    else if (location.hash) saveSession(initial.text, []);
    showSource(true);
    return;
  }
  if (ticket !== revision && !manual.open) return;
  parseAndRender(SAMPLE, 'Sample', false);
  showSource(true);
}
start();

// A full response pasted over the untouched example replaces it in one step.
editorMount.addEventListener('paste', e => {
  if (title !== 'Sample' || editor?.getValue() !== SAMPLE || window.getSelection().toString()) return;
  const text = e.clipboardData?.getData('text/plain');
  if (!text) return;
  e.preventDefault();
  e.stopPropagation();
  editor.setValue(text);
}, true);
