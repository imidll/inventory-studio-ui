import {
  acceptCompletion,
  autocompletion,
  completionKeymap,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import {
  forEachDiagnostic,
  linter,
  lintGutter,
  setDiagnosticsEffect,
  type Diagnostic,
} from '@codemirror/lint';
import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  keymap,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import {
  buildAuditProjectSchema,
  type AuditProjectSchema,
} from '@/features/audit/adapters/sourceSchemaAdapter';
import {
  getAuditCompletions,
  getAuditHoverInfo,
  getAuditSignatureHelp,
  type AuditSignatureHelp,
} from '@/features/audit/language/completions';
import { formatAuditDsl } from '@/features/audit/language/formatter';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import { AUDIT_FUNCTION_MAP, AUDIT_KEYWORD_MAP } from '@/features/audit/language/tokens';
import {
  createSharedEditorTheme,
  createTooltipInfoNode,
  lineWrappingCompartment,
  RUSSIAN_CODEMIRROR_PHRASES,
  themeModeCompartment,
} from '@/shared/editor/codemirrorBase';

const EMPTY_PROJECT_SCHEMA: AuditProjectSchema = buildAuditProjectSchema([], []);

export interface AuditEditorCallbacks {
  onDiagnosticsChange?: (
    diagnostics: ReturnType<typeof analyzeAuditDsl>['diagnostics']
  ) => void;
  onSignatureHelpChange?: (help: AuditSignatureHelp | null) => void;
  onCursorPositionChange?: (line: number, column: number) => void;
  onFormatShortcut?: () => void;
}

export const setAuditSchemaEffect = StateEffect.define<AuditProjectSchema>();
export const setAuditCallbacksEffect = StateEffect.define<AuditEditorCallbacks>();

const auditSchemaField = StateField.define<AuditProjectSchema>({
  create: () => EMPTY_PROJECT_SCHEMA,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setAuditSchemaEffect)) {
        return effect.value;
      }
    }
    return value;
  },
});

const auditCallbacksField = StateField.define<AuditEditorCallbacks>({
  create: () => ({}),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setAuditCallbacksEffect)) {
        return effect.value;
      }
    }
    return value;
  },
});

const AUDIT_EDITOR_HIGHLIGHT = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--accent-hover)', fontWeight: '600' },
  { tag: t.function(t.variableName), color: 'var(--status-info-text)', fontWeight: '500' },
  { tag: t.special(t.variableName), color: 'var(--editor-token-text)' },
  { tag: t.variableName, color: 'var(--text-primary)' },
  { tag: t.string, color: 'var(--status-success-text)' },
  { tag: t.number, color: 'var(--status-warning-text)' },
  { tag: t.bool, color: 'var(--accent-default)', fontWeight: '500' },
  { tag: t.null, color: 'var(--text-muted)', fontWeight: '500' },
  { tag: t.operator, color: 'var(--text-secondary)' },
  { tag: t.punctuation, color: 'var(--text-muted)' },
  { tag: t.comment, color: 'var(--text-muted)', fontStyle: 'italic' },
]);

interface AuditStreamState {
  inBracket: boolean;
}

const auditDslStreamLanguage = StreamLanguage.define<AuditStreamState>({
  startState: () => ({ inBracket: false }),
  tokenTable: {
    auditFunc: t.function(t.variableName),
  },
  token(stream, state) {
    if (state.inBracket) {
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === ']') {
          if (stream.peek() === ']') {
            stream.next();
            continue;
          }
          state.inBracket = false;
          return 'variableName.special';
        }
      }
      return 'variableName.special';
    }

    if (stream.eatSpace()) return null;

    // -- comment to end of line
    if (stream.match(/^--.*/)) {
      return 'comment';
    }

    // [Bracketed identifier]
    if (stream.peek() === '[') {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === ']') {
          if (stream.peek() === ']') {
            stream.next();
            continue;
          }
          return 'variableName.special';
        }
      }
      state.inBracket = true;
      return 'variableName.special';
    }

    // Single-quoted string literal '...'
    if (stream.peek() === "'") {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === "'") {
          if (stream.peek() === "'") {
            stream.next();
            continue;
          }
          return 'string';
        }
      }
      return 'string';
    }

    // Double-quoted title "..."
    if (stream.peek() === '"') {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === '"') {
          if (stream.peek() === '"') {
            stream.next();
            continue;
          }
          return 'string';
        }
      }
      return 'string';
    }

    // Numbers
    if (stream.match(/^\d+(?:\.\d+)?/)) {
      return 'number';
    }

    // Multi-char operators
    if (stream.match(/^(?:<>|!=|<=|>=)/)) {
      return 'operator';
    }

    // Single-char operators
    if (stream.match(/^[=<>+\-*/%.]/)) {
      return 'operator';
    }

    // Punctuation
    if (stream.match(/^[(),;]/)) {
      return 'punctuation';
    }

    // Russian or ASCII words (keywords, functions, aliases)
    if (stream.match(/^[a-zA-Zа-яА-ЯёЁ_][a-zA-Zа-яА-ЯёЁ0-9_]*/)) {
      const upper = stream.current().toUpperCase();
      if (upper === 'ИСТИНА' || upper === 'ЛОЖЬ') {
        return 'bool';
      }
      if (upper === 'NULL') {
        return 'null';
      }
      if (AUDIT_KEYWORD_MAP.has(upper)) {
        return 'keyword';
      }
      if (AUDIT_FUNCTION_MAP.has(upper)) {
        return 'auditFunc';
      }
      return 'variableName';
    }

    stream.next();
    return null;
  },
});

