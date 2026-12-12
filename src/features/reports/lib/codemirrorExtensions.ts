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
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { EditorView, hoverTooltip, keymap } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { analyzeReportMarkdownDiagnostics } from '@/features/reports/lib/diagnostics';
import {
  getReportVariableByKey,
  REPORT_VARIABLE_CATEGORY_LABELS,
  REPORT_VARIABLES,
  resolveReportVariableValue,
  type ReportVariableContext,
} from '@/features/reports/lib/variables';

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

const RUSSIAN_CODEMIRROR_PHRASES: Record<string, string> = {
  'Control character': 'Управляющий символ',
  'Selection deleted': 'Выделение удалено',
  'Folded lines': 'Свёрнутые строки',
  'Unfolded lines': 'Развёрнутые строки',
  to: 'до',
  'folded code': 'свёрнутый фрагмент',
  unfold: 'развернуть',
  'Fold line': 'Свернуть строку',
  'Unfold line': 'Развернуть строку',
  'Go to line': 'Перейти к строке',
  go: 'Перейти',
  Find: 'Найти',
  Replace: 'Заменить',
  next: 'далее',
  previous: 'назад',
  all: 'все',
  'match case': 'учитывать регистр',
  'by word': 'целое слово',
  regexp: 'рег. выражение',
  replace: 'заменить',
  'replace all': 'заменить все',
  close: 'закрыть',
  'current match': 'текущее совпадение',
  'replaced $ matches': 'заменено совпадений: $',
  'replaced match on line $': 'заменено в строке $',
  'on line': 'в строке',
  Diagnostics: 'Диагностика',
  'No diagnostics': 'Замечаний нет',
};

const REPORT_EDITOR_HIGHLIGHT = HighlightStyle.define([
  { tag: t.heading1, color: 'var(--text-bright)', fontWeight: '600', fontSize: '1.15em' },
  { tag: t.heading2, color: 'var(--text-bright)', fontWeight: '600', fontSize: '1.08em' },
  { tag: t.heading3, color: 'var(--text-primary)', fontWeight: '600' },
  { tag: t.heading4, color: 'var(--text-primary)', fontWeight: '600' },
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

const REPORT_EDITOR_THEME = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--bg-panel)',
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.8125rem',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.6',
  },
  '.cm-content': {
    padding: '0.875rem 0.5rem 2.5rem',
    caretColor: 'var(--accent-default)',
  },
  '.cm-line': {
    padding: '0 0.5rem',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-panel-subtle)',
    color: 'var(--text-muted)',
    borderRight: '1px solid var(--border-subtle)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.6875rem',
    minWidth: '2.5rem',
  },
  '.cm-gutterElement': {
    padding: '0 0.375rem',
  },
  '.cm-activeLine': {
    backgroundColor: 'color-mix(in srgb, var(--bg-surface) 45%, transparent)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--accent-default)',
    borderLeftWidth: '2px',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--accent-subtle)',
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'var(--accent-subtle)',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-md)',
    fontFamily: 'var(--font-sans)',
    fontSize: '0.75rem',
    zIndex: '60',
  },
  '.cm-tooltip-autocomplete': {
    padding: '0.25rem',
    minWidth: '18rem',
    maxWidth: '26rem',
  },
  '.cm-tooltip-autocomplete > ul': {
    maxHeight: '14rem',
    overflowY: 'auto',
    fontFamily: 'var(--font-sans)',
  },
  '.cm-tooltip-autocomplete > ul > li': {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.3125rem 0.5rem',
    borderRadius: 'var(--radius-xs)',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--bg-surface-active)',
    color: 'var(--text-bright)',
  },
  '.cm-completionIcon': {
    width: '1rem',
    fontSize: '0.6875rem',
    opacity: '0.85',
    paddingRight: '0',
    flexShrink: '0',
    textAlign: 'center',
  },
  '.cm-completionIcon-variable::after': {
    content: '"{{}}"',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.625rem',
    color: 'var(--accent-hover)',
  },
  '.cm-completionIcon-stage4::after': {
    content: '"◷"',
    color: 'var(--status-warning-text)',
  },
  '.cm-completionIcon-snippet::after': {
    content: '"⊞"',
    color: 'var(--text-muted)',
  },
  '.cm-completionIcon-markdown::after': {
    content: '"#"',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-muted)',
  },
  '.cm-completionLabel': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.75rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '.cm-completionDetail': {
    marginLeft: 'auto',
    fontStyle: 'normal',
    fontSize: '0.6875rem',
    color: 'var(--text-muted)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '11rem',
  },
  '.cm-tooltip.cm-completionInfo': {
    padding: '0.5rem 0.625rem',
    maxWidth: '18rem',
    lineHeight: '1.45',
    backgroundColor: 'var(--bg-elevated)',
    border: '1px solid var(--border-default)',
  },
  '.cm-tooltip-hover': {
    padding: '0.5rem 0.625rem',
    maxWidth: '20rem',
    lineHeight: '1.45',
  },
  '.cm-tooltip-lint': {
    padding: '0.25rem 0.5rem',
    maxWidth: '22rem',
  },
  '.cm-diagnostic': {
    padding: '0.25rem 0.375rem',
    marginLeft: '0',
    borderLeftWidth: '2px',
    fontSize: '0.75rem',
    lineHeight: '1.4',
  },
  '.cm-diagnostic-warning': {
    borderLeftColor: 'var(--status-warning-dot)',
  },
  '.cm-diagnostic-error': {
    borderLeftColor: 'var(--status-danger-dot)',
  },
  '.cm-diagnostic-info': {
    borderLeftColor: 'var(--accent-default)',
  },
  '.cm-diagnosticAction': {
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-xs)',
    padding: '0.125rem 0.45rem',
    marginTop: '0.35rem',
    marginLeft: '0',
    fontSize: '0.6875rem',
    cursor: 'pointer',
  },
  '.cm-diagnosticAction:hover': {
    backgroundColor: 'var(--bg-surface-hover)',
  },
  '.cm-lintRange-warning': {
    backgroundImage: 'none',
    textDecoration: 'underline wavy var(--status-warning-dot)',
    textUnderlineOffset: '2px',
  },
  '.cm-lintRange-error': {
    backgroundImage: 'none',
    textDecoration: 'underline wavy var(--status-danger-dot)',
    textUnderlineOffset: '2px',
  },
  '.cm-lintRange-info': {
    backgroundImage: 'none',
    textDecoration: 'underline dotted var(--accent-default)',
    textUnderlineOffset: '2px',
  },
});

