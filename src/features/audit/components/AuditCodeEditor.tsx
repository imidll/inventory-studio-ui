import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { EditorView } from '@codemirror/view';
import type { AuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import type { AuditSignatureHelp } from '@/features/audit/language/completions';
import type { AuditDiagnostic } from '@/features/audit/language/diagnostics';
import {
  createAuditEditorExtensions,
  setAuditCallbacksEffect,
  setAuditSchemaEffect,
} from '@/features/audit/language/languageAdapter';
import { CodeEditor } from '@/shared/editor/CodeEditor';
import type { PendingAuditInsert, PendingAuditJump } from '@/store/auditStore';

interface AuditCodeEditorProps {
  scriptId: string;
  value: string;
  schema: AuditProjectSchema;
  pendingJump: PendingAuditJump | null;
  pendingInsert: PendingAuditInsert | null;
  onChange: (nextValue: string) => void;
  onJumpHandled: (requestId: number) => void;
  onInsertHandled: (requestId: number) => void;
  onDiagnosticsChange?: (diagnostics: AuditDiagnostic[]) => void;
  onSignatureHelpChange?: (help: AuditSignatureHelp | null) => void;
  onCursorPositionChange?: (line: number, column: number) => void;
  onFormatShortcut?: () => void;
}

export function AuditCodeEditor({
  scriptId,
  value,
  schema,
  pendingJump,
  pendingInsert,
  onChange,
  onJumpHandled,
  onInsertHandled,
  onDiagnosticsChange,
  onSignatureHelpChange,
  onCursorPositionChange,
  onFormatShortcut,
}: AuditCodeEditorProps) {
  const viewRef = useRef<EditorView | null>(null);
  const extensions = useMemo(() => createAuditEditorExtensions(), []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        setAuditSchemaEffect.of(schema),
        setAuditCallbacksEffect.of({
          onDiagnosticsChange,
          onSignatureHelpChange,
          onCursorPositionChange,
          onFormatShortcut,
        }),
      ],
    });
  }, [
    scriptId,
    schema,
    onDiagnosticsChange,
    onSignatureHelpChange,
    onCursorPositionChange,
    onFormatShortcut,
  ]);

  const handleCreateView = useCallback(
    (view: EditorView) => {
      viewRef.current = view;
      view.dispatch({
        effects: [
          setAuditSchemaEffect.of(schema),
          setAuditCallbacksEffect.of({
            onDiagnosticsChange,
            onSignatureHelpChange,
            onCursorPositionChange,
            onFormatShortcut,
          }),
        ],
      });
    },
    [schema, onDiagnosticsChange, onSignatureHelpChange, onCursorPositionChange, onFormatShortcut]
  );

  const normalizedJump = useMemo(
    () =>
      pendingJump
        ? {
            targetId: pendingJump.scriptId,
            line: pendingJump.line,
            column: pendingJump.column,
            requestId: pendingJump.requestId,
          }
        : null,
    [pendingJump]
  );

  const normalizedInsert = useMemo(
    () =>
      pendingInsert
        ? {
            targetId: pendingInsert.scriptId,
            text: pendingInsert.text,
            cursorOffset: pendingInsert.cursorOffset,
            requestId: pendingInsert.requestId,
          }
        : null,
    [pendingInsert]
  );

  return (
    <CodeEditor
      docId={scriptId}
      value={value}
      extensions={extensions}
      pendingJump={normalizedJump}
      pendingInsert={normalizedInsert}
      onChange={onChange}
      onCreateView={handleCreateView}
      onJumpHandled={onJumpHandled}
      onInsertHandled={onInsertHandled}
      spellcheck={false}
    />
  );
}
