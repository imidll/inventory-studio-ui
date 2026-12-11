import { isProjectStatus, type Project, type ProjectStatus } from '@/entities/project/types';

type ProjectSortKey = 'updated' | 'created' | 'name';

interface Qualifier<T> {
  value: T;
  negated: boolean;
}

interface ParsedProjectQuery {
  textTerms: string[];
  phrases: string[];
  statuses: Qualifier<ProjectStatus>[];
  favorites: Qualifier<true>[];
  demos: Qualifier<true>[];
  archived: Qualifier<true>[];
  tags: Qualifier<string>[];
  updatedWindows: Qualifier<7 | 30>[];
  createdRanges: Qualifier<{ fromMs: number; toMs: number }>[];
  sortBy: ProjectSortKey;
  hasExplicitSort: boolean;
  hasActiveFilters: boolean;
  warnings: string[];
}

export interface ProjectSearchResult {
  items: Project[];
  parsed: ParsedProjectQuery;
}

const STATUS_ALIASES: Record<string, ProjectStatus> = {
  'not-started': 'not-started',
  'не-начат': 'not-started',
  неначат: 'not-started',
  'in-progress': 'in-progress',
  'в-работе': 'in-progress',
  вработе: 'in-progress',
  'needs-attention': 'needs-attention',
  'требует-внимания': 'needs-attention',
  внимание: 'needs-attention',
  'in-review': 'in-review',
  'на-проверке': 'in-review',
  проверка: 'in-review',
  completed: 'completed',
  завершён: 'completed',
  завершен: 'completed',
};

const KEY_ALIASES: Record<string, 'status' | 'is' | 'tag' | 'updated' | 'created' | 'sort'> = {
  status: 'status',
  статус: 'status',
  is: 'is',
  тип: 'is',
  признак: 'is',
  tag: 'tag',
  тег: 'tag',
  updated: 'updated',
  обновлён: 'updated',
  обновлен: 'updated',
  created: 'created',
  создан: 'created',
  sort: 'sort',
  сортировка: 'sort',
};

function resolveStatusValue(raw: string): ProjectStatus | null {
  const normalized = raw.toLowerCase();
  if (isProjectStatus(normalized)) return normalized;
  return STATUS_ALIASES[normalized] ?? null;
}

function tokenizeQuery(input: string): { tokens: string[]; hasUnclosedQuote: boolean } {
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === undefined) continue;

    if (ch === '"') {
      if (inQuotes) {
        if (current.length > 0) {
          tokens.push(`"${current}"`);
        }
        current = '';
        inQuotes = false;
      } else {
        if (current.trim().length > 0) {
          tokens.push(current.trim());
          current = '';
        }
        inQuotes = true;
      }
      continue;
    }

    if (!inQuotes && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }

    current += ch;
  }

  if (inQuotes) {
    if (current.length > 0) {
      tokens.push(`"${current}"`);
    }
    return { tokens, hasUnclosedQuote: true };
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return { tokens, hasUnclosedQuote: false };
}

function parseIsoDayStart(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const parsed = Date.parse(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) return null;
  const check = new Date(parsed).toISOString().slice(0, 10);
  return check === dateStr ? parsed : null;
}

function parseIsoDayEnd(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const parsed = Date.parse(`${dateStr}T23:59:59.999Z`);
  if (Number.isNaN(parsed)) return null;
  const check = new Date(parsed).toISOString().slice(0, 10);
  return check === dateStr ? parsed : null;
}

