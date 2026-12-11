import {
  formatSourceCellDisplay,
  isCellValueEmpty,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceFile,
} from '@/entities/source/types';

type SourceSearchChipKind = 'text' | 'phrase' | 'file' | 'sheet' | 'column' | 'is';

export interface SourceSearchChip {
  id: string;
  kind: SourceSearchChipKind;
  raw: string;
  label: string;
  start: number;
  end: number;
}

export interface ParsedSourceSearchQuery {
  raw: string;
  textTerms: string[];
  phrases: string[];
  fileFilters: string[];
  sheetFilters: string[];
  columnFilters: Array<{ column: string; value?: string }>;
  isEmpty: boolean;
  isNotEmpty: boolean;
  chips: SourceSearchChip[];
  warnings: string[];
  hasActiveConditions: boolean;
  hasTableConditions: boolean;
}

interface RawToken {
  raw: string;
  start: number;
  end: number;
  isQuoted: boolean;
  unquoted: string;
}

function tokenizeWithSpans(input: string): { tokens: RawToken[]; hasUnclosedQuote: boolean } {
  const tokens: RawToken[] = [];
  let i = 0;
  let hasUnclosedQuote = false;

  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i] ?? '')) {
      i += 1;
    }
    if (i >= input.length) break;

    const tokenStart = i;
    let inQuotes = false;
    let unquoted = '';
    let hadQuote = false;

    while (i < input.length) {
      const ch = input[i];
      if (ch === undefined) break;

      if (ch === '"') {
        hadQuote = true;
        inQuotes = !inQuotes;
        i += 1;
        continue;
      }

      if (!inQuotes && /\s/.test(ch)) {
        break;
      }

      unquoted += ch;
      i += 1;
    }

    if (inQuotes) {
      hasUnclosedQuote = true;
    }

    const tokenEnd = i;
    const raw = input.slice(tokenStart, tokenEnd);
    tokens.push({
      raw,
      start: tokenStart,
      end: tokenEnd,
      isQuoted: hadQuote && raw.startsWith('"'),
      unquoted,
    });
  }

  return { tokens, hasUnclosedQuote };
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  if (trimmed.startsWith('"')) {
    return trimmed.slice(1).trim();
  }
  return trimmed;
}

