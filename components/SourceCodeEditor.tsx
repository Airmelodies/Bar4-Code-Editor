/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useRef } from 'react';
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField
} from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers
} from '@codemirror/view';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language';
import { html } from '@codemirror/lang-html';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { tags } from '@lezer/highlight';

export interface SourceSearchState {
  query: string;
  activeIndex: number;
}

interface SourceCodeEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  wordWrap: boolean;
  collapseDataUris: boolean;
  onExpandDataUris?: () => void;
  searchQuery: string;
  activeMatchIndex: number;
  onSearchMatchesChange?: (count: number) => void;
  onRequestFind?: () => void;
}

const DATA_URI_REGEX = /data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,[A-Za-z0-9+/=]{100,}/gi;

function formatByteSize(charCount: number): string {
  const bytes = Math.round((charCount * 3) / 4);
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${bytes} B`;
}

class DataUriBadgeWidget extends WidgetType {
  constructor(
    readonly mime: string,
    readonly byteLabel: string,
    readonly onClickExpand?: () => void
  ) {
    super();
  }

  eq(other: DataUriBadgeWidget) {
    return other.mime === this.mime && other.byteLabel === this.byteLabel;
  }

  toDOM() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cm-data-uri-chip';
    btn.title = `Embedded ${this.mime} (${this.byteLabel}) — click to expand all data URIs`;
    btn.textContent = `data:${this.mime};base64,… · ${this.byteLabel}`;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onClickExpand?.();
    });
    return btn;
  }

  ignoreEvent() {
    return true;
  }
}

function createDataUriCollapsePlugin(onExpand?: () => void) {
  const buildDecorations = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.doc.sliceString(from, to);
      DATA_URI_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = DATA_URI_REGEX.exec(text)) !== null) {
        const start = from + match.index;
        const end = start + match[0].length;
        const mime = match[1] || 'image';
        const payloadStart = match[0].indexOf('base64,') + 7;
        const byteLabel = formatByteSize(Math.max(0, match[0].length - payloadStart));
        builder.add(
          start,
          end,
          Decoration.replace({
            widget: new DataUriBadgeWidget(mime, byteLabel, onExpand)
          })
        );
      }
    }
    return builder.finish();
  };

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    {
      decorations: (v) => v.decorations
    }
  );
}

// Search Highlight StateField
const setSearchEffect = StateEffect.define<SourceSearchState>();

const searchMatchMark = Decoration.mark({ class: 'cm-source-search-match' });
const searchActiveMatchMark = Decoration.mark({ class: 'cm-source-search-active' });

function computeSearchRanges(docText: string, query: string): Array<{ from: number; to: number }> {
  if (!query) return [];
  const ranges: Array<{ from: number; to: number }> = [];
  const lowerDoc = docText.toLowerCase();
  const lowerQuery = query.toLowerCase();
  let idx = lowerDoc.indexOf(lowerQuery);
  while (idx !== -1 && ranges.length < 2000) {
    ranges.push({ from: idx, to: idx + query.length });
    idx = lowerDoc.indexOf(lowerQuery, idx + Math.max(1, query.length));
  }
  return ranges;
}

const searchHighlightField = StateField.define<{
  state: SourceSearchState;
  decorations: DecorationSet;
}>({
  create() {
    return {
      state: { query: '', activeIndex: 0 },
      decorations: Decoration.none
    };
  },
  update(value, tr) {
    let nextState = value.state;
    let shouldRecompute = tr.docChanged;

    for (const effect of tr.effects) {
      if (effect.is(setSearchEffect)) {
        nextState = effect.value;
        shouldRecompute = true;
      }
    }

    if (!shouldRecompute) return value;
    if (!nextState.query) {
      return { state: nextState, decorations: Decoration.none };
    }

    const ranges = computeSearchRanges(tr.state.doc.toString(), nextState.query);
    const builder = new RangeSetBuilder<Decoration>();
    ranges.forEach((r, idx) => {
      builder.add(
        r.from,
        r.to,
        idx === nextState.activeIndex ? searchActiveMatchMark : searchMatchMark
      );
    });
    return {
      state: nextState,
      decorations: builder.finish()
    };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations)
});

// Curated Dark Studio Syntax Highlighting (WCAG AA contrast on #09090b)
const studioHighlightStyle = HighlightStyle.define([
  { tag: tags.tagName, color: '#f472b6', fontWeight: '500' },
  { tag: tags.angleBracket, color: '#71717a' },
  { tag: tags.attributeName, color: '#38bdf8' },
  { tag: [tags.attributeValue, tags.string], color: '#4ade80' },
  { tag: [tags.comment, tags.meta, tags.documentMeta], color: '#71717a', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword], color: '#c084fc' },
  { tag: [tags.propertyName, tags.className, tags.typeName], color: '#67e8f9' },
  { tag: [tags.number, tags.bool, tags.atom, tags.unit], color: '#fbbf24' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#60a5fa' },
  { tag: [tags.variableName, tags.definition(tags.variableName)], color: '#e4e4e7' },
  { tag: [tags.operator, tags.punctuation, tags.separator], color: '#94a3b8' },
  { tag: [tags.color, tags.regexp], color: '#fb923c' },
  { tag: tags.invalid, color: '#f87171', textDecoration: 'underline wavy' }
]);

const studioEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: '#09090b',
      color: '#e4e4e7',
      fontSize: '12.5px',
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
    },
    '&.cm-focused': {
      outline: 'none'
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.65',
      fontVariantNumeric: 'tabular-nums'
    },
    '.cm-content': {
      padding: '14px 0 32px 0',
      caretColor: '#60a5fa'
    },
    '.cm-line': {
      padding: '0 20px 0 12px'
    },
    '.cm-gutters': {
      backgroundColor: '#0c0c0f',
      color: '#52525b',
      borderRight: '1px solid rgba(39, 39, 42, 0.9)',
      userSelect: 'none'
    },
    '.cm-lineNumbers .cm-gutterElement': {
      minWidth: '42px',
      padding: '0 10px 0 12px',
      textAlign: 'right',
      fontSize: '11px',
      fontVariantNumeric: 'tabular-nums'
    },
    '.cm-foldGutter .cm-gutterElement': {
      width: '18px',
      padding: '0 2px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: '#52525b',
      cursor: 'pointer'
    },
    '.cm-foldGutter .cm-gutterElement:hover': {
      color: '#e4e4e7'
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(39, 39, 42, 0.35)'
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(39, 39, 42, 0.55)',
      color: '#a1a1aa'
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(59, 130, 246, 0.28) !important'
    },
    '&.cm-focused .cm-cursor': {
      borderLeftColor: '#60a5fa',
      borderLeftWidth: '2px'
    },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(59, 130, 246, 0.2)',
      outline: '1px solid rgba(96, 165, 250, 0.45)',
      borderRadius: '2px'
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#18181b',
      border: '1px solid #3f3f46',
      color: '#a1a1aa',
      borderRadius: '4px',
      padding: '0 6px',
      margin: '0 4px',
      fontSize: '11px'
    },
    '.cm-data-uri-chip': {
      display: 'inline-flex',
      alignItems: 'center',
      backgroundColor: 'rgba(24, 24, 27, 0.95)',
      border: '1px solid rgba(63, 63, 70, 0.85)',
      color: '#a1a1aa',
      borderRadius: '4px',
      padding: '0 6px',
      margin: '0 1px',
      fontSize: '11px',
      lineHeight: '1.45',
      fontFamily: 'inherit',
      cursor: 'pointer',
      verticalAlign: 'baseline'
    },
    '.cm-data-uri-chip:hover': {
      borderColor: 'rgba(96, 165, 250, 0.65)',
      color: '#e4e4e7'
    },
    '.cm-source-search-match': {
      backgroundColor: 'rgba(59, 130, 246, 0.32)',
      borderRadius: '2px'
    },
    '.cm-source-search-active': {
      backgroundColor: 'rgba(245, 158, 11, 0.45)',
      outline: '1px solid rgba(251, 191, 36, 0.8)',
      borderRadius: '2px'
    }
  },
  { dark: true }
);

export const SourceCodeEditor: React.FC<SourceCodeEditorProps> = ({
  value,
  onChange,
  wordWrap,
  collapseDataUris,
  onExpandDataUris,
  searchQuery,
  activeMatchIndex,
  onSearchMatchesChange,
  onRequestFind
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapCompartmentRef = useRef(new Compartment());
  const dataUriCompartmentRef = useRef(new Compartment());

  const onChangeRef = useRef(onChange);
  const onExpandRef = useRef(onExpandDataUris);
  const onMatchesRef = useRef(onSearchMatchesChange);
  const onRequestFindRef = useRef(onRequestFind);
  const isApplyingExternalRef = useRef(false);

  onChangeRef.current = onChange;
  onExpandRef.current = onExpandDataUris;
  onMatchesRef.current = onSearchMatchesChange;
  onRequestFindRef.current = onRequestFind;

  // Mount CodeMirror 6 instance once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const findShortcutKeymap = keymap.of([
      {
        key: 'Mod-f',
        run: () => {
          onRequestFindRef.current?.();
          return true;
        }
      }
    ]);

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        foldGutter({
          openText: '▾',
          closedText: '▸'
        }),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        html({
          autoCloseTags: false,
          matchClosingTags: true
        }),
        syntaxHighlighting(studioHighlightStyle),
        studioEditorTheme,
        searchHighlightField,
        wrapCompartmentRef.current.of(wordWrap ? EditorView.lineWrapping : []),
        dataUriCompartmentRef.current.of(
          collapseDataUris ? createDataUriCollapsePlugin(() => onExpandRef.current?.()) : []
        ),
        findShortcutKeymap,
        keymap.of([...foldKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isApplyingExternalRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
        })
      ]
    });

    const view = new EditorView({
      state,
      parent: host
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Sync external document updates (Undo, Format, artifact switch) without losing caret on self-edits
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc === value) return;

    isApplyingExternalRef.current = true;
    try {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value }
      });
    } finally {
      isApplyingExternalRef.current = false;
    }
  }, [value]);

  // Dynamic word-wrap toggle
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(wordWrap ? EditorView.lineWrapping : [])
    });
  }, [wordWrap]);

  // Dynamic base64 data-URI collapse toggle
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: dataUriCompartmentRef.current.reconfigure(
        collapseDataUris ? createDataUriCollapsePlugin(() => onExpandRef.current?.()) : []
      )
    });
  }, [collapseDataUris]);

  // Sync search highlights and smoothly scroll active match into view
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const docText = view.state.doc.toString();
    const ranges = computeSearchRanges(docText, searchQuery);
    onMatchesRef.current?.(ranges.length);

    const safeIndex =
      ranges.length > 0 ? ((activeMatchIndex % ranges.length) + ranges.length) % ranges.length : 0;

    const activeRange = ranges[safeIndex];
    const effects = activeRange
      ? [
          setSearchEffect.of({ query: searchQuery, activeIndex: safeIndex }),
          EditorView.scrollIntoView(activeRange.from, { y: 'center' })
        ]
      : [setSearchEffect.of({ query: searchQuery, activeIndex: safeIndex })];

    view.dispatch({ effects });
  }, [searchQuery, activeMatchIndex, value]);

  return <div ref={hostRef} className="w-full h-full overflow-hidden bg-[#09090b]" />;
};
