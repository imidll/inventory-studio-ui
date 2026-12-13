import type { SourceCellValue } from '@/entities/source/types';

export type AuditScenarioMode = 'rule' | 'reconciliation' | 'formula';

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low';

export type AuditFindingStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';

type AuditRunStatus = 'running' | 'completed' | 'failed' | 'cancelled';

export type AuditValueType = 'text' | 'number' | 'date' | 'boolean' | 'unknown';

export interface AuditFolder {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

interface AuditColumnBindingHint {
  columnId: string;
  header: string;
  index: number;
}

interface AuditSourceBindingHint {
  alias: string;
  fileId: string;
  fileName: string;
  datasetId: string;
  datasetName: string;
  columns: AuditColumnBindingHint[];
}

export interface AuditScript {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  mode: AuditScenarioMode;
  code: string;
  enabled: boolean;
  description: string;
  sourceBindings?: AuditSourceBindingHint[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditTemplate {
  id: string;
  mode: AuditScenarioMode;
  name: string;
  description: string;
  code: string;
}

export interface AuditSourceRowRef {
  alias: string;
  fileId: string;
  fileName: string;
  datasetId: string;
  datasetName: string;
  rowNumber: number;
  originalRowIndex: number;
}

export interface AuditResultColumn {
  key: string;
  label: string;
  type: AuditValueType;
}

export type AuditCellValue = SourceCellValue | boolean;

export interface AuditResultRow {
  id: string;
  runId: string;
  projectId: string;
  scriptId: string;
  scriptName: string;
  mode: AuditScenarioMode;
  severity?: AuditSeverity;
  message?: string;
  sourceRefs: AuditSourceRowRef[];
  groupedRowCount?: number;
  values: Record<string, AuditCellValue>;
  linkedFindingId?: string;
  fingerprint: string;
}

export interface AuditRunRecord {
  id: string;
  projectId: string;
  scriptId: string;
  scriptName: string;
  mode: AuditScenarioMode;
  status: AuditRunStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  scannedRows: number;
  matchedCount: number;
  columns: AuditResultColumn[];
  errorMessage?: string;
  truncatedByLimit?: boolean;
}

interface AuditFindingStatusEvent {
  status: AuditFindingStatus;
  changedAt: string;
  note?: string;
}

export interface AuditFinding {
  id: string;
  code: string;
  projectId: string;
  fingerprint: string;
  title: string;
  description: string;
  severity: AuditSeverity;
  status: AuditFindingStatus;
  assignee: string;
  scriptId: string;
  scriptName: string;
  mode: AuditScenarioMode;
  runId: string;
  resultId: string;
  sourceRefs: AuditSourceRowRef[];
  values: Record<string, AuditCellValue>;
  columnLabels?: Record<string, string>;
  statusHistory: AuditFindingStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface OpenAuditTab {
  scriptId: string;
  projectId: string;
  title: string;
}

export interface AuditEditorGroup {
  id: string;
  tabs: OpenAuditTab[];
  activeTabId: string | null;
}

export type AuditSelection =
  | { type: 'none' }
  | { type: 'folder'; folderId: string }
  | { type: 'script'; scriptId: string };

export interface StoredProjectAuditUiState {
  openTabs: OpenAuditTab[];
  activeTabId: string | null;
  editorGroups?: AuditEditorGroup[];
  activeGroupId?: string | null;
  expandedFolderIds: Record<string, boolean>;
}

export const AUDIT_SCENARIO_META: Record<
  AuditScenarioMode,
  {
    label: string;
    shortLabel: string;
    keyword: string;
    description: string;
  }
> = {
  rule: {
    label: 'Аудит правил',
    shortLabel: 'Правило',
    keyword: 'ПРАВИЛО',
    description: 'Проверка записей одного источника по условию и фиксация отклонений.',
  },
  reconciliation: {
    label: 'Сверка',
    shortLabel: 'Сверка',
    keyword: 'СВЕРКА',
    description: 'Сопоставление двух и более источников по ключу, расхождения и пропуски.',
  },
  formula: {
    label: 'Формулы',
    shortLabel: 'Формула',
    keyword: 'ФОРМУЛА',
    description: 'Вычисление производных показателей без изменения исходных файлов.',
  },
};

export const AUDIT_SEVERITY_META: Record<
  AuditSeverity,
  {
    ruLabel: 'Критическая' | 'Высокая' | 'Средняя' | 'Низкая';
    textVar: string;
    dotVar: string;
    bgVar: string;
    borderVar: string;
  }
> = {
  critical: {
    ruLabel: 'Критическая',
    textVar: 'var(--status-danger-text)',
    dotVar: 'var(--status-danger-dot)',
    bgVar: 'var(--status-danger-bg)',
    borderVar: 'var(--status-danger-border)',
  },
  high: {
    ruLabel: 'Высокая',
    textVar: 'var(--status-warning-text)',
    dotVar: 'var(--status-warning-dot)',
    bgVar: 'var(--status-warning-bg)',
    borderVar: 'var(--status-warning-border)',
  },
  medium: {
    ruLabel: 'Средняя',
    textVar: 'var(--status-info-text)',
    dotVar: 'var(--status-info-dot)',
    bgVar: 'var(--status-info-bg)',
    borderVar: 'var(--status-info-border)',
  },
  low: {
    ruLabel: 'Низкая',
    textVar: 'var(--status-neutral-text)',
    dotVar: 'var(--status-neutral-dot)',
    bgVar: 'var(--status-neutral-bg)',
    borderVar: 'var(--status-neutral-border)',
  },
};

export const AUDIT_FINDING_STATUS_LABELS: Record<AuditFindingStatus, string> = {
  open: 'Открыто',
  in_progress: 'В работе',
  resolved: 'Закрыто',
  dismissed: 'Отклонено',
};

const RU_SEVERITY_MAP: Record<string, AuditSeverity> = {
  критическая: 'critical',
  высокая: 'high',
  средняя: 'medium',
  низкая: 'low',
};

export function parseRussianSeverity(raw: string): AuditSeverity | null {
  return RU_SEVERITY_MAP[raw.trim().toLowerCase()] ?? null;
}

const INVALID_NAME_REGEX = /[\\/:*?"<>|]/;

function hasInvalidNameChars(value: string): boolean {
  if (INVALID_NAME_REGEX.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 32) return true;
  }
  return false;
}

export function createAuditId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateAuditFolderName(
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

export function validateAuditScriptName(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Имя скрипта не может быть пустым.' };
  }
  if (hasInvalidNameChars(trimmed)) {
    return { ok: false, error: 'Недопустимые символы в имени скрипта.' };
  }
  if (trimmed === '.' || trimmed === '..') {
    return { ok: false, error: 'Укажите корректное имя скрипта.' };
  }
  if (trimmed.length > 96) {
    return { ok: false, error: 'Имя скрипта не должно превышать 96 символов.' };
  }
  return { ok: true, value: trimmed };
}

export function normalizeAuditDescription(raw: string, maxLength = 240): string {
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

export function formatAuditTimestamp(isoString: string | null | undefined): string {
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

export function detectScenarioModeFromCode(
  code: string,
  fallback: AuditScenarioMode = 'rule'
): AuditScenarioMode {
  const stripped = code
    .replace(/--[^\n]*/g, ' ')
    .trimStart()
    .toUpperCase();
  if (stripped.startsWith('СВЕРКА')) return 'reconciliation';
  if (stripped.startsWith('ФОРМУЛА')) return 'formula';
  if (stripped.startsWith('ПРАВИЛО')) return 'rule';
  return fallback;
}

export const BUILT_IN_AUDIT_TEMPLATES: AuditTemplate[] = [
  {
    id: 'audit-tpl-rule-negative',
    mode: 'rule',
    name: 'Отрицательное количество или отклонение',
    description: 'Выявляет строки с отрицательным значением числового поля.',
    code: `ПРАВИЛО "Отрицательное отклонение количества"
ИЗ [Файл.xlsx].[Лист] КАК учёт
ПРОВЕРИТЬ учёт.[Отклонение количества] < 0
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Наименование объекта],
    учёт.[Отклонение количества]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'Обнаружено отрицательное отклонение количества.';
`,
  },
  {
    id: 'audit-tpl-rule-empty',
    mode: 'rule',
    name: 'Не заполнено обязательное поле (МОЛ / Статус)',
    description: 'Проверяет пустые значения и NULL с помощью функции ПУСТО().',
    code: `ПРАВИЛО "Пустое обязательное поле"
ИЗ [Файл.xlsx].[Лист] КАК учёт
ПРОВЕРИТЬ ПУСТО(учёт.[Статус])
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Наименование объекта],
    учёт.[МОЛ / участок],
    учёт.[Статус]
ВАЖНОСТЬ 'Средняя'
СООБЩЕНИЕ 'Не заполнено обязательное поле «Статус».';
`,
  },
  {
    id: 'audit-tpl-rule-threshold',
    mode: 'rule',
    name: 'Превышение денежного порога',
    description: 'Находит записи, где абсолютная сумма отклонения достигла порога.',
    code: `ПРАВИЛО "Крупное отклонение стоимости"
ИЗ [Файл.xlsx].[Лист] КАК учёт
ПРОВЕРИТЬ МОДУЛЬ(учёт.[Сумма отклонения]) >= 100000
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Наименование объекта],
    учёт.[Сумма отклонения]
ВАЖНОСТЬ 'Критическая'
СООБЩЕНИЕ 'Сумма отклонения превысила допустимый порог 100 000.';
`,
  },
  {
    id: 'audit-tpl-rec-diff',
    mode: 'reconciliation',
    name: 'Сверка различий по количеству',
    description: 'Сопоставляет два источника по ключу и находит расхождения.',
    code: `СВЕРКА "Различия между учётом и фактом"
ИЗ [Учёт.xlsx].[Лист1] КАК учёт
СОЕДИНИТЬ [Факт.xlsx].[Лист2] КАК факт
    ПО учёт.[Инвентарный номер] = факт.[Инвентарный номер]
ПРОВЕРИТЬ учёт.[Количество по учёту] <> факт.[Фактическое количество]
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Наименование объекта],
    учёт.[Количество по учёту] КАК [По учёту],
    факт.[Фактическое количество] КАК [По факту]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'Количество по учёту не совпадает с фактическим.';
`,
  },
  {
    id: 'audit-tpl-rec-missing',
    mode: 'reconciliation',
    name: 'Записи отсутствуют во втором источнике',
    description: 'Левое соединение для поиска строк, не найденных справа.',
    code: `СВЕРКА "Отсутствующие записи в справочнике"
ИЗ [Основной.xlsx].[Лист1] КАК лев
ЛЕВОЕ СОЕДИНЕНИЕ [Справочник.csv].[Лист2] КАК прав
    ПО лев.[МОЛ / участок] = прав.[МОЛ / участок]
ПРОВЕРИТЬ прав.[МОЛ / участок] ЕСТЬ NULL
ВЫБРАТЬ
    лев.[Инвентарный номер],
    лев.[Наименование объекта],
    лев.[МОЛ / участок]
ВАЖНОСТЬ 'Критическая'
СООБЩЕНИЕ 'Значение из основного реестра не найдено в справочнике.';
`,
  },
  {
    id: 'audit-tpl-rec-duplicates',
    mode: 'reconciliation',
    name: 'Поиск дубликатов по ключу',
    description: 'Группировка источника по ключу с проверкой КОЛИЧЕСТВО(*) > 1.',
    code: `СВЕРКА "Дубликаты инвентарных номеров"
ИЗ [Файл.xlsx].[Лист] КАК учёт
СГРУППИРОВАТЬ ПО учёт.[Инвентарный номер]
ИМЕЮЩИЕ КОЛИЧЕСТВО(*) > 1
ПРОВЕРИТЬ КОЛИЧЕСТВО(*) > 1
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    КОЛИЧЕСТВО(*) КАК [Число повторов]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'Обнаружен повторяющийся инвентарный номер.';
`,
  },
  {
    id: 'audit-tpl-rec-tolerance',
    mode: 'reconciliation',
    name: 'Сверка чисел с допуском',
    description: 'Проверяет превышение допустимой разницы между двумя источниками.',
    code: `СВЕРКА "Сверка с допуском 1 единица"
ИЗ [Учёт.xlsx].[Лист1] КАК учёт
СОЕДИНИТЬ [Факт.xlsx].[Лист2] КАК факт
    ПО учёт.[Инвентарный номер] = факт.[Инвентарный номер]
ПРОВЕРИТЬ МОДУЛЬ(учёт.[Количество по учёту] - факт.[Фактическое количество]) > 1
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Количество по учёту],
    факт.[Фактическое количество]
ВАЖНОСТЬ 'Средняя'
СООБЩЕНИЕ 'Расхождение между источниками превышает допуск.';
`,
  },
  {
    id: 'audit-tpl-formula-variance',
    mode: 'formula',
    name: 'Расчёт отклонения и суммы',
    description: 'Вычисляет разницу и долю отклонения без изменения исходных таблиц.',
    code: `ФОРМУЛА "Расчёт расхождений по позициям"
ИЗ [Файл.xlsx].[Лист] КАК учёт
ВЫЧИСЛИТЬ
    учёт.[Фактическое количество] - учёт.[Количество по учёту] КАК [Расчётное отклонение],
    МОДУЛЬ(учёт.[Сумма отклонения]) КАК [Модуль суммы]
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    учёт.[Наименование объекта],
    [Расчётное отклонение],
    [Модуль суммы]
СОРТИРОВАТЬ ПО [Модуль суммы] ПО УБЫВАНИЮ
ОГРАНИЧИТЬ 200;
`,
  },
  {
    id: 'audit-tpl-formula-normalize',
    mode: 'formula',
    name: 'Нормализация текста и длина кода',
    description: 'Очищает пробелы, приводим регистр и вычисляет длину кода.',
    code: `ФОРМУЛА "Нормализация инвентарных кодов"
ИЗ [Файл.xlsx].[Лист] КАК учёт
ВЫЧИСЛИТЬ
    СОКРАТИТЬПРОБЕЛЫ(ВЕРХНИЙРЕГИСТР(учёт.[Инвентарный номер])) КАК [Нормализованный код],
    ДЛИНА(СОКРАТИТЬПРОБЕЛЫ(учёт.[Инвентарный номер])) КАК [Длина кода]
ВЫБРАТЬ
    учёт.[Инвентарный номер],
    [Нормализованный код],
    [Длина кода]
ОГРАНИЧИТЬ 200;
`,
  },
];
