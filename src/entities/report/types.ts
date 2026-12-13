export interface ReportFolder {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportDocument {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  content: string;
  sender?: string;
  recipient?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportTemplate {
  id: string;
  projectId: string | null;
  name: string;
  description: string;
  content: string;
  isBuiltIn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OpenReportTab {
  docId: string;
  projectId: string;
  title: string;
  pinned?: boolean;
}

export type ReportsViewMode = 'split' | 'editor' | 'preview';

export interface ReportEditorGroup {
  id: string;
  tabs: OpenReportTab[];
  activeTabId: string | null;
  viewMode?: ReportsViewMode;
}

export type ReportsSelection =
  | { type: 'none' }
  | { type: 'folder'; folderId: string }
  | { type: 'document'; docId: string };

export interface StoredProjectReportsUiState {
  openTabs: OpenReportTab[];
  activeTabId: string | null;
  editorGroups?: ReportEditorGroup[];
  activeGroupId?: string | null;
  expandedFolderIds: Record<string, boolean>;
  viewMode: ReportsViewMode;
}

const INVALID_NAME_REGEX = /[\\/:*?"<>|]/;

function hasInvalidNameChars(value: string): boolean {
  if (INVALID_NAME_REGEX.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 32) return true;
  }
  return false;
}

export function createReportId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateReportFolderName(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Название папки не может быть пустым.' };
  }
  if (hasInvalidNameChars(trimmed)) {
    return { ok: false, error: 'Недопустимые символы в названии папки.' };
  }
  if (trimmed.length > 64) {
    return { ok: false, error: 'Максимум 64 символа.' };
  }
  return { ok: true, value: trimmed };
}

export function validateAndNormalizeReportFileName(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Имя документа не может быть пустым.' };
  }
  if (hasInvalidNameChars(trimmed)) {
    return { ok: false, error: 'Недопустимые символы в имени документа.' };
  }

  let stem = trimmed;
  if (/\.md$/i.test(trimmed)) {
    stem = trimmed.slice(0, -3).trim();
  }
  if (!stem || stem === '.' || stem === '..') {
    return { ok: false, error: 'Укажите корректное имя документа перед расширением .md.' };
  }

  const finalName = `${stem}.md`;
  if (finalName.length > 96) {
    return { ok: false, error: 'Имя документа не должно превышать 96 символов.' };
  }
  return { ok: true, value: finalName };
}

export function formatReportTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

export function normalizeReportMetadataText(raw: string, maxLength = 160): string {
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

const BUILTIN_TIMESTAMP = '2026-01-01T00:00:00.000Z';

export const BUILT_IN_REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: 'tpl-builtin-empty',
    projectId: null,
    name: 'Пустой документ',
    description: 'Минимальная заготовка Markdown-документа с заголовком и датой.',
    content: `# Новый документ\n\nДата формирования: {{report.date}}\n\n`,
    isBuiltIn: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: 'tpl-builtin-basic',
    projectId: null,
    name: 'Базовая структура отчёта',
    description: 'Заголовок, реквизиты отчёта, показатели источников и разделы для выводов.',
    content: `# Отчёт по проекту «{{project.name}}»

Дата формирования: {{report.date}}  
Отправитель: {{report.sender}}  
Получатель: {{report.recipient}}

## 1. Общие сведения

Документ подготовлен в рабочей области проекта **{{project.name}}** по состоянию на {{report.datetime}}.

## 2. Сводка загруженных источников

| Показатель | Значение |
| --- | --- |
| Импортированных файлов | {{sources.files_count}} |
| Наборов данных / листов | {{sources.datasets_count}} |
| Всего строк в источниках | {{sources.rows_count}} |

## 3. Основные наблюдения и комментарии

- Укажите ключевые факты по результатам рассмотрения таблиц источников.
- Зафиксируйте вопросы или уточнения для следующих этапов работы.

## 4. Итоги

Краткое резюме и дальнейшие шаги.
`,
    isBuiltIn: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: 'tpl-builtin-sources-summary',
    projectId: null,
    name: 'Сводка по источникам',
    description: 'Краткий информационный лист со статистикой по файлам, листам и строкам проекта.',
    content: `# Сводка по источникам проекта «{{project.name}}»

Сформировано: {{report.datetime}}

| Метрика источников | Количество |
| --- | --- |
| Файлы источников | {{sources.files_count}} |
| Листы и таблицы | {{sources.datasets_count}} |
| Строки данных | {{sources.rows_count}} |

> Примечание: показатели автоматически рассчитываются на основании фактически загруженных таблиц проекта.
`,
    isBuiltIn: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
];
