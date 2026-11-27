import { defaultKeymap, history, historyKeymap, indentWithTab, redo } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { Search } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useSettings } from '../hooks/useSettings';
import { createMermaidLanguage } from '../lib/editor/language';
import {
  createSettingsCompartments,
  createSettingsExtensions,
  reconfigureSettings,
} from '../lib/editor/settings-compartments';

// ── Public handle for parent access ─────────────────────

export interface EditorViewHandle {
  replaceContent(text: string): void;
  getContent(): string;
}

// ── Props ───────────────────────────────────────────────

interface EditorViewProps {
  initialText: string;
  onChange: (text: string) => void;
}

// ── Component ───────────────────────────────────────────

const EditorViewComponent = forwardRef<EditorViewHandle, EditorViewProps>(
  function EditorViewComponent({ initialText, onChange }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const { settings } = useSettings();
    const compartmentsRef = useRef(createSettingsCompartments());
    // Captured once for the mount-only effect below: CodeMirror is created
    // a single time with whatever text/settings are current at that moment,
    // and all subsequent settings changes flow through the reconfigure
    // effect via compartments instead of recreating the editor (which would
    // discard undo history and cursor position).
    const initialTextRef = useRef(initialText);
    const initialSettingsRef = useRef(settings);

    useImperativeHandle(ref, () => ({
      replaceContent(text: string) {
        const editor = editorRef.current;
        if (!editor) return;
        const currentText = editor.state.doc.toString();
        if (currentText === text) return;
        editor.dispatch({
          changes: { from: 0, to: editor.state.doc.length, insert: text },
        });
      },
      getContent() {
        return editorRef.current?.state.doc.toString() ?? '';
      },
    }));

    // Initialize CodeMirror once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const extensions: Extension[] = [
        lineNumbers(),
        history(),
        search({ top: true }),
        bracketMatching(),
        indentOnInput(),
        createMermaidLanguage(),
        ...createSettingsExtensions(compartmentsRef.current, initialSettingsRef.current),
        keymap.of([indentWithTab, ...searchKeymap, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '&': { height: '100%' },
          '.cm-scroller': { overflow: 'auto', padding: '16px' },
          '.cm-panels': { backgroundColor: 'var(--editor-bg)', color: 'inherit' },
          '.cm-search .cm-textfield': {
            color: 'var(--editor-caret)',
            backgroundColor: 'var(--editor-bg)',
            border: '1px solid var(--editor-border)',
            borderRadius: '4px',
            padding: '3px 6px',
          },
          '.cm-search .cm-textfield::placeholder': { color: 'var(--editor-gutter)', opacity: '1' },
          '.cm-search .cm-button': {
            color: 'var(--editor-caret)',
            backgroundColor: 'var(--search-button-bg)',
            backgroundImage: 'none',
            border: '1px solid var(--editor-border)',
            borderRadius: '4px',
            padding: '3px 8px',
            fontWeight: '500',
            cursor: 'pointer',
          },
          '.cm-search .cm-button:hover:not(:disabled)': {
            backgroundColor: 'var(--search-button-hover)',
          },
          '.cm-search .cm-button:disabled': { opacity: '0.5', cursor: 'default' },
          '.cm-search button:focus-visible, .cm-search input:focus-visible': {
            outline: '2px solid #3b82f6',
            outlineOffset: '2px',
          },
          '.cm-search button[name=close]': { color: 'var(--editor-caret)' },
          '.cm-content': { padding: '8px 0' },
          '.cm-activeLine': { backgroundColor: 'var(--editor-active-line)' },
        }),
      ];

      const state = EditorState.create({
        doc: initialTextRef.current,
        extensions,
      });

      const editor = new EditorView({ state, parent: container });
      editorRef.current = editor;

      // Capture-phase listener to fix redo on non-US keyboard layouts
      function onKeyDownCapture(e: KeyboardEvent) {
        if (e.key === 'Dead' && e.code === 'KeyZ' && (e.metaKey || e.ctrlKey) && e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          redo(editor);
        }
      }
      container.addEventListener('keydown', onKeyDownCapture, true);

      return () => {
        container.removeEventListener('keydown', onKeyDownCapture, true);
        editor.destroy();
        editorRef.current = null;
      };
    }, []);

    // Reconfigure editor when settings change. Captures only the fields
    // this effect actually depends on, so unrelated settings changes
    // (theme, autoSave, diagramTheme, ...) do not trigger a reconfigure.
    const {
      editorFontFamily,
      editorFontSize,
      disableLigatures,
      wordWrap,
      showInvisibles,
      indentType,
      indentSize,
      syntaxHighlighting,
    } = settings;
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      reconfigureSettings(editor, compartmentsRef.current, {
        editorFontFamily,
        editorFontSize,
        disableLigatures,
        wordWrap,
        showInvisibles,
        indentType,
        indentSize,
        syntaxHighlighting,
      });
    }, [
      editorFontFamily,
      editorFontSize,
      disableLigatures,
      wordWrap,
      showInvisibles,
      indentType,
      indentSize,
      syntaxHighlighting,
    ]);

    return (
      <div className="flex h-full w-full min-h-0 flex-col">
        <div className="flex justify-end border-b border-neutral-200 px-2 py-1 dark:border-slate-700">
          <button
            type="button"
            title="Find in markup (Ctrl+F)"
            className="flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-neutral-200 dark:hover:bg-slate-700"
            onClick={() => {
              if (editorRef.current) openSearchPanel(editorRef.current);
            }}
          >
            <Search size={14} /> Find
          </button>
        </div>
        <div ref={containerRef} className="min-h-0 flex-1" />
      </div>
    );
  }
);

export default EditorViewComponent;
