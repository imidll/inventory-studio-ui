import {
  acceptCompletion,
  autocompletion,
  completionKeymap,
  snippetCompletion,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  hoverTooltip,
  keymap,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { analyzeReportMarkdownDiagnostics } from '@/features/reports/lib/diagnostics';
import {
  getReportVariableByKey,
  REPORT_VARIABLES,
  resolveReportVariableValue,
  type ReportVariableContext,
} from '@/features/reports/lib/variables';
import {
  createSharedEditorTheme,
  createTooltipInfoNode,
  lineWrappingCompartment,
  RUSSIAN_CODEMIRROR_PHRASES,
  themeModeCompartment,
} from '@/shared/editor/codemirrorBase';

export const setVariableContextEffect = StateEffect.define<ReportVariableContext>();

const DEFAULT_VARIABLE_CONTEXT: ReportVariableContext = {
  projectName: '',
  filesCount: 0,
  datasetsCount: 0,
  rowsCount: 0,
};

const variableContextField = StateField.define<ReportVariableContext>({
  create: () => DEFAULT_VARIABLE_CONTEXT,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setVariableContextEffect)) {
        return effect.value;
      }
    }
    return value;
  },
});

const REPORT_EDITOR_HIGHLIGHT = HighlightStyle.define([
  { tag: t.heading1, color: 'var(--editor-heading)', fontWeight: '500' },
  { tag: t.heading2, color: 'var(--editor-heading)', fontWeight: '500' },
  { tag: t.heading3, color: 'var(--editor-heading)', fontWeight: '500' },
  { tag: t.heading4, color: 'var(--editor-heading)', fontWeight: '500' },
  { tag: t.contentSeparator, color: 'var(--editor-hr)' },
  { tag: t.strong, color: 'var(--text-bright)', fontWeight: '600' },
  { tag: t.emphasis, color: 'var(--text-primary)', fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--text-muted)' },
  { tag: t.link, color: 'var(--accent-hover)', textDecoration: 'underline' },
  { tag: t.url, color: 'var(--accent-default)' },
  { tag: t.quote, color: 'var(--text-secondary)', fontStyle: 'italic' },
  { tag: t.monospace, fontFamily: 'var(--font-mono)', color: 'var(--accent-hover)' },
  { tag: t.processingInstruction, color: 'var(--text-muted)' },
  { tag: t.punctuation, color: 'var(--text-muted)' },
  { tag: t.list, color: 'var(--accent-default)' },
  { tag: t.keyword, color: 'var(--accent-hover)' },
  { tag: t.string, color: 'var(--status-success-text)' },
  { tag: t.comment, color: 'var(--text-muted)' },
]);

const MARKDOWN_AND_BLOCK_COMPLETIONS: Completion[] = [
  snippetCompletion('# Отчёт по проекту «{{project.name}}»\n\nДата формирования: {{report.date}}\n\n${}', {
    label: 'Заголовок отчёта',
    detail: 'Заголовок и дата',
    type: 'snippet',
    info: () =>
      createTooltipInfoNode('Заголовок отчёта', 'Главный заголовок с проектом и датой.', []),
  }),
  snippetCompletion(
    '## Сведения о проекте\n\n- Проект: **{{project.name}}**\n- Дата и время: {{report.datetime}}\n- Отправитель: {{report.sender}}\n- Получатель: {{report.recipient}}\n\n${}',
    {
      label: 'Сведения о проекте',
      detail: 'Блок реквизитов',
      type: 'snippet',
      info: () =>
        createTooltipInfoNode('Сведения о проекте', 'Список с проектом, датой и реквизитами.', []),
    }
  ),
  snippetCompletion(
    '## Сводка источников\n\n| Показатель | Значение |\n| --- | --- |\n| Импортированных файлов | {{sources.files_count}} |\n| Наборов данных / листов | {{sources.datasets_count}} |\n| Всего строк | {{sources.rows_count}} |\n\n${}',
    {
      label: 'Сводка источников',
      detail: 'Таблица источников',
      type: 'snippet',
      info: () =>
        createTooltipInfoNode('Сводка источников', 'Таблица счётчиков файлов, листов и строк.', []),
    }
  ),
  snippetCompletion('| ${Столбец 1} | ${Столбец 2} |\n| --- | --- |\n| ${Значение 1} | ${Значение 2} |\n', {
    label: 'Таблица',
    detail: '2 столбца',
    type: 'snippet',
    info: () =>
      createTooltipInfoNode('Таблица Markdown', 'Шаблон таблицы из 2 столбцов.', []),
  }),
  snippetCompletion('# ${Заголовок первого уровня}', {
    label: '# Заголовок 1',
    detail: 'Заголовок H1',
    type: 'markdown',
  }),
  snippetCompletion('## ${Заголовок раздела}', {
    label: '## Заголовок 2',
    detail: 'Заголовок H2',
    type: 'markdown',
  }),
  snippetCompletion('### ${Подраздел}', {
    label: '### Заголовок 3',
    detail: 'Заголовок H3',
    type: 'markdown',
  }),
  snippetCompletion('- ${Пункт списка}', {
    label: '- Маркированный список',
    detail: 'Список',
    type: 'markdown',
  }),
  snippetCompletion('1. ${Первый пункт}', {
    label: '1. Нумерованный список',
    detail: 'Нумерация',
    type: 'markdown',
  }),
  snippetCompletion('> ${Текст примечания или цитаты}', {
    label: '> Цитата',
    detail: 'Примечание',
    type: 'markdown',
  }),
  snippetCompletion('[${Текст ссылки}](${https://example.com})', {
    label: '[Ссылка](url)',
    detail: 'Ссылка Markdown',
    type: 'markdown',
  }),
  snippetCompletion('**${выделенный текст}**', {
    label: '**Выделение**',
    detail: 'Полужирный текст',
    type: 'markdown',
  }),
  snippetCompletion('---', {
    label: '--- Разделитель',
    detail: 'Горизонтальная линия',
    type: 'markdown',
  }),
  snippetCompletion('```\n${}\n```', {
    label: '``` Блок кода',
    detail: 'Многострочный код',
    type: 'markdown',
  }),
];

