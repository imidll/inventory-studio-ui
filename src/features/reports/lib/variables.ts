import type { ReportAuditSummary } from '@/features/audit/adapters/reportsContextAdapter';

export type ReportVariableCategory = 'project' | 'report' | 'sources' | 'audit';
type ReportVariableAvailability = 'ready' | 'stage4';

export interface ReportVariableDefinition {
  key: string;
  token: string;
  category: ReportVariableCategory;
  title: string;
  description: string;
  valueType: string;
  sourceLabel: string;
  example: string;
  availability: ReportVariableAvailability;
}

export interface ReportVariableContext {
  projectName: string;
  sender?: string;
  recipient?: string;
  filesCount: number;
  datasetsCount: number;
  rowsCount: number;
  auditSummary?: ReportAuditSummary;
  now?: Date;
}

export const REPORT_VARIABLE_CATEGORY_LABELS: Record<ReportVariableCategory, string> = {
  project: 'Проект',
  report: 'Отчёт',
  sources: 'Источники',
  audit: 'Аудит',
};

export const REPORT_VARIABLES: ReportVariableDefinition[] = [
  {
    key: 'project.name',
    token: '{{project.name}}',
    category: 'project',
    title: 'Название проекта',
    description: 'Имя текущего проекта.',
    valueType: 'Строка',
    sourceLabel: 'Проект',
    example: 'Склад «Восток»',
    availability: 'ready',
  },
  {
    key: 'report.date',
    token: '{{report.date}}',
    category: 'report',
    title: 'Дата формирования',
    description: 'Текущая дата.',
    valueType: 'Дата',
    sourceLabel: 'Система',
    example: '12.12.2026',
    availability: 'ready',
  },
  {
    key: 'report.datetime',
    token: '{{report.datetime}}',
    category: 'report',
    title: 'Дата и время',
    description: 'Текущие локальные дата и время.',
    valueType: 'Дата и время',
    sourceLabel: 'Система',
    example: '12.12.2026, 14:30',
    availability: 'ready',
  },
  {
    key: 'report.sender',
    token: '{{report.sender}}',
    category: 'report',
    title: 'Отправитель отчёта',
    description: 'Отправитель из свойств документа.',
    valueType: 'Строка',
    sourceLabel: 'Свойства документа',
    example: 'Отдел инвентаризации',
    availability: 'ready',
  },
  {
    key: 'report.recipient',
    token: '{{report.recipient}}',
    category: 'report',
    title: 'Получатель отчёта',
    description: 'Получатель из свойств документа.',
    valueType: 'Строка',
    sourceLabel: 'Свойства документа',
    example: 'Руководитель склада',
    availability: 'ready',
  },
  {
    key: 'sources.files_count',
    token: '{{sources.files_count}}',
    category: 'sources',
    title: 'Файлов источников',
    description: 'Количество загруженных файлов.',
    valueType: 'Число',
    sourceLabel: 'Источники',
    example: '2',
    availability: 'ready',
  },
  {
    key: 'sources.datasets_count',
    token: '{{sources.datasets_count}}',
    category: 'sources',
    title: 'Наборов данных',
    description: 'Количество таблиц и листов.',
    valueType: 'Число',
    sourceLabel: 'Источники',
    example: '4',
    availability: 'ready',
  },
  {
    key: 'sources.rows_count',
    token: '{{sources.rows_count}}',
    category: 'sources',
    title: 'Всего строк',
    description: 'Сумма строк во всех источниках.',
    valueType: 'Число',
    sourceLabel: 'Источники',
    example: '1 240',
    availability: 'ready',
  },
  {
    key: 'audit.total_issues',
    token: '{{audit.total_issues}}',
    category: 'audit',
    title: 'Всего замечаний',
    description: 'Общее число оформленных замечаний аудита.',
    valueType: 'Число',
    sourceLabel: 'Аудит',
    example: '12',
    availability: 'ready',
  },
  {
    key: 'audit.open_issues',
    token: '{{audit.open_issues}}',
    category: 'audit',
    title: 'Открытые замечания',
    description: 'Число нерешённых и находящихся в работе замечаний.',
    valueType: 'Число',
    sourceLabel: 'Аудит',
    example: '8',
    availability: 'ready',
  },
  {
    key: 'audit.critical_issues',
    token: '{{audit.critical_issues}}',
    category: 'audit',
    title: 'Критичные замечания',
    description: 'Число активных критических замечаний.',
    valueType: 'Число',
    sourceLabel: 'Аудит',
    example: '2',
    availability: 'ready',
  },
  {
    key: 'audit.stats_table',
    token: '{{audit.stats_table}}',
    category: 'audit',
    title: 'Таблица статистики',
    description: 'Сводная таблица показателей аудита и замечаний.',
    valueType: 'Таблица',
    sourceLabel: 'Аудит',
    example: 'Таблица',
    availability: 'ready',
  },
  {
    key: 'audit.issues_table',
    token: '{{audit.issues_table}}',
    category: 'audit',
    title: 'Таблица замечаний',
    description: 'Перечень оформленных замечаний аудита.',
    valueType: 'Таблица',
    sourceLabel: 'Аудит',
    example: 'Таблица',
    availability: 'ready',
  },
  {
    key: 'audit.hq2_table',
    token: '{{audit.hq2_table}}',
    category: 'audit',
    title: 'Таблица Штаб № 2',
    description: 'Сводка замечаний, переданных в Штаб № 2.',
    valueType: 'Таблица',
    sourceLabel: 'Аудит',
    example: 'Таблица',
    availability: 'ready',
  },
];