export function parseSourceSearchQuery(rawInput: string): ParsedSourceSearchQuery {
  const parsed: ParsedSourceSearchQuery = {
    raw: rawInput,
    textTerms: [],
    phrases: [],
    fileFilters: [],
    sheetFilters: [],
    columnFilters: [],
    isEmpty: false,
    isNotEmpty: false,
    chips: [],
    warnings: [],
    hasActiveConditions: false,
    hasTableConditions: false,
  };

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return parsed;
  }

  const { tokens, hasUnclosedQuote } = tokenizeWithSpans(rawInput);
  if (hasUnclosedQuote) {
    parsed.warnings.push('Незакрытая кавычка: фраза учитывается до конца строки.');
  }

  tokens.forEach((token, idx) => {
    if (token.isQuoted) {
      const phrase = token.unquoted.trim().toLowerCase();
      if (phrase) {
        parsed.phrases.push(phrase);
        parsed.chips.push({
          id: `chip-${idx}-${token.start}`,
          kind: 'phrase',
          raw: token.raw,
          label: `"${token.unquoted.trim()}"`,
          start: token.start,
          end: token.end,
        });
      } else {
        parsed.warnings.push('Пустая фраза в кавычках проигнорирована.');
      }
      return;
    }

    const colonIndex = token.unquoted.indexOf(':');
    if (colonIndex > 0) {
      const rawKey = token.unquoted.slice(0, colonIndex).toLowerCase();
      const rawValue = stripOuterQuotes(token.unquoted.slice(colonIndex + 1));
      const valueLower = rawValue.toLowerCase();

      if (rawKey === 'file' || rawKey === 'файл') {
        if (!valueLower) {
          parsed.warnings.push(`Укажите значение после «${rawKey}:».`);
          return;
        }
        parsed.fileFilters.push(valueLower);
        parsed.chips.push({
          id: `chip-${idx}-${token.start}`,
          kind: 'file',
          raw: token.raw,
          label: `file:${rawValue}`,
          start: token.start,
          end: token.end,
        });
        return;
      }

      if (rawKey === 'sheet' || rawKey === 'лист') {
        if (!valueLower) {
          parsed.warnings.push(`Укажите значение после «${rawKey}:».`);
          return;
        }
        parsed.sheetFilters.push(valueLower);
        parsed.chips.push({
          id: `chip-${idx}-${token.start}`,
          kind: 'sheet',
          raw: token.raw,
          label: `sheet:${rawValue}`,
          start: token.start,
          end: token.end,
        });
        return;
      }

      if (rawKey === 'column' || rawKey === 'col' || rawKey === 'столбец' || rawKey === 'колонка') {
        if (!valueLower) {
          parsed.warnings.push(`Укажите имя столбца после «${rawKey}:».`);
          return;
        }
        const eqIdx = valueLower.indexOf('=');
        if (eqIdx > 0) {
          const colPart = valueLower.slice(0, eqIdx).trim();
          const valPart = valueLower.slice(eqIdx + 1).trim();
          if (colPart) {
            parsed.columnFilters.push({
              column: colPart,
              value: valPart || undefined,
            });
          }
        } else {
          parsed.columnFilters.push({ column: valueLower });
        }
        parsed.chips.push({
          id: `chip-${idx}-${token.start}`,
          kind: 'column',
          raw: token.raw,
          label: `column:${rawValue}`,
          start: token.start,
          end: token.end,
        });
        return;
      }

      if (rawKey === 'is') {
        if (!valueLower) {
          parsed.warnings.push('Укажите значение после «is:» (empty или not-empty).');
          return;
        }
        if (valueLower === 'empty' || valueLower === 'пусто' || valueLower === 'пустые') {
          parsed.isEmpty = true;
          parsed.chips.push({
            id: `chip-${idx}-${token.start}`,
            kind: 'is',
            raw: token.raw,
            label: 'is:empty',
            start: token.start,
            end: token.end,
          });
          return;
        }
        if (
          valueLower === 'not-empty' ||
          valueLower === 'non-empty' ||
          valueLower === 'filled' ||
          valueLower === 'непусто' ||
          valueLower === 'заполнено'
        ) {
          parsed.isNotEmpty = true;
          parsed.chips.push({
            id: `chip-${idx}-${token.start}`,
            kind: 'is',
            raw: token.raw,
            label: 'is:not-empty',
            start: token.start,
            end: token.end,
          });
          return;
        }
        parsed.warnings.push(
          `Неизвестное значение «${rawValue}» для is:. Доступно: empty, not-empty.`
        );
        return;
      }

      // Unknown qualifier prefix like foo:bar — warn without crashing and skip treating as broken text
      parsed.warnings.push(
        `Неизвестный квалификатор «${rawKey}:». Доступны: file:, sheet:, column:, is:empty, is:not-empty.`
      );
      return;
    }

    const plainLower = token.unquoted.trim().toLowerCase();
    if (plainLower) {
      parsed.textTerms.push(plainLower);
      parsed.chips.push({
        id: `chip-${idx}-${token.start}`,
        kind: 'text',
        raw: token.raw,
        label: token.unquoted.trim(),
        start: token.start,
        end: token.end,
      });
    }
  });

  if (parsed.isEmpty && parsed.isNotEmpty) {
    parsed.warnings.push('Одновременно указаны is:empty и is:not-empty — условия взаимно исключают друг друга.');
  }

  parsed.hasActiveConditions = parsed.chips.length > 0;
  parsed.hasTableConditions =
    parsed.textTerms.length > 0 ||
    parsed.phrases.length > 0 ||
    parsed.columnFilters.length > 0 ||
    parsed.isEmpty ||
    parsed.isNotEmpty;

  return parsed;
}

export function removeSearchChip(query: string, chip: SourceSearchChip): string {
  const before = query.slice(0, chip.start);
  const after = query.slice(chip.end);
  const combined = `${before} ${after}`.replace(/\s{2,}/g, ' ').trim();
  return combined;
}