function createReportCompletionSource() {
  return (context: CompletionContext): CompletionResult | null => {
    const varMatch = context.matchBefore(/\{\{[a-zA-Z0-9_.]*/);
    if (varMatch) {
      const prefixAfterBraces = varMatch.text.slice(2).toLowerCase();
      const docAfter = context.state.doc.sliceString(context.pos, context.pos + 2);
      const hasClosingBraces = docAfter === '}}';
      const replaceTo = hasClosingBraces ? context.pos + 2 : context.pos;
      const liveCtx = context.state.field(variableContextField, false) ?? DEFAULT_VARIABLE_CONTEXT;

      const filteredVars = REPORT_VARIABLES.filter((v) => {
        if (!prefixAfterBraces) return true;
        return (
          v.key.toLowerCase().includes(prefixAfterBraces) ||
          v.title.toLowerCase().includes(prefixAfterBraces)
        );
      });

      if (filteredVars.length === 0) return null;

      return {
        from: varMatch.from,
        to: replaceTo,
        filter: false,
        options: filteredVars.map((v) => {
          const resolved = resolveReportVariableValue(v.key, liveCtx);
          const previewLine =
            resolved.status === 'resolved'
              ? `Значение: ${resolved.rawValue || '—'}`
              : resolved.status === 'stage4'
                ? 'Нет данных аудита'
                : 'Не задано в свойствах';

          return {
            label: v.token,
            detail: v.title,
            type: v.availability === 'stage4' ? 'stage4' : 'variable',
            apply: (view, _completion, from, to) => {
              view.dispatch({
                changes: { from, to, insert: v.token },
                selection: { anchor: from + v.token.length },
              });
            },
            info: () => createTooltipInfoNode(v.title, v.description, [previewLine]),
          };
        }),
      };
    }

    const wordOrSyntax = context.matchBefore(/(?:^|\s)[#/а-яА-ЯёЁa-zA-Z0-9_*`>-]+/);
    const atLineStartEmpty =
      context.explicit &&
      context.state.doc.lineAt(context.pos).text.trim().length === 0;

    if (!context.explicit && !wordOrSyntax) {
      return null;
    }

    if (wordOrSyntax) {
      const rawPrefix = wordOrSyntax.text.replace(/^\s+/, '');
      const fromOffset = wordOrSyntax.from + (wordOrSyntax.text.length - rawPrefix.length);
      const q = rawPrefix.toLowerCase();
      const matched = MARKDOWN_AND_BLOCK_COMPLETIONS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (typeof item.detail === 'string' && item.detail.toLowerCase().includes(q))
      );
      if (matched.length === 0 && !context.explicit) return null;

      return {
        from: fromOffset,
        to: context.pos,
        filter: false,
        options: matched.length > 0 ? matched : MARKDOWN_AND_BLOCK_COMPLETIONS,
      };
    }

    if (context.explicit || atLineStartEmpty) {
      return {
        from: context.pos,
        to: context.pos,
        filter: false,
        options: MARKDOWN_AND_BLOCK_COMPLETIONS,
      };
    }

    return null;
  };
}

function createReportHoverTooltip() {
  return hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const offsetInLine = pos - line.from;
    const text = line.text;

    const regex = /\{\{([a-zA-Z0-9_.]+)\}\}/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (offsetInLine >= start && offsetInLine <= end) {
        const key = match[1]!;
        const def = getReportVariableByKey(key);
        const liveCtx = view.state.field(variableContextField, false) ?? DEFAULT_VARIABLE_CONTEXT;
        const resolved = resolveReportVariableValue(key, liveCtx);

        return {
          pos: line.from + start,
          end: line.from + end,
          above: true,
          create: () => {
            if (!def) {
              return {
                dom: createTooltipInfoNode(
                  `Неизвестная переменная {{${key}}}`,
                  'Нет в реестре переменных отчётов.',
                  []
                ),
              };
            }
            const statusLine =
              resolved.status === 'resolved'
                ? `Значение: ${resolved.rawValue || '—'}`
                : resolved.status === 'stage4'
                  ? 'Данные появятся после проверок в разделе «Аудит»'
                  : 'Не задано в свойствах документа';
            return {
              dom: createTooltipInfoNode(def.title, def.description, [statusLine]),
            };
          },
        };
      }
    }

    if (offsetInLine <= 4 && /^\s{0,3}#{1,4}\s/.test(text)) {
      return {
        pos: line.from,
        end: line.from + Math.min(text.length, 6),
        above: true,
        create: () => ({
          dom: createTooltipInfoNode(
            'Заголовок Markdown',
            'Отображается в «Структуре» документа.',
            []
          ),
        }),
      };
    }

    return null;
  });
}