function parseProjectSearchQuery(rawQuery: string): ParsedProjectQuery {
  const parsed: ParsedProjectQuery = {
    textTerms: [],
    phrases: [],
    statuses: [],
    favorites: [],
    demos: [],
    archived: [],
    tags: [],
    updatedWindows: [],
    createdRanges: [],
    sortBy: 'updated',
    hasExplicitSort: false,
    hasActiveFilters: false,
    warnings: [],
  };

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return parsed;
  }

  const { tokens, hasUnclosedQuote } = tokenizeQuery(trimmed);
  if (hasUnclosedQuote) {
    parsed.warnings.push('Незакрытая кавычка: фраза сопоставляется до конца строки.');
  }

  for (const token of tokens) {
    if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
      const phrase = token.slice(1, -1).trim().toLowerCase();
      if (phrase) {
        parsed.phrases.push(phrase);
      }
      continue;
    }

    const negated = token.startsWith('-') && token.length > 1;
    const withoutNegation = negated ? token.slice(1) : token;
    const isAtSyntax = withoutNegation.startsWith('@');
    const body = isAtSyntax ? withoutNegation.slice(1) : withoutNegation;

    if (isAtSyntax && !body) {
      continue;
    }

    const separatorIdx = isAtSyntax ? body.indexOf('=') : body.indexOf(':');
    const fallbackColonIdx = isAtSyntax && separatorIdx < 0 ? body.indexOf(':') : -1;
    const activeSepIdx = separatorIdx >= 0 ? separatorIdx : fallbackColonIdx;

    if (activeSepIdx <= 0) {
      if (isAtSyntax) {
        continue;
      }
      parsed.textTerms.push(token.toLowerCase());
      continue;
    }

    const rawKey = body.slice(0, activeSepIdx).toLowerCase();
    const mappedKey = KEY_ALIASES[rawKey];
    const rawValue = body.slice(activeSepIdx + 1);
    const value = rawValue.toLowerCase();

    if (!value) {
      if (!isAtSyntax) {
        parsed.warnings.push(`Пустое значение для фильтра «${rawKey}:».`);
      }
      continue;
    }

    if (!mappedKey) {
      parsed.warnings.push(`Неизвестный фильтр «${isAtSyntax ? `@${rawKey}=` : `${rawKey}:`}».`);
      continue;
    }

    switch (mappedKey) {
      case 'status': {
        const resolved = resolveStatusValue(value);
        if (resolved) {
          parsed.statuses.push({ value: resolved, negated });
        } else {
          parsed.warnings.push(`Неизвестный статус «${rawValue}».`);
        }
        break;
      }

      case 'is': {
        if (value === 'favorite' || value === 'избранное' || value === 'избранный') {
          parsed.favorites.push({ value: true, negated });
        } else if (value === 'demo' || value === 'демо') {
          parsed.demos.push({ value: true, negated });
        } else if (
          value === 'archive' ||
          value === 'archived' ||
          value === 'архив' ||
          value === 'архивные' ||
          value === 'архивный'
        ) {
          parsed.archived.push({ value: true, negated });
        } else {
          parsed.warnings.push(
            `Неизвестное значение «${rawValue}» для @is=. Доступно: избранное, демо, архив.`
          );
        }
        break;
      }

      case 'tag': {
        parsed.tags.push({ value, negated });
        break;
      }

      case 'updated': {
        if (value === '7d' || value === '7д') {
          parsed.updatedWindows.push({ value: 7, negated });
        } else if (value === '30d' || value === '30д') {
          parsed.updatedWindows.push({ value: 30, negated });
        } else {
          parsed.warnings.push(
            `Неподдерживаемый период «${rawValue}» для @updated=. Используйте 7д или 30д.`
          );
        }
        break;
      }

      case 'created': {
        const parts = rawValue.split('..');
        const fromStr = parts[0];
        const toStr = parts[1];
        if (parts.length !== 2 || !fromStr || !toStr) {
          parsed.warnings.push(
            `Неверный диапазон «${rawValue}» для @created=. Формат: ГГГГ-ММ-ДД..ГГГГ-ММ-ДД.`
          );
          break;
        }
        const fromMs = parseIsoDayStart(fromStr);
        const toMs = parseIsoDayEnd(toStr);
        if (fromMs === null || toMs === null || fromMs > toMs) {
          parsed.warnings.push(
            `Некорректные даты в «${rawValue}». Ожидается ГГГГ-ММ-ДД..ГГГГ-ММ-ДД.`
          );
          break;
        }
        parsed.createdRanges.push({ value: { fromMs, toMs }, negated });
        break;
      }

      case 'sort': {
        if (negated) {
          parsed.warnings.push('Сортировка @sort= не поддерживает отрицание.');
          break;
        }
        if (value === 'name' || value === 'имя' || value === 'названию' || value === 'название') {
          parsed.sortBy = 'name';
          parsed.hasExplicitSort = true;
        } else if (value === 'updated' || value === 'обновлению' || value === 'обновление') {
          parsed.sortBy = 'updated';
          parsed.hasExplicitSort = true;
        } else if (value === 'created' || value === 'созданию' || value === 'создание') {
          parsed.sortBy = 'created';
          parsed.hasExplicitSort = true;
        } else {
          parsed.warnings.push(
            `Неизвестная сортировка «${rawValue}» для @sort=. Доступно: названию, обновлению, созданию.`
          );
        }
        break;
      }
    }
  }

  parsed.hasActiveFilters =
    parsed.statuses.length > 0 ||
    parsed.favorites.length > 0 ||
    parsed.demos.length > 0 ||
    parsed.archived.length > 0 ||
    parsed.tags.length > 0 ||
    parsed.updatedWindows.length > 0 ||
    parsed.createdRanges.length > 0 ||
    parsed.hasExplicitSort;

  return parsed;
}

