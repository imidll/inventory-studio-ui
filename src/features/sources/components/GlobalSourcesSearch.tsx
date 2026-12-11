import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, HelpCircle, ListFilter, Search, X } from 'lucide-react';
import {
  parseSourceSearchQuery,
  removeSearchChip,
} from '@/features/sources/lib/searchParser';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Input } from '@/shared/ui/Input';
import { Popover } from '@/shared/ui/Popover';
import { useSourcesStore } from '@/store/sourcesStore';

interface SuggestionOption {
  id: string;
  insertText: string;
  description: string;
}

const QUALIFIER_SUGGESTIONS: SuggestionOption[] = [
  { id: 'q-file', insertText: 'file:', description: 'Фильтр по имени файла' },
  { id: 'q-sheet', insertText: 'sheet:', description: 'Фильтр по названию листа' },
  { id: 'q-column', insertText: 'column:', description: 'Фильтр по имени столбца' },
  { id: 'q-empty', insertText: 'is:empty ', description: 'Строки с пустым значением' },
  { id: 'q-not-empty', insertText: 'is:not-empty ', description: 'Строки без пустых значений' },
];

const SYNTAX_HELP = [
  { syntax: 'коммутатор', meaning: 'обычный поиск по именам источников и значениям ячеек' },
  { syntax: '"серверная 2"', meaning: 'точная фраза в кавычках' },
  { syntax: 'file:склад', meaning: 'отбор по имени файла' },
  { syntax: 'sheet:январь', meaning: 'отбор по имени листа книги' },
  { syntax: 'column:стоимость', meaning: 'ограничение поиска по столбцу или отбор таблиц с этим столбцом' },
  { syntax: 'is:empty / is:not-empty', meaning: 'поиск пустых или полностью заполненных значений' },
];

function quoteIfNeeded(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value;
}

