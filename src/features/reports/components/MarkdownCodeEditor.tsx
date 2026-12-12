import { useEffect, useMemo, useRef } from 'react';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import ReactCodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import {
  createReportEditorExtensions,
  setVariableContextEffect,
} from '@/features/reports/lib/codemirrorExtensions';
import type { ReportVariableContext } from '@/features/reports/lib/variables';
import { useThemeStore } from '@/store/themeStore';
import type { PendingEditorInsert, PendingOutlineJump } from '@/store/reportsStore';

interface MarkdownCodeEditorProps {
  docId: string;
  value: string;
  variableContext: ReportVariableContext;
  pendingJump: PendingOutlineJump | null;
  pendingInsert: PendingEditorInsert | null;
  onChange: (nextValue: string) => void;
  onJumpHandled: (requestId: number) => void;
  onInsertHandled: (requestId: number) => void;
}

export function MarkdownCodeEditor({
  docId,
  value,
  variableContext,
  pendingJump,
  pendingInsert,
  onChange,
  onJumpHandled,
  onInsertHandled,
}: MarkdownCodeEditorProps) {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const editorRef = useRef<ReactCodeMirrorRef>(null);

  const extensions = useMemo(() => createReportEditorExtensions(), []);

  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    view.dispatch({
      effects: setVariableContextEffect.of(variableContext),
    });
  }, [docId, variableContext]);

  // Jump to heading line when requested via Outline popover
  useEffect(() => {
    if (!pendingJump || pendingJump.docId !== docId) return;
    const view = editorRef.current?.view;
    if (!view) return;

    const lineCount = view.state.doc.lines;
    const safeLine = Math.max(1, Math.min(pendingJump.lineNumber, lineCount));
    const lineInfo = view.state.doc.line(safeLine);

    view.dispatch({
      selection: EditorSelection.cursor(lineInfo.from),
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'start', yMargin: 24 }),
    });
    view.focus();
    onJumpHandled(pendingJump.requestId);
  }, [docId, pendingJump, onJumpHandled]);

  // Insert variable or block snippet at caret without losing surrounding text
  useEffect(() => {
    if (!pendingInsert || pendingInsert.docId !== docId) return;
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
    onInsertHandled(pendingInsert.requestId);
  }, [docId, pendingInsert, onInsertHandled]);

  return (
    <div
      lang="ru"
      className="h-full min-h-0 w-full min-w-0 overflow-hidden bg-panel"
    >
      <ReactCodeMirror
        ref={editorRef}
        key={docId}
        value={value}
        height="100%"
        theme={resolvedTheme}
        extensions={extensions}
        onCreateEditor={(view) => {
          view.dispatch({
            effects: setVariableContextEffect.of(variableContext),
          });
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
