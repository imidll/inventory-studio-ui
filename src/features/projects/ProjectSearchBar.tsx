import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Search, X } from 'lucide-react';
import { SearchSyntaxPopover } from '@/features/projects/SearchSyntaxPopover';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { Input } from '@/shared/ui/Input';

interface ProjectSearchBarProps {
  value: string;
  hasActiveFilters: boolean;
  availableTags: string[];
  onValueChange: (nextValue: string) => void;
}

interface SuggestionItem {
  id: string;
  insertText: string;
  label: string;
  description: string;
  appendSpace: boolean;
}

interface ActiveTokenInfo {
  start: number;
  end: number;
  negated: boolean;
  body: string;
}

const KEY_SUGGESTIONS: Array<{
  key: 'status' | 'is' | 'tag' | 'updated' | 'created' | 'sort';
  token: string;
  label: string;
  description: string;
  aliases: string[];
  supportsNegation: boolean;
}> = [
  {
    key: 'status',
    token: 'status=',
    label: 'Статус проекта',
    description: 'Фильтр по статусу проекта',
    aliases: ['status', 'статус'],
    supportsNegation: true,
  },
  {
    key: 'is',
    token: 'is=',
    label: 'Признак проекта',
    description: 'Фильтр по признаку проекта',
    aliases: ['is', 'тип', 'признак', 'избранное', 'демо', 'архив'],
    supportsNegation: true,
  },
  {
    key: 'tag',
    token: 'tag=',
    label: 'Тег проекта',
    description: 'Фильтр по тегу проекта',
    aliases: ['tag', 'тег'],
    supportsNegation: true,
  },
  {
    key: 'updated',
    token: 'updated=',
    label: 'Обновлён за период',
    description: 'Фильтр по сроку обновления',
    aliases: ['updated', 'обновлен', 'обновлён', 'период'],
    supportsNegation: true,
  },
  {
    key: 'created',
    token: 'created=',
    label: 'Дата создания',
    description: 'Диапазон даты создания',
    aliases: ['created', 'создан', 'дата'],
    supportsNegation: true,
  },
  {
    key: 'sort',
    token: 'sort=',
    label: 'Сортировка списка',
    description: 'Порядок сортировки проектов',
    aliases: ['sort', 'сортировка'],
    supportsNegation: false,
  },
];

const VALUE_SUGGESTIONS: Record<
  'status' | 'is' | 'updated' | 'sort',
  Array<{ value: string; label: string; description: string; aliases: string[] }>
> = {
  status: [
    {
      value: 'в-работе',
      label: 'В работе',
      description: 'Статус «В работе»',
      aliases: ['в-работе', 'in-progress', 'работа'],
    },
    {
      value: 'на-проверке',
      label: 'На проверке',
      description: 'Статус «На проверке»',
      aliases: ['на-проверке', 'in-review', 'проверка'],
    },
    {
      value: 'требует-внимания',
      label: 'Требует внимания',
      description: 'Статус «Требует внимания»',
      aliases: ['требует-внимания', 'needs-attention', 'внимание'],
    },
    {
      value: 'не-начат',
      label: 'Не начат',
      description: 'Статус «Не начат»',
      aliases: ['не-начат', 'not-started', 'новый'],
    },
    {
      value: 'завершён',
      label: 'Завершён',
      description: 'Статус «Завершён»',
      aliases: ['завершён', 'завершен', 'completed', 'готов'],
    },
  ],
  is: [
    {
      value: 'избранное',
      label: 'Избранное',
      description: 'Только избранные проекты',
      aliases: ['избранное', 'favorite', 'звезда'],
    },
    {
      value: 'демо',
      label: 'Демо-проекты',
      description: 'Только демонстрационные проекты',
      aliases: ['демо', 'demo'],
    },
    {
      value: 'архив',
      label: 'Архивные проекты',
      description: 'Только архивные проекты',
      aliases: ['архив', 'archive'],
    },
  ],
  updated: [
    {
      value: '7д',
      label: 'За 7 дней',
      description: 'Обновлены за последнюю неделю',
      aliases: ['7д', '7d', 'неделя'],
    },
    {
      value: '30д',
      label: 'За 30 дней',
      description: 'Обновлены за последний месяц',
      aliases: ['30д', '30d', 'месяц'],
    },
  ],
  sort: [
    {
      value: 'обновлению',
      label: 'По обновлению',
      description: 'Сначала недавно изменённые',
      aliases: ['обновлению', 'updated'],
    },
    {
      value: 'созданию',
      label: 'По созданию',
      description: 'Сначала недавно созданные',
      aliases: ['созданию', 'created'],
    },
    {
      value: 'названию',
      label: 'По названию',
      description: 'По алфавиту',
      aliases: ['названию', 'name', 'алфавит'],
    },
  ],
};