function createAuditCompletionSource() {
  return (context: CompletionContext): CompletionResult | null => {
    const schema = context.state.field(auditSchemaField, false) ?? EMPTY_PROJECT_SCHEMA;
    const text = context.state.doc.toString();
    const res = getAuditCompletions(text, context.pos, schema, context.explicit);
    if (!res || res.items.length === 0) return null;

    const options: Completion[] = res.items.map((item) => ({
      label: item.label,
      detail: item.detail,
      type: item.kind,
      apply: (view, _completion, from, to) => {
        const nextText = item.insertText;
        const cursorPos =
          item.kind === 'function' && nextText.endsWith('()')
            ? from + nextText.length - 1
            : from + nextText.length;
        view.dispatch({
          changes: { from, to, insert: nextText },
          selection: { anchor: cursorPos },
        });
      },
      info: () => createTooltipInfoNode(item.label, item.description, item.metaLines),
    }));

    return {
      from: res.from,
      to: res.to,
      filter: false,
      options,
    };
  };
}

function createAuditHoverTooltip() {
  return hoverTooltip((view, pos) => {
    const schema = view.state.field(auditSchemaField, false) ?? EMPTY_PROJECT_SCHEMA;
    const info = getAuditHoverInfo(view.state.doc.toString(), pos, schema);
    if (!info) return null;

    return {
      pos: info.from,
      end: info.to,
      above: true,
      create: () => ({
        dom: createTooltipInfoNode(info.title, info.description, info.metaLines),
      }),
    };
  });
}

function createAuditLinter(
  onDiagnosticsChange?: (
    diagnostics: ReturnType<typeof analyzeAuditDsl>['diagnostics']
  ) => void
): Extension {
  return linter(
    (view): Diagnostic[] => {
      const schema = view.state.field(auditSchemaField, false) ?? EMPTY_PROJECT_SCHEMA;
      const docText = view.state.doc.toString();
      const analysis = analyzeAuditDsl(docText, schema);
      const cb = view.state.field(auditCallbacksField, false)?.onDiagnosticsChange ?? onDiagnosticsChange;
      cb?.(analysis.diagnostics);

      const docLen = docText.length;
      return analysis.diagnostics.map((d) => {
        const from = Math.max(0, Math.min(d.span.from, docLen));
        const to = Math.max(from, Math.min(d.span.to, docLen));
        const diag: Diagnostic = {
          from,
          to,
          severity: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'info',
          message: d.message,
        };
        if (d.quickFixes && d.quickFixes.length > 0) {
          diag.actions = d.quickFixes.map((fix) => ({
            name: fix.label,
            apply: (targetView) => {
              const safeFrom = Math.max(0, Math.min(fix.from, targetView.state.doc.length));
              const safeTo = Math.max(safeFrom, Math.min(fix.to, targetView.state.doc.length));
              targetView.dispatch({
                changes: { from: safeFrom, to: safeTo, insert: fix.replacement },
                selection: { anchor: safeFrom + fix.replacement.length },
              });
            },
          }));
        }
        return diag;
      });
    },
    { delay: 150 }
  );
}

class ErrorLensInlineWidget extends WidgetType {
  readonly severity: 'error' | 'warning';
  readonly message: string;

  constructor(severity: 'error' | 'warning', message: string) {
    super();
    this.severity = severity;
    this.message = message;
  }