export function GlobalSourcesSearch() {
  const searchQuery = useSourcesStore((state) => state.searchQuery);
  const setSearchQuery = useSourcesStore((state) => state.setSearchQuery);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const activeTabId = useSourcesStore((state) => state.activeTabId);

  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const parsed = useMemo(() => parseSourceSearchQuery(searchQuery), [searchQuery]);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeTabId) ?? null,
    [datasets, activeTabId]
  );

  // Extract the trailing whitespace-delimited token for lightweight prefix autocomplete
  const currentWordToken = useMemo(() => {
    const match = /(?:^|\s)([^\s"]+)$/.exec(searchQuery);
    return match ? { token: match[1] ?? '', start: searchQuery.length - (match[1]?.length ?? 0) } : null;
  }, [searchQuery]);

  const suggestions: SuggestionOption[] = useMemo(() => {
    if (!focused || dismissed || !currentWordToken) return [];
    const token = currentWordToken.token;
    const lower = token.toLowerCase();

    if (lower.startsWith('file:')) {
      const part = lower.slice(5);
      return files
        .filter((f) => !part || f.name.toLowerCase().includes(part))
        .slice(0, 6)
        .map((f) => ({
          id: `file-${f.id}`,
          insertText: `file:${quoteIfNeeded(f.name)} `,
          description: `Файл (${f.extension.toUpperCase()})`,
        }));
    }

    if (lower.startsWith('sheet:')) {
      const part = lower.slice(6);
      const uniqueNames = Array.from(new Set(datasets.map((d) => d.name)));
      return uniqueNames
        .filter((name) => !part || name.toLowerCase().includes(part))
        .slice(0, 6)
        .map((name) => ({
          id: `sheet-${name}`,
          insertText: `sheet:${quoteIfNeeded(name)} `,
          description: 'Лист книги',
        }));
    }

    if (lower.startsWith('column:')) {
      const part = lower.slice(7);
      const pool = activeDataset
        ? activeDataset.columns.map((c) => c.label)
        : Array.from(new Set(datasets.flatMap((d) => d.columns.map((c) => c.label))));
      return pool
        .filter((name) => !part || name.toLowerCase().includes(part))
        .slice(0, 6)
        .map((name) => ({
          id: `col-${name}`,
          insertText: `column:${quoteIfNeeded(name)} `,
          description: 'Столбец таблицы',
        }));
    }

    if (lower.startsWith('is:')) {
      const part = lower.slice(3);
      return [
        { id: 'is-empty', insertText: 'is:empty ', description: 'Пустые значения' },
        { id: 'is-not-empty', insertText: 'is:not-empty ', description: 'Заполненные значения' },
      ].filter((opt) => !part || opt.insertText.toLowerCase().includes(lower));
    }

    if (
      lower.length >= 1 &&
      ('file:'.startsWith(lower) ||
        'sheet:'.startsWith(lower) ||
        'column:'.startsWith(lower) ||
        'is:'.startsWith(lower))
    ) {
      return QUALIFIER_SUGGESTIONS.filter((opt) =>
        opt.insertText.toLowerCase().startsWith(lower)
      );
    }

    return [];
  }, [focused, dismissed, currentWordToken, files, datasets, activeDataset]);

  const visibleSuggestions = useMemo(() => {
    if (!currentWordToken) return suggestions;
    if (
      suggestions.length === 1 &&
      suggestions[0]!.insertText.trim().toLowerCase() === currentWordToken.token.toLowerCase()
    ) {
      return [];
    }
    return suggestions;
  }, [suggestions, currentWordToken]);

  const isAutocompleteOpen = focused && !dismissed && visibleSuggestions.length > 0;
  const safeIndex =
    visibleSuggestions.length > 0 ? Math.min(activeIdx, visibleSuggestions.length - 1) : 0;

  const applySuggestion = (option: SuggestionOption) => {
    if (!currentWordToken) return;
    const prefix = searchQuery.slice(0, currentWordToken.start);
    const next = `${prefix}${option.insertText}`;
    setSearchQuery(next);
    setActiveIdx(0);
    setDismissed(option.insertText.endsWith(' '));
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isAutocompleteOpen) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIdx((prev) => (prev + 1) % visibleSuggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIdx((prev) => (prev - 1 + visibleSuggestions.length) % visibleSuggestions.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      const target = visibleSuggestions[safeIndex];
      if (target) {
        event.preventDefault();
        applySuggestion(target);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDismissed(true);
    }
  };

  const hasText = searchQuery.length > 0;

  return (
    <div className="relative flex min-w-[200px] max-w-[460px] flex-1 items-center">
      <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-text-muted" />

      <Input
        ref={inputRef}
        value={searchQuery}
        aria-label="Глобальный поиск по источникам и открытой таблице"
        placeholder="Поиск: текст, file:, sheet:, column:, is:empty..."
        active={parsed.hasActiveConditions}
        onFocus={() => {
          setFocused(true);
          setDismissed(false);
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        onValueChange={(next) => {
          setSearchQuery(next);
          setDismissed(false);
          setActiveIdx(0);
        }}
        className="h-8 pl-8 pr-20 text-xs"
      />

      <div className="absolute right-1 flex items-center gap-0.5">
        {(parsed.chips.length > 0 || parsed.warnings.length > 0) && (
          <Popover
            align="end"
            title="Активные условия поиска"
            description="Нажмите на условие, чтобы удалить его из запроса."
            trigger={
              <button
                type="button"
                aria-label={`Активные условия поиска (${parsed.chips.length})`}
                className={cn(
                  'focus-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border px-1.5 text-[11px] font-medium tabular-nums transition-colors',
                  parsed.warnings.length > 0
                    ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                    : 'border-accent-border bg-accent-subtle text-accent'
                )}
              >
                {parsed.warnings.length > 0 ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <ListFilter className="h-3 w-3" />
                )}
                <span>{parsed.chips.length}</span>
              </button>
            }
          >
            <div className="space-y-2.5">
              {parsed.chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {parsed.chips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setSearchQuery(removeSearchChip(searchQuery, chip))}
                      className="focus-ring inline-flex max-w-full cursor-pointer items-center gap-1 rounded-[4px] border border-border-default bg-surface px-2 py-0.5 font-mono text-[11px] text-text-primary hover:border-border-strong"
                    >
                      <span className="truncate">{chip.label}</span>
                      <X className="h-3 w-3 shrink-0 text-text-muted" />
                    </button>
                  ))}
                </div>
              )}

              {parsed.warnings.length > 0 && (
                <div className="space-y-1 rounded-[var(--radius-sm)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2 text-[11px] text-[var(--status-warning-text)]">
                  {parsed.warnings.map((warn, i) => (
                    <div key={i}>{warn}</div>
                  ))}
                </div>
              )}

              <div className="flex justify-end border-t border-border-subtle pt-2">
                <Button variant="ghost" size="sm" onClick={() => setSearchQuery('')}>
                  Сбросить всё
                </Button>
              </div>
            </div>
          </Popover>
        )}

        {hasText && (
          <IconButton
            size="xs"
            variant="ghost"
            label="Очистить глобальный поиск"
            icon={<X className="h-3.5 w-3.5" />}
            onClick={() => {
              setSearchQuery('');
              inputRef.current?.focus();
            }}
          />
        )}

        <Popover
          align="end"
          title="Синтаксис глобального фильтра"
          description="Работает одновременно для дерева источников и открытой таблицы."
          trigger={
            <IconButton
              size="xs"
              variant="ghost"
              label="Справка по синтаксису поиска источников"
              icon={<HelpCircle className="h-3.5 w-3.5" />}
            />
          }
        >
          <div className="space-y-2 border-t border-border-subtle pt-2.5">
            {SYNTAX_HELP.map((item) => (
              <div key={item.syntax} className="space-y-0.5">
                <div className="font-mono text-[11px] text-text-primary">{item.syntax}</div>
                <div className="text-[11px] leading-snug text-text-muted">{item.meaning}</div>
              </div>
            ))}
          </div>
        </Popover>
      </div>

      {isAutocompleteOpen && (
        <div
          role="listbox"
          aria-label="Подсказки поиска источников"
          className="absolute top-full left-0 z-50 mt-1.5 max-h-60 w-full min-w-[280px] overflow-y-auto rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)]"
        >
          {visibleSuggestions.map((opt, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => applySuggestion(opt)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-left text-xs',
                  isActive ? 'bg-surface' : 'hover:bg-surface/60'
                )}
              >
                <span className="truncate font-mono font-medium text-accent">{opt.insertText}</span>
                <span className="shrink-0 text-[11px] text-text-muted">{opt.description}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
