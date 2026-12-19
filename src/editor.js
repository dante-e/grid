import {
  EditorView,
  keymap,
  highlightActiveLine,
  lineNumbers,
  drawSelection,
} from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { xml } from '@codemirror/lang-xml';
import {
  indentOnInput,
  bracketMatching,
  syntaxHighlighting,
  defaultHighlightStyle,
  HighlightStyle,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { linter, lintGutter } from '@codemirror/lint';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';

// ─── Graphite theme ────────────────────────────────────────────────────────────
const graphiteTheme = EditorView.theme(
  {
    '&':                     { backgroundColor: '#101011', color: '#f8f8f2', height: '100%' },
    '.cm-content':           { caretColor: '#f8f8f2' },
    '.cm-scroller':          { fontFamily: '"IBM Plex Mono", monospace', fontSize: '13px', overflow: 'auto' },
    '.cm-gutters':           { backgroundColor: '#171719', borderRight: '1px solid #2d2d30', color: '#96969d' },
    '.cm-activeLineGutter':  { backgroundColor: '#39393d55' },
    '.cm-activeLine':        { backgroundColor: '#39393d22' },
    '.cm-selectionBackground, .cm-focused .cm-selectionBackground, ::selection':
                             { backgroundColor: '#39393d !important' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#f8f8f2' },
    '.cm-matchingBracket':   { outline: '1px solid #e7e2d544', color: 'inherit' },
    '.cm-lintRange-error':   { backgroundImage: 'none', borderBottom: '1px dashed #ff5555' },
    '.cm-tooltip':           { backgroundColor: '#39393d', border: '1px solid #96969d', color: '#f8f8f2' },
  },
  { dark: true },
);

// ─── Light theme ─────────────────────────────────────────────────────────────
const lightTheme = EditorView.theme(
  {
    '&':                     { backgroundColor: '#f8f8f8', color: '#333', height: '100%' },
    '.cm-content':           { caretColor: '#333' },
    '.cm-scroller':          { fontFamily: '"IBM Plex Mono", monospace', fontSize: '13px', overflow: 'auto' },
    '.cm-gutters':           { backgroundColor: '#f0f0f0', borderRight: '1px solid #ddd', color: '#aaa' },
    '.cm-activeLineGutter':  { backgroundColor: '#e0e0e0' },
    '.cm-activeLine':        { backgroundColor: '#e8e8e822' },
    '.cm-selectionBackground, .cm-focused .cm-selectionBackground, ::selection':
                             { backgroundColor: '#c8c8c8 !important' },
  },
  { dark: false },
);

// ─── Graphite syntax highlight style ─────────────────────────────────────────
const graphiteHighlight = HighlightStyle.define([
  // JSON property keys ("key":)
  { tag: tags.propertyName,           color: '#aabbd1' },
  // String values
  { tag: tags.string,                 color: '#e7e2d5' },
  // Numbers
  { tag: tags.number,                 color: '#c4cbd6' },
  // true / false
  { tag: tags.bool,                   color: '#a1c9b6' },
  // null
  { tag: tags.null,                   color: '#c8a89e' },
  // Punctuation  {} [] : ,
  { tag: tags.punctuation,            color: '#f8f8f2' },
  { tag: tags.bracket,                color: '#f8f8f2' },
  // Anything else: plain text
  { tag: tags.content,                color: '#f8f8f2' },
]);

const themeCompartment    = new Compartment();
const syntaxCompartment   = new Compartment();
const languageCompartment = new Compartment();
const readOnlyCompartment = new Compartment();

function _jsonLanguageExtensions() {
  return [json(), lintGutter(), linter(jsonParseLinter())];
}

function _xmlLanguageExtensions() {
  return [xml()];
}

function buildExtensions(onChangeCb, theme = 'dark') {
  return [
    history(),
    drawSelection(),
    lineNumbers(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    syntaxCompartment.of(
      theme === 'dark'
        ? syntaxHighlighting(graphiteHighlight)
        : syntaxHighlighting(defaultHighlightStyle, { fallback: true })
    ),
    languageCompartment.of(_jsonLanguageExtensions()),
    readOnlyCompartment.of(EditorState.readOnly.of(false)),
    highlightActiveLine(),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...completionKeymap,
      indentWithTab,
    ]),
    themeCompartment.of(theme === 'dark' ? graphiteTheme : lightTheme),
    ...(onChangeCb
      ? [EditorView.updateListener.of((u) => { if (u.docChanged) onChangeCb(u.state.doc.toString()); })]
      : []),
  ];
}

// ─── EditorWrapper ────────────────────────────────────────────────────────────
export class EditorWrapper {
  constructor(mountEl, initialValue = '', onChangeCb, theme = 'dark') {
    this._onChangeCb = onChangeCb;
    const state = EditorState.create({
      doc: initialValue,
      extensions: buildExtensions(onChangeCb, theme),
    });
    this._view = new EditorView({ state, parent: mountEl });
  }

  getValue() {
    return this._view.state.doc.toString();
  }

  setValue(value) {
    if (this._view.state.doc.toString() === value) return;
    this._view.dispatch({
      changes: { from: 0, to: this._view.state.doc.length, insert: value },
    });
  }

  setTheme(isDark) {
    this._view.dispatch({
      effects: [
        themeCompartment.reconfigure(isDark ? graphiteTheme : lightTheme),
        syntaxCompartment.reconfigure(
          isDark
            ? syntaxHighlighting(graphiteHighlight)
            : syntaxHighlighting(defaultHighlightStyle, { fallback: true })
        ),
      ],
    });
  }

  setLanguage(format) {
    this._view.dispatch({
      effects: [
        languageCompartment.reconfigure(
          format === 'xml' ? _xmlLanguageExtensions() : _jsonLanguageExtensions()
        ),
      ],
    });
  }

  setReadOnly(bool) {
    this._view.dispatch({
      effects: [readOnlyCompartment.reconfigure(EditorState.readOnly.of(bool))],
    });
  }

  focus() { this._view.focus(); }

  destroy() { this._view.destroy(); }
}
