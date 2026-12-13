import { useEffect, useRef } from 'react';
import { EditorSelection, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import ReactCodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import {
  reconfigureEditorThemeEffect,
  reconfigureWordWrapEffect,
} from '@/shared/editor/codemirrorBase';
import { useThemeStore } from '@/store/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface CodeEditorJumpRequest {
  targetId: string;
  line: number;
  column?: number;
  requestId: number;
}

interface CodeEditorInsertRequest {
  targetId: string;
  text: string;
  cursorOffset?: number;
  requestId: number;
}

interface CodeEditorProps {
  docId: string;
  value: string;
  extensions: Extension[];
  pendingJump?: CodeEditorJumpRequest | null;
  pendingInsert?: CodeEditorInsertRequest | null;
  onChange: (nextValue: string) => void;
  onCreateView?: (view: EditorView) => void;
  onJumpHandled?: (requestId: number) => void;
  onInsertHandled?: (requestId: number) => void;
  spellcheck?: boolean;
}

export function CodeEditor({
  docId,
  value,
  extensions,
  pendingJump = null,
  pendingInsert = null,
  onChange,
  onCreateView,
  onJumpHandled,
  onInsertHandled,
  spellcheck = true,
}: CodeEditorProps) {
  const wordWrap = useWorkspaceStore((state) => state.wordWrap);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const isDark = resolvedTheme === 'dark';
  const editorRef = useRef<ReactCodeMirrorRef>(null);

  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    view.dispatch({
      effects: reconfigureWordWrapEffect(wordWrap),
    });
  }, [docId, wordWrap]);

  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    view.dispatch({
      effects: reconfigureEditorThemeEffect(isDark),
    });
  }, [docId, isDark]);

  useEffect(() => {
    if (!pendingJump || pendingJump.targetId !== docId) return;
    const view = editorRef.current?.view;
    if (!view) return;

    const lineCount = view.state.doc.lines;
    const safeLine = Math.max(1, Math.min(pendingJump.line, lineCount));
    const lineInfo = view.state.doc.line(safeLine);
    const colOffset = pendingJump.column
      ? Math.max(0, Math.min(pendingJump.column - 1, lineInfo.length))
      : 0;
    const anchor = lineInfo.from + colOffset;

    view.dispatch({
      selection: EditorSelection.cursor(anchor),
      effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 24 }),
    });
    view.focus();
    onJumpHandled?.(pendingJump.requestId);
  }, [docId, pendingJump, onJumpHandled]);

  useEffect(() => {
    if (!pendingInsert || pendingInsert.targetId !== docId) return;
    const view = editorRef.current?.view;
    if (!view) return;

    const mainRange = view.state.selection.main;
    const insertText = pendingInsert.text;
    const caretTarget =
      pendingInsert.cursorOffset !== undefined
        ? mainRange.from + Math.max(0, Math.min(pendingInsert.cursorOffset, insertText.length))
        : mainRange.from + insertText.length;

    view.dispatch({
      changes: {
        from: mainRange.from,
        to: mainRange.to,
        insert: insertText,
      },
      selection: EditorSelection.cursor(caretTarget),
      effects: EditorView.scrollIntoView(caretTarget, { y: 'nearest' }),
    });
    view.focus();
    onInsertHandled?.(pendingInsert.requestId);
  }, [docId, pendingInsert, onInsertHandled]);

  return (
    <div
      lang="ru"
      spellCheck={spellcheck}
      className="h-full min-h-0 w-full min-w-0 overflow-hidden bg-[var(--bg-editor)]"
    >
      <ReactCodeMirror
        ref={editorRef}
        key={docId}
        value={value}
        height="100%"
        theme="none"
        extensions={extensions}
        onCreateEditor={(view) => {
          view.dispatch({
            effects: [
              reconfigureWordWrapEffect(wordWrap),
              reconfigureEditorThemeEffect(isDark),
            ],
          });
          onCreateView?.(view);
        }}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: true,
          highlightSpecialChars: true,
          history: true,
          foldGutter: false,
          drawSelection: true,
          dropCursor: true,
          allowMultipleSelections: false,
          indentOnInput: true,
          syntaxHighlighting: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: false,
          rectangularSelection: false,
          crosshairCursor: false,
          highlightActiveLine: true,
          highlightSelectionMatches: false,
          closeBracketsKeymap: true,
          defaultKeymap: true,
          searchKeymap: true,
          historyKeymap: true,
          foldKeymap: false,
          completionKeymap: false,
          lintKeymap: true,
          tabSize: 2,
        }}
        onChange={onChange}
        className="h-full min-h-0 w-full [&_.cm-editor]:h-full [&_.cm-theme]:h-full"
      />
    </div>
  );
}