const VARIABLE_MAP = new Map<string, ReportVariableDefinition>(
  REPORT_VARIABLES.map((v) => [v.key, v])
);

export function getReportVariableByKey(key: string): ReportVariableDefinition | undefined {
  return VARIABLE_MAP.get(key);
}

function formatRussianDate(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function formatRussianDateTime(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatRussianNumber(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(value);
}

function escapeMarkdownInlineValue(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]|])/g, '\\$1');
}

function escapeHtmlAttrOrText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface VariableResolutionItem {
  key: string;
  token: string;
  status: 'resolved' | 'unset-metadata' | 'stage4' | 'unknown';
  displayValue: string;
}

export interface ResolveReportVariablesResult {
  resolvedMarkdown: string;
  items: VariableResolutionItem[];
  reservedAuditTokens: string[];
  unknownTokens: string[];
  unsetMetadataTokens: string[];
}

export function resolveReportVariableValue(
  key: string,
  context: ReportVariableContext
): { status: VariableResolutionItem['status']; rawValue: string; escapedMarkdown: string } {
  const now = context.now ?? new Date();

  switch (key) {
    case 'project.name': {
      const val = context.projectName || '';
      return {
        status: 'resolved',
        rawValue: val,
        escapedMarkdown: escapeMarkdownInlineValue(val),
      };
    }
    case 'report.date': {
      const val = formatRussianDate(now);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'report.datetime': {
      const val = formatRussianDateTime(now);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'report.sender': {
      const trimmed = (context.sender ?? '').trim();
      if (!trimmed) {
        return { status: 'unset-metadata', rawValue: '', escapedMarkdown: '{{report.sender}}' };
      }
      return {
        status: 'resolved',
        rawValue: trimmed,
        escapedMarkdown: escapeMarkdownInlineValue(trimmed),
      };
    }
    case 'report.recipient': {
      const trimmed = (context.recipient ?? '').trim();
      if (!trimmed) {
        return { status: 'unset-metadata', rawValue: '', escapedMarkdown: '{{report.recipient}}' };
      }
      return {
        status: 'resolved',
        rawValue: trimmed,
        escapedMarkdown: escapeMarkdownInlineValue(trimmed),
      };
    }
    case 'sources.files_count': {
      const val = formatRussianNumber(context.filesCount);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'sources.datasets_count': {
      const val = formatRussianNumber(context.datasetsCount);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'sources.rows_count': {
      const val = formatRussianNumber(context.rowsCount);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'audit.total_issues': {
      const summary = context.auditSummary;
      if (!summary || !summary.hasAuditData) {
        return { status: 'resolved', rawValue: '—', escapedMarkdown: '—' };
      }
      const val = formatRussianNumber(summary.totalIssues);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'audit.open_issues': {
      const summary = context.auditSummary;
      if (!summary || !summary.hasAuditData) {
        return { status: 'resolved', rawValue: '—', escapedMarkdown: '—' };
      }
      const val = formatRussianNumber(summary.openIssues);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'audit.critical_issues': {
      const summary = context.auditSummary;
      if (!summary || !summary.hasAuditData) {
        return { status: 'resolved', rawValue: '—', escapedMarkdown: '—' };
      }
      const val = formatRussianNumber(summary.criticalIssues);
      return { status: 'resolved', rawValue: val, escapedMarkdown: val };
    }
    case 'audit.stats_table': {
      const summary = context.auditSummary;
      const md = summary
        ? summary.statsTableMarkdown
        : '> Проверка аудита в проекте ещё не выполнялась.';
      return {
        status: 'resolved',
        rawValue: summary?.hasAuditData ? `Запусков: ${summary.runsCount}` : 'Нет данных аудита',
        escapedMarkdown: md,
      };
    }
    case 'audit.issues_table': {
      const summary = context.auditSummary;
      const md = summary
        ? summary.issuesTableMarkdown
        : '> Оформленных замечаний аудита пока нет.';
      return {
        status: 'resolved',
        rawValue: summary?.hasAuditData ? `Замечаний: ${summary.totalIssues}` : 'Нет замечаний',
        escapedMarkdown: md,
      };
    }
    case 'audit.hq2_table': {
      const summary = context.auditSummary;
      const md = summary
        ? summary.hq2TableMarkdown
        : '> Замечаний, переданных в Штаб № 2, пока нет.';
      return {
        status: 'resolved',
        rawValue: summary?.hasAuditData ? 'Сводка по Штабу № 2' : 'Нет данных',
        escapedMarkdown: md,
      };
    }
    default: {
      const def = VARIABLE_MAP.get(key);
      if (def?.availability === 'stage4') {
        return {
          status: 'stage4',
          rawValue: def.token,
          escapedMarkdown: def.token,
        };
      }
      return {
        status: 'unknown',
        rawValue: `{{${key}}}`,
        escapedMarkdown: `{{${key}}}`,
      };
    }
  }
}

function replaceTokensOutsideCode(
  line: string,
  replacer: (key: string, fullMatch: string) => string
): string {
  let result = '';
  let i = 0;

  while (i < line.length) {
    if (line[i] === '`') {
      let tickCount = 0;
      while (i + tickCount < line.length && line[i + tickCount] === '`') {
        tickCount += 1;
      }
      const fence = '`'.repeat(tickCount);
      const closeIdx = line.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        result += line.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount;
        continue;
      }
      result += fence;
      i += tickCount;
      continue;
    }

    if (line[i] === '{' && line[i + 1] === '{') {
      const closeIdx = line.indexOf('}}', i + 2);
      if (closeIdx !== -1) {
        const inner = line.slice(i + 2, closeIdx).trim();
        const fullMatch = line.slice(i, closeIdx + 2);
        if (/^[a-zA-Z0-9_.]+$/.test(inner)) {
          result += replacer(inner, fullMatch);
          i = closeIdx + 2;
          continue;
        }
      }
    }

    result += line[i];
    i += 1;
  }

  return result;
}

export function resolveReportVariables(
  markdown: string,
  context: ReportVariableContext,
  target: 'preview' | 'export' = 'preview'
): ResolveReportVariablesResult {
  const lines = markdown.split(/\r?\n/);
  const outputLines: string[] = [];

  const itemsByKey = new Map<string, VariableResolutionItem>();
  const reservedSet = new Set<string>();
  const unknownSet = new Set<string>();
  const unsetSet = new Set<string>();

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '';
      const ch = marker[0] ?? '';
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = marker.length;
      } else if (ch === fenceChar && marker.length >= fenceLen && (fenceMatch[2] ?? '').trim() === '') {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      outputLines.push(line);
      continue;
    }

    if (inFence) {
      outputLines.push(line);
      continue;
    }

    const replaced = replaceTokensOutsideCode(line, (key, fullMatch) => {
      const resolved = resolveReportVariableValue(key, context);

      if (!itemsByKey.has(key)) {
        itemsByKey.set(key, {
          key,
          token: fullMatch,
          status: resolved.status,
          displayValue:
            resolved.status === 'resolved'
              ? resolved.rawValue
              : resolved.status === 'stage4'
                ? 'Будет доступно на Этапе 4 («Аудит»)'
                : resolved.status === 'unset-metadata'
                  ? 'Не задано в свойствах документа'
                  : 'Неизвестная переменная',
        });
      }

      if (resolved.status === 'stage4') {
        reservedSet.add(fullMatch);
        if (target === 'preview') {
          const escapedTok = escapeHtmlAttrOrText(fullMatch);
          return `<span class="report-token-pending" title="Данные станут доступны после реализации панели «Аудит»">${escapedTok}<span class="report-token-pending-note">Этап 4: «Аудит»</span></span>`;
        }
        return fullMatch;
      }

      if (resolved.status === 'unset-metadata') {
        unsetSet.add(fullMatch);
        if (target === 'preview') {
          const escapedTok = escapeHtmlAttrOrText(fullMatch);
          return `<span class="report-token-pending" title="Заполните поле в инспекторе документа">${escapedTok}<span class="report-token-pending-note">не задано</span></span>`;
        }
        return fullMatch;
      }

      if (resolved.status === 'unknown') {
        unknownSet.add(fullMatch);
        if (target === 'preview') {
          const escapedTok = escapeHtmlAttrOrText(fullMatch);
          return `<span class="report-token-pending" title="Переменная не зарегистрирована">${escapedTok}<span class="report-token-pending-note">неизвестная переменная</span></span>`;
        }
        return fullMatch;
      }

      return resolved.escapedMarkdown;
    });

    outputLines.push(replaced);
  }

  return {
    resolvedMarkdown: outputLines.join('\n'),
    items: Array.from(itemsByKey.values()),
    reservedAuditTokens: Array.from(reservedSet),
    unknownTokens: Array.from(unknownSet),
    unsetMetadataTokens: Array.from(unsetSet),
  };
}