  override eq(other: ErrorLensInlineWidget): boolean {
    return this.severity === other.severity && this.message === other.message;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = `cm-error-lens-inline cm-error-lens-inline-${this.severity}`;
    span.setAttribute('aria-hidden', 'true');
    span.textContent = this.message;
    return span;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function buildErrorLensDecorations(state: EditorState): DecorationSet {
  const byLine = new Map<
    number,
    { lineFrom: number; lineTo: number; severity: 'error' | 'warning'; messages: string[] }
  >();

  forEachDiagnostic(state, (diag, from) => {
    if (diag.severity !== 'error' && diag.severity !== 'warning') return;
    const safeFrom = Math.max(0, Math.min(from, state.doc.length));
    const line = state.doc.lineAt(safeFrom);
    const sev: 'error' | 'warning' = diag.severity === 'error' ? 'error' : 'warning';
    const existing = byLine.get(line.number);
    if (!existing) {
      byLine.set(line.number, {
        lineFrom: line.from,
        lineTo: line.to,
        severity: sev,
        messages: [diag.message],
      });
      return;
    }
    if (sev === 'error' && existing.severity === 'warning') {
      existing.severity = 'error';
      existing.messages.unshift(diag.message);
    } else if (!existing.messages.includes(diag.message)) {
      existing.messages.push(diag.message);
    }
  });

  if (byLine.size === 0) {
    return Decoration.none;
  }

  const entries = Array.from(byLine.entries()).sort((a, b) => a[0] - b[0]);
  const builder = new RangeSetBuilder<Decoration>();

  for (const [, entry] of entries) {
    const lineClass =
      entry.severity === 'error'
        ? 'cm-error-lens-line cm-error-lens-line-error'
        : 'cm-error-lens-line cm-error-lens-line-warning';
    builder.add(
      entry.lineFrom,
      entry.lineFrom,
      Decoration.line({ attributes: { class: lineClass } })
    );

    const primaryMsg = entry.messages[0] ?? '';
    const extraCount = entry.messages.length - 1;
    const displayText =
      extraCount > 0 ? `${primaryMsg} (+${extraCount})` : primaryMsg;

    builder.add(
      entry.lineTo,
      entry.lineTo,
      Decoration.widget({
        widget: new ErrorLensInlineWidget(entry.severity, displayText),
        side: 1,
      })
    );
  }

  return builder.finish();
}

function createAuditErrorLensPlugin(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildErrorLensDecorations(view.state);
      }

      update(update: ViewUpdate) {
        const diagnosticsUpdated = update.transactions.some((tr) =>
          tr.effects.some((effect) => effect.is(setDiagnosticsEffect))
        );
        if (update.docChanged || diagnosticsUpdated) {
          this.decorations = buildErrorLensDecorations(update.state);
        }
      }
    },
    {
      decorations: (value) => value.decorations,
    }
  );
}

function createSignatureHelpPlugin(
  onSignatureHelpChange?: (help: AuditSignatureHelp | null) => void,
  onCursorPositionChange?: (line: number, column: number) => void
): Extension {
  return ViewPlugin.fromClass(
    class {
      constructor(view: EditorView) {
        this.emit(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet) {
          this.emit(update.view);
        }
      }

      emit(view: EditorView) {
        const pos = view.state.selection.main.head;
        const lineInfo = view.state.doc.lineAt(pos);
        const callbacks = view.state.field(auditCallbacksField, false);
        (callbacks?.onCursorPositionChange ?? onCursorPositionChange)?.(
          lineInfo.number,
          pos - lineInfo.from + 1
        );
        (callbacks?.onSignatureHelpChange ?? onSignatureHelpChange)?.(
          getAuditSignatureHelp(view.state.doc.toString(), pos)
        );
      }
    }
  );
}

export function createAuditEditorExtensions(options: {
  initialWordWrap?: boolean;
  initialIsDark?: boolean;
  onDiagnosticsChange?: (
    diagnostics: ReturnType<typeof analyzeAuditDsl>['diagnostics']
  ) => void;
  onSignatureHelpChange?: (help: AuditSignatureHelp | null) => void;
  onCursorPositionChange?: (line: number, column: number) => void;
  onFormatShortcut?: () => void;
} = {}): Extension[] {
  return [
    auditSchemaField,
    auditCallbacksField,
    EditorState.phrases.of(RUSSIAN_CODEMIRROR_PHRASES),
    EditorView.contentAttributes.of({
      lang: 'ru',
      spellcheck: 'false',
      'aria-label': 'Редактор скрипта аудита на русском языке',
    }),
    lineWrappingCompartment.of(options.initialWordWrap ? EditorView.lineWrapping : []),
    auditDslStreamLanguage,
    syntaxHighlighting(AUDIT_EDITOR_HIGHLIGHT),
    themeModeCompartment.of(createSharedEditorTheme(options.initialIsDark ?? true)),
    autocompletion({
      override: [createAuditCompletionSource()],
      activateOnTyping: true,
      maxRenderedOptions: 30,
      defaultKeymap: true,
      icons: true,
      closeOnBlur: true,
    }),
    keymap.of([
      { key: 'Tab', run: acceptCompletion },
      { key: 'Ctrl-Space', run: startCompletion },
      {
        key: 'Shift-Alt-f',
        run: (view) => {
          const cb = view.state.field(auditCallbacksField, false)?.onFormatShortcut ?? options.onFormatShortcut;
          if (cb) {
            cb();
            return true;
          }
          const formatted = formatAuditDsl(view.state.doc.toString());
          if (formatted.ok) {
            view.dispatch({
              changes: { from: 0, to: view.state.doc.length, insert: formatted.formatted },
            });
          }
          return true;
        },
      },
      ...completionKeymap,
    ]),
    createAuditHoverTooltip(),
    lintGutter(),
    createAuditLinter(options.onDiagnosticsChange),
    createAuditErrorLensPlugin(),
    createSignatureHelpPlugin(options.onSignatureHelpChange, options.onCursorPositionChange),
  ];
}