export function filterAndSortProjects(
  projects: Project[],
  rawQuery: string,
  nowMs: number = Date.now()
): ProjectSearchResult {
  const parsed = parseProjectSearchQuery(rawQuery);
  const dayMs = 24 * 60 * 60 * 1000;

  const matched = projects.filter((project) => {
    const haystack = `${project.name}\n${project.description}`.toLowerCase();

    for (const term of parsed.textTerms) {
      if (!haystack.includes(term)) return false;
    }

    for (const phrase of parsed.phrases) {
      if (!haystack.includes(phrase)) return false;
    }

    const positiveStatuses = parsed.statuses.filter((s) => !s.negated);
    const negatedStatuses = parsed.statuses.filter((s) => s.negated);
    if (
      positiveStatuses.length > 0 &&
      !positiveStatuses.some((s) => s.value === project.status)
    ) {
      return false;
    }
    if (negatedStatuses.some((s) => s.value === project.status)) {
      return false;
    }

    for (const fav of parsed.favorites) {
      const matches = project.isFavorite === fav.value;
      if (fav.negated ? matches : !matches) return false;
    }

    for (const demo of parsed.demos) {
      const matches = project.isDemo === demo.value;
      if (demo.negated ? matches : !matches) return false;
    }

    for (const arch of parsed.archived) {
      const matches = project.isArchived === arch.value;
      if (arch.negated ? matches : !matches) return false;
    }

    const projectTags = project.tags.map((t) => t.toLowerCase());
    for (const tagFilter of parsed.tags) {
      const hasTag = projectTags.includes(tagFilter.value);
      if (tagFilter.negated ? hasTag : !hasTag) return false;
    }

    const updatedMs = Date.parse(project.updatedAt);
    for (const win of parsed.updatedWindows) {
      const withinWindow = !Number.isNaN(updatedMs) && nowMs - updatedMs <= win.value * dayMs;
      if (win.negated ? withinWindow : !withinWindow) return false;
    }

    const createdMs = Date.parse(project.createdAt);
    for (const range of parsed.createdRanges) {
      const withinRange =
        !Number.isNaN(createdMs) &&
        createdMs >= range.value.fromMs &&
        createdMs <= range.value.toMs;
      if (range.negated ? withinRange : !withinRange) return false;
    }

    return true;
  });

  const sorted = [...matched].sort((a, b) => {
    if (parsed.sortBy === 'name') {
      return a.name.localeCompare(b.name, 'ru');
    }
    if (parsed.sortBy === 'created') {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  return { items: sorted, parsed };
}