export function matchesDatasetInExplorer(
  dataset: SourceDataset,
  file: SourceFile | undefined,
  parsed: ParsedSourceSearchQuery
): boolean {
  const fileName = (file?.name ?? '').toLowerCase();
  const sheetName = dataset.name.toLowerCase();
  const colNames = dataset.columns.map(
    (col) => `${col.label} ${col.originalHeader}`.toLowerCase()
  );

  for (const filter of parsed.fileFilters) {
    if (!fileName.includes(filter)) return false;
  }

  for (const filter of parsed.sheetFilters) {
    if (!sheetName.includes(filter)) return false;
  }

  for (const colFilter of parsed.columnFilters) {
    const hasCol = colNames.some((name) => name.includes(colFilter.column));
    if (!hasCol) return false;
  }

  const combinedMeta = `${fileName} ${sheetName} ${colNames.join(' ')}`;
  for (const term of parsed.textTerms) {
    if (!combinedMeta.includes(term)) return false;
  }
  for (const phrase of parsed.phrases) {
    if (!combinedMeta.includes(phrase)) return false;
  }

  return true;
}

export function matchesFileInExplorer(
  file: SourceFile,
  datasets: SourceDataset[],
  parsed: ParsedSourceSearchQuery
): boolean {
  if (parsed.fileFilters.some((filter) => !file.name.toLowerCase().includes(filter))) {
    return false;
  }

  if (datasets.length > 0) {
    return datasets.some((ds) => matchesDatasetInExplorer(ds, file, parsed));
  }

  if (parsed.sheetFilters.length > 0 || parsed.columnFilters.length > 0) {
    return false;
  }

  const fileHaystack = file.name.toLowerCase();
  return (
    parsed.textTerms.every((term) => fileHaystack.includes(term)) &&
    parsed.phrases.every((phrase) => fileHaystack.includes(phrase))
  );
}

function getColumnTextValue(row: SourceDatasetRow, col: SourceColumnDef): string {
  const raw = row.cells[col.key] ?? null;
  if (isCellValueEmpty(raw)) return '';
  const display = formatSourceCellDisplay(raw, col.detectedType);
  return `${String(raw)} ${display}`.toLowerCase();
}

export function matchesTableRow(
  row: SourceDatasetRow,
  dataset: SourceDataset,
  file: SourceFile | undefined,
  parsed: ParsedSourceSearchQuery
): boolean {
  if (!parsed.hasActiveConditions) return true;

  if (parsed.isEmpty && parsed.isNotEmpty) {
    return false;
  }

  const fileName = (file?.name ?? '').toLowerCase();
  const sheetName = dataset.name.toLowerCase();

  for (const filter of parsed.fileFilters) {
    if (!fileName.includes(filter)) return false;
  }
  for (const filter of parsed.sheetFilters) {
    if (!sheetName.includes(filter)) return false;
  }

  let scopedColumns: SourceColumnDef[] = dataset.columns;

  if (parsed.columnFilters.length > 0) {
    const matchedCols: SourceColumnDef[] = [];
    for (const colFilter of parsed.columnFilters) {
      const candidates = dataset.columns.filter((col) => {
        const hay = `${col.label} ${col.originalHeader}`.toLowerCase();
        return hay.includes(colFilter.column);
      });
      if (candidates.length === 0) {
        return false;
      }
      if (colFilter.value) {
        const hasValMatch = candidates.some((col) =>
          getColumnTextValue(row, col).includes(colFilter.value ?? '')
        );
        if (!hasValMatch) return false;
      }
      for (const candidate of candidates) {
        if (!matchedCols.some((existing) => existing.id === candidate.id)) {
          matchedCols.push(candidate);
        }
      }
    }
    scopedColumns = matchedCols;
  }

  if (parsed.isEmpty) {
    const hasAnyEmpty = scopedColumns.some((col) => isCellValueEmpty(row.cells[col.key] ?? null));
    if (!hasAnyEmpty) return false;
  }

  if (parsed.isNotEmpty) {
    const allFilled =
      scopedColumns.length > 0 &&
      scopedColumns.every((col) => !isCellValueEmpty(row.cells[col.key] ?? null));
    if (!allFilled) return false;
  }

  if (parsed.textTerms.length > 0 || parsed.phrases.length > 0) {
    const scopedHaystack = scopedColumns.map((col) => getColumnTextValue(row, col)).join(' ');
    for (const term of parsed.textTerms) {
      if (!scopedHaystack.includes(term)) return false;
    }
    for (const phrase of parsed.phrases) {
      if (!scopedHaystack.includes(phrase)) return false;
    }
  }

  return true;
}