function findActiveAtToken(text: string, caretPos: number): ActiveTokenInfo | null {
  const safeCaret = Math.max(0, Math.min(caretPos, text.length));

  let start = safeCaret;
  while (start > 0 && !/\s/.test(text[start - 1] ?? '')) {
    start -= 1;
  }

  let end = safeCaret;
  while (end < text.length && !/\s/.test(text[end] ?? '')) {
    end += 1;
  }

  const token = text.slice(start, end);
  if (token.startsWith('-@')) {
    return { start, end, negated: true, body: token.slice(2) };
  }
  if (token.startsWith('@')) {
    return { start, end, negated: false, body: token.slice(1) };
  }
  return null;
}

function resolveKeyKind(rawKey: string): 'status' | 'is' | 'tag' | 'updated' | 'created' | 'sort' | null {
  const normalized = rawKey.toLowerCase();
  if (normalized === 'status' || normalized === 'статус') return 'status';
  if (normalized === 'is' || normalized === 'тип' || normalized === 'признак') return 'is';
  if (normalized === 'tag' || normalized === 'тег') return 'tag';
  if (normalized === 'updated' || normalized === 'обновлён' || normalized === 'обновлен') return 'updated';
  if (normalized === 'created' || normalized === 'создан') return 'created';
  if (normalized === 'sort' || normalized === 'сортировка') return 'sort';
  return null;
}

function buildDateRangePresets(): Array<{ value: string; label: string; description: string }> {
  const now = new Date();
  const year = now.getFullYear();
  const toIso = now.toISOString().slice(0, 10);
  const thirtyAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  return [
    {
      value: `${year}-01-01..${year}-12-31`,
      label: `За ${year} год`,
      description: 'Фильтр за текущий год',
    },
    {
      value: `${thirtyAgo}..${toIso}`,
      label: 'За 30 дней',
      description: 'Фильтр за последние 30 дней',
    },
  ];
}

