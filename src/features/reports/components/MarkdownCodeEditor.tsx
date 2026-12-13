import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { EditorView } from '@codemirror/view';
import {
  createReportEditorExtensions,
  setVariableContextEffect,
} from '@/features/reports/lib/codemirrorExtensions';
import type { ReportVariableContext } from '@/features/reports/lib/variables';
import { CodeEditor } from '@/shared/editor/CodeEditor';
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
  const viewRef = useRef<EditorView | null>(null);
  const extensions = useMemo(() => createReportEditorExtensions(false, true), []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setVariableContextEffect.of(variableContext),
    });
  }, [docId, variableContext]);

  const handleCreateView = useCallback(
    (view: EditorView) => {
      viewRef.current = view;
      view.dispatch({
        effects: setVariableContextEffect.of(variableContext),
      });
    },
    [variableContext]
  );

  const normalizedJump = useMemo(
    () =>
      pendingJump
        ? {
            targetId: pendingJump.docId,
            line: pendingJump.lineNumber,
            requestId: pendingJump.requestId,
          }
        : null,
    [pendingJump]
  );

  const normalizedInsert = useMemo(
    () =>
      pendingInsert
        ? {
            targetId: pendingInsert.docId,
            text: pendingInsert.text,
            cursorOffset: pendingInsert.cursorOffset,
            requestId: pendingInsert.requestId,
          }
        : null,
    [pendingInsert]
  );

  return (
    <CodeEditor
      docId={docId}
      value={value}
      extensions={extensions}
      pendingJump={normalizedJump}
      pendingInsert={normalizedInsert}
      onChange={onChange}
      onCreateView={handleCreateView}
      onJumpHandled={onJumpHandled}
      onInsertHandled={onInsertHandled}
    />
  );
}