function createReportLinter(): Extension {
  return linter(
    (view): Diagnostic[] => {
      const docText = view.state.doc.toString();
      const findings = analyzeReportMarkdownDiagnostics(docText);
      const docLength = docText.length;

      return findings.map((item) => {
        const from = Math.max(0, Math.min(item.from, docLength));
        const to = Math.max(from, Math.min(item.to, docLength));
        const diagnostic: Diagnostic = {
          from,
          to,
          severity: item.severity,
          message: item.message,
        };
        if (item.quickFix) {
          const fix = item.quickFix;
          diagnostic.actions = [
            {
              name: fix.label,
              apply: (targetView, actionFrom, actionTo) => {
                targetView.dispatch({
                  changes: { from: actionFrom, to: actionTo, insert: fix.replacement },
                  selection: { anchor: actionFrom + fix.replacement.length },
                });
              },
            },
          ];
        }
        return diagnostic;
      });
    },
    { delay: 450 }
  );
}

function buildVariableTokenDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const regex = /\{\{([a-zA-Z0-9_.]+)\}\}/g;
  let lastLineProcessed = 0;

  for (const { from, to } of view.visibleRanges) {
    const startLine = view.state.doc.lineAt(from).number;
    const endLine = view.state.doc.lineAt(to).number;
    for (
      let lineNum = Math.max(startLine, lastLineProcessed + 1);
      lineNum <= endLine;
      lineNum += 1
    ) {
      const line = view.state.doc.line(lineNum);
      lastLineProcessed = lineNum;
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(line.text)) !== null) {
        const tokenFrom = line.from + match.index;
        const tokenTo = tokenFrom + match[0].length;
        const key = match[1]!;
        const isKnown = Boolean(getReportVariableByKey(key));
        builder.add(
          tokenFrom,
          tokenTo,
          Decoration.mark({
            class: isKnown ? 'cm-report-var-token' : 'cm-report-var-token-unknown',
          })
        );
      }
    }
  }

  return builder.finish();
}

const reportVariableTokenPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildVariableTokenDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildVariableTokenDecorations(update.view);
      }
    }
  },
  {
    decorations: (value) => value.decorations,
  }
);

export function createReportEditorExtensions(
  initialWordWrap = false,
  initialIsDark = true
): Extension[] {
  return [
    variableContextField,
    EditorState.phrases.of(RUSSIAN_CODEMIRROR_PHRASES),
    EditorView.contentAttributes.of({
      lang: 'ru',
      spellcheck: 'true',
      'aria-label': 'Редактор исходного текста Markdown',
    }),
    lineWrappingCompartment.of(initialWordWrap ? EditorView.lineWrapping : []),
    markdown({ codeLanguages: languages }),
    syntaxHighlighting(REPORT_EDITOR_HIGHLIGHT),
    themeModeCompartment.of(createSharedEditorTheme(initialIsDark)),
    reportVariableTokenPlugin,
    autocompletion({
      override: [createReportCompletionSource()],
      activateOnTyping: true,
      maxRenderedOptions: 24,
      defaultKeymap: true,
      icons: true,
      closeOnBlur: true,
    }),
    keymap.of([
      { key: 'Tab', run: acceptCompletion },
      { key: 'Ctrl-Space', run: startCompletion },
      ...completionKeymap,
    ]),
    createReportHoverTooltip(),
    lintGutter(),
    createReportLinter(),
  ];
}