export function ProjectSearchBar({
  value,
  hasActiveFilters,
  availableTags,
  onValueChange,
}: ProjectSearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [caretPos, setCaretPos] = useState(value.length);
  const [activeIndex, setActiveIndex] = useState(0);

  const activeToken = useMemo(
    () => (focused && !dismissed ? findActiveAtToken(value, caretPos) : null),
    [focused, dismissed, value, caretPos]
  );

  const suggestions: SuggestionItem[] = useMemo(() => {
    if (!activeToken) return [];

    const prefix = activeToken.negated ? '-@' : '@';
    const eqIdx = activeToken.body.indexOf('=');

    if (eqIdx < 0) {
      const queryLower = activeToken.body.toLowerCase();
      return KEY_SUGGESTIONS.filter((item) => {
        if (activeToken.negated && !item.supportsNegation) return false;
        if (!queryLower) return true;
        return (
          item.token.toLowerCase().includes(queryLower) ||
          item.label.toLowerCase().includes(queryLower) ||
          item.aliases.some((alias) => alias.includes(queryLower))
        );
      }).map((item) => ({
        id: `key-${item.key}`,
        insertText: `${prefix}${item.token}`,
        label: item.label,
        description: item.description,
        appendSpace: false,
      }));
    }

    const rawKey = activeToken.body.slice(0, eqIdx);
    const valQuery = activeToken.body.slice(eqIdx + 1).toLowerCase();
    const kind = resolveKeyKind(rawKey);
    if (!kind) return [];

    if (kind === 'tag') {
      return availableTags
        .filter((tag) => !valQuery || tag.toLowerCase().includes(valQuery))
        .map((tag) => ({
          id: `tag-${tag}`,
          insertText: `${prefix}${rawKey}=${tag}`,
          label: `Тег «${tag}»`,
          description: 'Фильтр по тегу проекта',
          appendSpace: true,
        }));
    }

    if (kind === 'created') {
      return buildDateRangePresets()
        .filter(
          (preset) =>
            !valQuery ||
            preset.value.includes(valQuery) ||
            preset.label.toLowerCase().includes(valQuery)
        )
        .map((preset) => ({
          id: `created-${preset.value}`,
          insertText: `${prefix}${rawKey}=${preset.value}`,
          label: preset.label,
          description: preset.description,
          appendSpace: true,
        }));
    }

    const items = VALUE_SUGGESTIONS[kind];
    return items
      .filter(
        (item) =>
          !valQuery ||
          item.value.toLowerCase().includes(valQuery) ||
          item.label.toLowerCase().includes(valQuery) ||
          item.aliases.some((alias) => alias.includes(valQuery))
      )
      .map((item) => ({
        id: `${kind}-${item.value}`,
        insertText: `${prefix}${rawKey}=${item.value}`,
        label: item.label,
        description: item.description,
        appendSpace: true,
      }));
  }, [activeToken, availableTags]);

  const isMenuOpen = focused && !dismissed && suggestions.length > 0;
  const safeActiveIndex = suggestions.length > 0 ? Math.min(activeIndex, suggestions.length - 1) : 0;

  useEffect(() => {
    if (!isMenuOpen) return;
    const node = itemRefs.current[safeActiveIndex];
    node?.scrollIntoView({ block: 'nearest' });
  }, [isMenuOpen, safeActiveIndex]);

  const syncCaretFromInput = () => {
    const pos = inputRef.current?.selectionStart;
    if (typeof pos === 'number') {
      setCaretPos(pos);
    }
  };

  const applySuggestion = (item: SuggestionItem) => {
    if (!activeToken) return;
    const before = value.slice(0, activeToken.start);
    const after = value.slice(activeToken.end);
    const needsTrailingSpace = item.appendSpace && !after.startsWith(' ');
    const inserted = item.insertText + (needsTrailingSpace ? ' ' : '');
    const nextValue = `${before}${inserted}${after}`;
    const nextCaret = before.length + inserted.length;

    onValueChange(nextValue);
    setCaretPos(nextCaret);
    setActiveIndex(0);
    setDismissed(item.appendSpace);

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isMenuOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (findActiveAtToken(value, caretPos)) {
          setDismissed(false);
        }
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      return;
    }

    if (event.key === 'Enter' || event.key === 'Tab') {
      const selected = suggestions[safeActiveIndex];
      if (selected) {
        event.preventDefault();
        applySuggestion(selected);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setDismissed(true);
    }
  };

  const hasQuery = value.trim().length > 0;

  return (
    <div className="relative flex flex-1 items-center min-w-0">
      <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-text-muted" />
      <Input
        ref={inputRef}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isMenuOpen}
        aria-controls="project-search-suggestions"
        aria-activedescendant={
          isMenuOpen ? `search-suggestion-${suggestions[safeActiveIndex]?.id}` : undefined
        }
        aria-label="Поиск проектов"
        placeholder="Поиск проектов по названию, описанию или фильтрам..."
        onFocus={() => {
          setFocused(true);
          setDismissed(false);
          syncCaretFromInput();
        }}
        onBlur={() => {
          setFocused(false);
        }}
        onClick={syncCaretFromInput}
        onKeyUp={syncCaretFromInput}
        onKeyDown={handleKeyDown}
        onValueChange={(nextValue) => {
          onValueChange(nextValue);
          setDismissed(false);
          setActiveIndex(0);
          requestAnimationFrame(syncCaretFromInput);
        }}
        active={hasActiveFilters}
        className="h-9 pl-8 pr-16"
      />

      <div className="absolute right-1.5 flex items-center gap-0.5">
        {hasQuery && (
          <IconButton
            size="sm"
            variant="ghost"
            label="Очистить поиск"
            icon={<X className="h-4 w-4" />}
            onClick={() => {
              onValueChange('');
              setDismissed(false);
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
          />
        )}
        <SearchSyntaxPopover />
      </div>

      {isMenuOpen && (
        <div
          id="project-search-suggestions"
          role="listbox"
          aria-label="Подсказки фильтров поиска"
          className="absolute top-full left-0 z-40 mt-1.5 max-h-64 w-max min-w-[320px] max-w-full overflow-y-auto rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)]"
        >
          <div className="px-2.5 py-1 text-[11px] text-text-muted">
            Фильтры · ↑↓ и Enter
          </div>
          {suggestions.map((item, index) => {
            const isActive = index === safeActiveIndex;
            return (
              <button
                key={item.id}
                id={`search-suggestion-${item.id}`}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => applySuggestion(item)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-6 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-left transition-colors',
                  isActive ? 'bg-surface' : 'hover:bg-surface/60'
                )}
              >
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-accent">
                  {item.insertText}
                </span>
                <span className="whitespace-nowrap text-xs text-text-secondary">
                  {item.description}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
