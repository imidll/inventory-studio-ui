import { Compartment, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

export const lineWrappingCompartment = new Compartment();
export const themeModeCompartment = new Compartment();

export function reconfigureWordWrapEffect(wordWrap: boolean) {
  return lineWrappingCompartment.reconfigure(wordWrap ? EditorView.lineWrapping : []);
}

export function reconfigureEditorThemeEffect(isDark: boolean) {
  return themeModeCompartment.reconfigure(createSharedEditorTheme(isDark));
}

export const RUSSIAN_CODEMIRROR_PHRASES: Record<string, string> = {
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

function toSvgDataUrl(svgBody: string, attrs: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${svgBody}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function createWavyUnderlineUrl(strokeColor: string): string {
  return toSvgDataUrl(
    `<path d="m0 2.5 l2 -1.6 l1 0 l2 1.6 l1 0" stroke="${strokeColor}" fill="none" stroke-width="0.95"/>`,
    'width="6" height="3"'
  );
}

function createCircleMarkerUrl(fillColor: string, strokeColor: string): string {
  return toSvgDataUrl(
    `<circle cx="12" cy="12" r="9" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2.5"/>`,
    'viewBox="0 0 24 24"'
  );
}

export function createSharedEditorTheme(isDark: boolean): Extension {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'var(--bg-editor)',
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
        lineHeight: '1.65',
        backgroundColor: 'var(--bg-editor)',
      },
      '.cm-content': {
        padding: '0.875rem 0 2.5rem',
        caretColor: 'var(--accent-default)',
      },
      '.cm-line': {
        padding: '0 0.75rem 0 0.375rem',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--bg-editor-gutter)',
        color: 'var(--text-muted)',
        borderRight: '1px solid var(--border-editor-gutter)',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.75rem',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        minWidth: '2rem',
        padding: '0 0.5rem 0 0.375rem',
        textAlign: 'right',
      },
      '.cm-gutter-lint': {
        width: '1.25rem',
      },
      '.cm-gutter-lint .cm-gutterElement': {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 0.1875rem 0 0',
      },
      '.cm-lint-marker': {
        width: '0.6875rem',
        height: '0.6875rem',
      },
      '.cm-lint-marker-error': {
        content: createCircleMarkerUrl('#f87171', '#dc2626'),
      },
      '.cm-lint-marker-warning': {
        content: createCircleMarkerUrl('#fbbf24', '#d97706'),
      },
      '.cm-lint-marker-info': {
        content: createCircleMarkerUrl('#60a5fa', '#2563eb'),
      },
      '.cm-gutterElement': {
        padding: '0 0.25rem',
      },
      '&.cm-light .cm-activeLine, &.cm-dark .cm-activeLine, & .cm-activeLine': {
        backgroundColor: 'var(--editor-active-line-bg)',
      },
      '&.cm-light .cm-line.cm-error-lens-line-error, &.cm-dark .cm-line.cm-error-lens-line-error, & .cm-line.cm-error-lens-line-error':
        {
          backgroundColor: 'var(--editor-error-line-bg)',
        },
      '&.cm-light .cm-line.cm-error-lens-line-warning, &.cm-dark .cm-line.cm-error-lens-line-warning, & .cm-line.cm-error-lens-line-warning':
        {
          backgroundColor: 'var(--editor-warning-line-bg)',
        },
      '.cm-activeLineGutter': {
        backgroundColor: 'var(--bg-editor-gutter)',
        color: 'var(--text-secondary)',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'var(--accent-default)',
        borderLeftWidth: '2px',
        marginLeft: '-1px',
      },
      '&.cm-light > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-dark > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, & > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
        {
          backgroundColor: 'var(--editor-selection-unfocused-bg)',
        },
      '&.cm-light.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-dark.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
        {
          backgroundColor: 'var(--editor-selection-bg)',
        },
      '& .cm-content ::selection, & .cm-content *::selection': {
        backgroundColor: 'var(--editor-selection-bg)',
        color: 'inherit',
      },
      '.cm-report-var-token': {
        backgroundColor: 'var(--editor-token-bg)',
        border: '1px solid var(--editor-token-border)',
        color: 'var(--editor-token-text)',
        borderRadius: '0.25rem',
        padding: '0.0625rem 0.25rem',
      },
      '.cm-report-var-token-unknown': {
        backgroundColor: 'var(--status-warning-bg)',
        border: '1px solid var(--status-warning-border)',
        color: 'var(--status-warning-text)',
        borderRadius: '0.25rem',
        padding: '0.0625rem 0.25rem',
      },
      '.cm-panels': {
        backgroundColor: 'var(--bg-panel-subtle)',
        color: 'var(--text-primary)',
        borderColor: 'var(--border-subtle)',
      },
      '.cm-panel.cm-search': {
        padding: '0.375rem 0.625rem',
        fontFamily: 'var(--font-sans)',
        fontSize: '0.75rem',
      },
      '.cm-textfield': {
        backgroundColor: 'var(--bg-panel)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-xs)',
        padding: '0.1875rem 0.4375rem',
        outline: 'none',
      },
      '.cm-button': {
        backgroundImage: 'none',
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-xs)',
        padding: '0.1875rem 0.5rem',
        cursor: 'pointer',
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
        maxWidth: '28rem',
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
      '.cm-completionIcon-keyword::after': {
        content: '"К"',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.625rem',
        color: 'var(--accent-hover)',
      },
      '.cm-completionIcon-source::after': {
        content: '"▦"',
        fontSize: '0.6875rem',
        color: 'var(--accent-default)',
      },
      '.cm-completionIcon-column::after': {
        content: '"▤"',
        fontSize: '0.6875rem',
        color: 'var(--editor-token-text)',
      },
      '.cm-completionIcon-function::after': {
        content: '"ƒ"',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.75rem',
        color: 'var(--status-info-text)',
      },
      '.cm-completionIcon-severity::after': {
        content: '"!"',
        fontFamily: 'var(--font-mono)',
        color: 'var(--status-warning-text)',
      },
      '.cm-completionIcon-alias::after': {
        content: '"@"',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.625rem',
        color: 'var(--text-secondary)',
      },
      '.cm-completionIcon-computed::after': {
        content: '"="',
        fontFamily: 'var(--font-mono)',
        color: 'var(--status-success-text)',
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
        maxWidth: '12rem',
      },
      '.cm-tooltip.cm-completionInfo': {
        padding: '0.5rem 0.625rem',
        maxWidth: '19rem',
        lineHeight: '1.45',
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border-default)',
      },
      '.cm-tooltip-hover': {
        padding: '0.5rem 0.625rem',
        maxWidth: '21rem',
        lineHeight: '1.45',
      },
      '.cm-tooltip-lint': {
        padding: '0.25rem 0.5rem',
        maxWidth: '24rem',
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
        marginRight: '0.25rem',
        fontSize: '0.6875rem',
        cursor: 'pointer',
      },
      '.cm-diagnosticAction:hover': {
        backgroundColor: 'var(--bg-surface-hover)',
      },
      '.cm-lintRange': {
        backgroundPosition: 'left bottom',
        backgroundRepeat: 'repeat-x',
        paddingBottom: '2px',
      },
      '.cm-lintRange-warning': {
        backgroundImage: createWavyUnderlineUrl('#f59e0b'),
      },
      '.cm-lintRange-error': {
        backgroundImage: createWavyUnderlineUrl('#ef4444'),
      },
      '.cm-lintRange-info': {
        backgroundImage: createWavyUnderlineUrl('#3b82f6'),
      },
      '.cm-error-lens-inline': {
        display: 'inline-block',
        marginLeft: '1.5rem',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.78125rem',
        fontWeight: '400',
        opacity: '0.92',
        pointerEvents: 'none',
        userSelect: 'none',
        verticalAlign: 'baseline',
      },
      '.cm-error-lens-inline-error': {
        color: 'var(--editor-error-text)',
      },
      '.cm-error-lens-inline-warning': {
        color: 'var(--editor-warning-text)',
      },
    },
    { dark: isDark }
  );
}

export function createTooltipInfoNode(
  title: string,
  description: string,
  metaLines: string[]
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '0.1875rem';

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
    metaEl.style.paddingTop = '0.2rem';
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