function createVariableInfoNode(
  title: string,
  description: string,
  metaLines: string[]
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '0.25rem';

  const titleEl = document.createElement('div');
  titleEl.textContent = title;
  titleEl.style.color = 'var(--text-bright)';
  titleEl.style.fontSize = '0.75rem';
  wrap.appendChild(titleEl);

  const descEl = document.createElement('div');
  descEl.textContent = description;
  descEl.style.color = 'var(--text-secondary)';
  descEl.style.fontSize = '0.6875rem';
  wrap.appendChild(descEl);

  if (metaLines.length > 0) {
    const metaEl = document.createElement('div');
    metaEl.style.marginTop = '0.125rem';
    metaEl.style.paddingTop = '0.25rem';
    metaEl.style.borderTop = '1px solid var(--border-subtle)';
    metaEl.style.display = 'flex';
    metaEl.style.flexDirection = 'column';
    metaEl.style.gap = '0.125rem';
    for (const line of metaLines) {
      const row = document.createElement('div');
      row.textContent = line;
      row.style.fontSize = '0.6875rem';
      row.style.color = 'var(--text-muted)';
      metaEl.appendChild(row);
    }
    wrap.appendChild(metaEl);
  }

  return wrap;
}

const MARKDOWN_AND_BLOCK_COMPLETIONS: Completion[] = [
  snippetCompletion('# Отчёт по проекту «{{project.name}}»\n\nДата формирования: {{report.date}}\n\n${}', {
    label: 'Заголовок отчёта',
    detail: 'Блок · Заголовок и дата',
    type: 'snippet',
    info: () =>
      createVariableInfoNode(
        'Заголовок отчёта',
        'Вставляет главный заголовок с названием проекта и датой формирования.',
        ['Категория: Заготовка отчёта']
      ),
  }),
  snippetCompletion(
    '## Сведения о проекте\n\n- Проект: **{{project.name}}**\n- Дата и время: {{report.datetime}}\n- Отправитель: {{report.sender}}\n- Получатель: {{report.recipient}}\n\n${}',
    {
      label: 'Сведения о проекте',
      detail: 'Блок · Реквизиты',
      type: 'snippet',
      info: () =>
        createVariableInfoNode(
          'Сведения о проекте',
          'Вставляет структурированный список с названием проекта, датой и реквизитами документа.',
          ['Категория: Заготовка отчёта']
        ),
    }
  ),
  snippetCompletion(
    '## Сводка источников\n\n| Показатель | Значение |\n| --- | --- |\n| Импортированных файлов | {{sources.files_count}} |\n| Наборов данных / листов | {{sources.datasets_count}} |\n| Всего строк | {{sources.rows_count}} |\n\n${}',
    {
      label: 'Сводка источников',
      detail: 'Блок · Таблица источников',
      type: 'snippet',
      info: () =>
        createVariableInfoNode(
          'Сводка источников',
          'Вставляет готовую таблицу с актуальными счётчиками файлов, листов и строк проекта.',
          ['Категория: Заготовка отчёта']
        ),
    }
  ),
  snippetCompletion('| ${Столбец 1} | ${Столбец 2} |\n| --- | --- |\n| ${Значение 1} | ${Значение 2} |\n', {
    label: 'Таблица',
    detail: 'Таблица · 2 столбца',
    type: 'snippet',
    info: () =>
      createVariableInfoNode(
        'Таблица Markdown',
        'Вставляет шаблон таблицы с двумя столбцами и разделителем заголовка.',
        ['Синтаксис: GFM-таблица']
      ),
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
              ? `Текущее значение: ${resolved.rawValue || '—'}`
              : resolved.status === 'stage4'
                ? 'Статус: станет доступно на Этапе 4 («Аудит»)'
                : 'Статус: не заполнено в инспекторе';

          return {
            label: v.token,
            detail: `${v.title} · ${v.valueType}`,
            type: v.availability === 'stage4' ? 'stage4' : 'variable',
            apply: (view, _completion, from, to) => {
              view.dispatch({
                changes: { from, to, insert: v.token },
                selection: { anchor: from + v.token.length },
              });
            },
            info: () =>
              createVariableInfoNode(v.title, v.description, [
                `Раздел: ${REPORT_VARIABLE_CATEGORY_LABELS[v.category]}`,
                `Тип: ${v.valueType}`,
                `Источник: ${v.sourceLabel}`,
                previewLine,
              ]),
          };
        }),
      };
    }

    // Explicit Ctrl+Space or line-start/slash/word-prefix trigger for Markdown blocks & snippets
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

    // 1. Check variable token {{...}}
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
                dom: createVariableInfoNode(
                  `Неизвестная переменная {{${key}}}`,
                  'Такой переменной нет в реестре отчётов. Выберите допустимое имя через {{ или Ctrl+Space.',
                  []
                ),
              };
            }
            const meta = [
              `Тип значения: ${def.valueType}`,
              `Источник данных: ${def.sourceLabel}`,
              resolved.status === 'resolved'
                ? `Текущее значение: ${resolved.rawValue || '—'}`
                : resolved.status === 'stage4'
                  ? 'Данные станут доступны после реализации панели «Аудит»'
                  : 'Значение не задано в свойствах документа',
            ];
            return {
              dom: createVariableInfoNode(def.title, def.description, meta),
            };
          },
        };
      }
    }

    // 2. Concise Markdown structural hints when hovering heading prefix or table divider
    if (offsetInLine <= 4 && /^\s{0,3}#{1,4}\s/.test(text)) {
      return {
        pos: line.from,
        end: line.from + Math.min(text.length, 6),
        above: true,
        create: () => ({
          dom: createVariableInfoNode(
            'Заголовок Markdown',
            'Уровни #–#### автоматически попадают в «Структуру» документа и оглавление.',
            ['Пример: ## Сводка по источникам']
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

export function createReportEditorExtensions(): Extension[] {
  return [
    variableContextField,
    EditorState.phrases.of(RUSSIAN_CODEMIRROR_PHRASES),
    EditorView.contentAttributes.of({
      lang: 'ru',
      spellcheck: 'true',
      'aria-label': 'Редактор исходного текста Markdown',
    }),
    EditorView.lineWrapping,
    markdown({ codeLanguages: languages }),
    syntaxHighlighting(REPORT_EDITOR_HIGHLIGHT),
    REPORT_EDITOR_THEME,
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
