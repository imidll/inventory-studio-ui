import {
  formatAuditTypeLabel,
  formatBracketIdentifier,
  type AuditDatasetSchema,
  type AuditProjectSchema,
} from '@/features/audit/adapters/sourceSchemaAdapter';
import {
  AUDIT_FUNCTION_MAP,
  AUDIT_FUNCTIONS,
  AUDIT_KEYWORD_MAP,
  AUDIT_KEYWORDS,
  AUDIT_SEVERITY_VALUES,
} from '@/features/audit/language/tokens';
import { tokenizeAuditDsl } from '@/features/audit/language/lexer';
import { parseAuditDsl } from '@/features/audit/language/parser';

interface AuditCompletionItem {
  label: string;
  insertText: string;
  detail: string;
  description: string;
  metaLines: string[];
  kind: 'keyword' | 'source' | 'column' | 'function' | 'severity' | 'alias' | 'computed';
  sortOrder?: number;
}

export interface AuditCompletionResponse {
  from: number;
  to: number;
  items: AuditCompletionItem[];
}

export interface AuditHoverInfo {
  from: number;
  to: number;
  title: string;
  description: string;
  metaLines: string[];
}

export interface AuditSignatureHelp {
  functionName: string;
  signature: string;
  description: string;
  activeParamIndex: number;
  params: ReadonlyArray<{ name: string; description: string }>;
}

function suggestFreeAlias(sheetName: string, usedAliasesLower: Set<string>): string {
  const cleaned = sheetName
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9]+/g, '')
    .trim();
  const baseCandidates: string[] = [];
  if (cleaned.length >= 2) {
    baseCandidates.push(cleaned.slice(0, 6).toLowerCase());
  }
  baseCandidates.push('источник', 'лист', 'таблица', 'данные');

  for (const cand of baseCandidates) {
    if (!usedAliasesLower.has(cand.toLowerCase())) {
      return cand;
    }
  }
  let n = 2;
  while (usedAliasesLower.has(`ист${n}`)) n += 1;
  return `ист${n}`;
}

function extractDeclaredAliases(
  sourceText: string,
  schema: AuditProjectSchema
): Map<string, { alias: string; dataset: AuditDatasetSchema }> {
  const map = new Map<string, { alias: string; dataset: AuditDatasetSchema }>();
  const parsed = parseAuditDsl(sourceText);
  if (!parsed.ast) return map;

  const tryBind = (fileName: string | undefined, sheetName: string, alias: string | undefined) => {
    if (!alias) return;
    const match = schema.datasets.find((ds) => {
      if (fileName) {
        return (
          ds.fileName.toLowerCase() === fileName.toLowerCase() &&
          ds.datasetName.toLowerCase() === sheetName.toLowerCase()
        );
      }
      return ds.datasetName.toLowerCase() === sheetName.toLowerCase();
    });
    if (match) {
      map.set(alias.toLowerCase(), { alias, dataset: match });
    }
  };

  if (parsed.ast.from) {
    tryBind(parsed.ast.from.fileName, parsed.ast.from.sheetName, parsed.ast.from.alias);
  }
  for (const join of parsed.ast.joins) {
    tryBind(join.source.fileName, join.source.sheetName, join.source.alias);
  }
  return map;
}

function extractComputedNames(sourceText: string): string[] {
  const parsed = parseAuditDsl(sourceText);
  if (!parsed.ast) return [];
  return parsed.ast.computes
    .map((c) => c.alias?.trim())
    .filter((v): v is string => Boolean(v));
}

function getActiveClauseBeforeCursor(sourceText: string, pos: number): string | null {
  const prefix = sourceText.slice(0, pos);
  const { tokens } = tokenizeAuditDsl(prefix);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const tok = tokens[i]!;
    if (tok.kind === 'keyword') {
      if (
        tok.upper === 'ИЗ' ||
        tok.upper === 'СОЕДИНИТЬ' ||
        tok.upper === 'СОЕДИНЕНИЕ' ||
        tok.upper === 'КАК' ||
        tok.upper === 'ВАЖНОСТЬ' ||
        tok.upper === 'ПРОВЕРИТЬ' ||
        tok.upper === 'ГДЕ' ||
        tok.upper === 'ПО' ||
        tok.upper === 'ВЫЧИСЛИТЬ' ||
        tok.upper === 'ВЫБРАТЬ' ||
        tok.upper === 'ИМЕЮЩИЕ' ||
        tok.upper === 'СГРУППИРОВАТЬ' ||
        tok.upper === 'СОРТИРОВАТЬ' ||
        tok.upper === 'СООБЩЕНИЕ' ||
        tok.upper === 'ОГРАНИЧИТЬ' ||
        tok.upper === 'ПРАВИЛО' ||
        tok.upper === 'СВЕРКА' ||
        tok.upper === 'ФОРМУЛА'
      ) {
        return tok.upper;
      }
    }
  }
  return null;
}

export function getAuditSignatureHelp(sourceText: string, pos: number): AuditSignatureHelp | null {
  const prefix = sourceText.slice(0, pos);
  let depth = 0;
  let commaCount = 0;

  for (let i = prefix.length - 1; i >= 0; i -= 1) {
    const ch = prefix[i]!;
    if (ch === ')') {
      depth += 1;
    } else if (ch === '(') {
      if (depth === 0) {
        const beforeParen = prefix.slice(0, i).trimEnd();
        const nameMatch = beforeParen.match(/([a-zA-Zа-яА-ЯёЁ_][a-zA-Zа-яА-ЯёЁ0-9_]*)$/);
        if (!nameMatch) return null;
        const fnSpec = AUDIT_FUNCTION_MAP.get(nameMatch[1]!.toUpperCase());
        if (!fnSpec) return null;
        return {
          functionName: fnSpec.name,
          signature: fnSpec.signature,
          description: fnSpec.description,
          activeParamIndex: Math.min(commaCount, Math.max(0, fnSpec.params.length - 1)),
          params: fnSpec.params.map((p) => ({ name: p.name, description: p.description })),
        };
      }
      depth -= 1;
    } else if (ch === ',' && depth === 0) {
      commaCount += 1;
    }
  }

  return null;
}

export function getAuditCompletions(
  sourceText: string,
  pos: number,
  schema: AuditProjectSchema,
  explicit = false
): AuditCompletionResponse | null {
  const before = sourceText.slice(0, pos);
  const trimmedBefore = before.replace(/--[^\n]*\n?/g, '').trim();
  const aliasBindings = extractDeclaredAliases(sourceText, schema);
  const computedNames = extractComputedNames(sourceText);

  // 1. At start of document -> ПРАВИЛО / СВЕРКА / ФОРМУЛА
  if (!trimmedBefore || /^[а-яА-ЯёЁa-zA-Z]*$/.test(trimmedBefore)) {
    const query = trimmedBefore.toLowerCase();
    const startItems: AuditCompletionItem[] = (['ПРАВИЛО', 'СВЕРКА', 'ФОРМУЛА'] as const)
      .map((kw) => AUDIT_KEYWORD_MAP.get(kw)!)
      .filter((spec) => !query || spec.keyword.toLowerCase().startsWith(query))
      .map((spec) => ({
        label: spec.keyword,
        insertText: `${spec.keyword} "Новая проверка"\n`,
        detail: 'Режим аудита',
        description: spec.description,
        metaLines: [`Пример: ${spec.usage}`],
        kind: 'keyword',
      }));

    if (startItems.length > 0 && (explicit || trimmedBefore.length > 0 || trimmedBefore === '')) {
      return {
        from: before.length - trimmedBefore.length,
        to: pos,
        items: startItems,
      };
    }
  }

  // 2. After alias.[partial or alias. -> columns of that specific sheet!
  const dotColMatch = before.match(/([а-яА-ЯёЁa-zA-Z_][а-яА-ЯёЁa-zA-Z0-9_]*)\.\[?([^\]\n]*)$/);
  if (dotColMatch) {
    const rawAlias = dotColMatch[1]!;
    const colPrefix = (dotColMatch[2] ?? '').toLowerCase();
    const binding = aliasBindings.get(rawAlias.toLowerCase());
    if (binding) {
      const replaceFrom = pos - (dotColMatch[2]?.length ?? 0) - (before.slice(pos - (dotColMatch[2]?.length ?? 0) - 1, pos).startsWith('[') ? 1 : 0);
      const afterHasCloseBracket = sourceText[pos] === ']';
      const replaceTo = afterHasCloseBracket ? pos + 1 : pos;

      const items: AuditCompletionItem[] = binding.dataset.columns
        .filter(
          (col) =>
            !colPrefix ||
            col.canonicalBracketName.toLowerCase().includes(colPrefix) ||
            col.originalHeader.toLowerCase().includes(colPrefix) ||
            col.excelLetter.toLowerCase() === colPrefix
        )
        .map((col, idx) => ({
          label: `${binding.alias}.${formatBracketIdentifier(col.canonicalBracketName)}`,
          insertText: formatBracketIdentifier(col.canonicalBracketName),
          detail: `${formatAuditTypeLabel(col.valueType)} · кол. ${col.excelLetter}`,
          description: col.isEmptyHeader
            ? `Пустой заголовок в столбце ${col.excelLetter}`
            : col.isDuplicateHeader
              ? `Повторяющийся заголовок «${col.originalHeader}» (столбец ${col.excelLetter})`
              : `Исходный заголовок: «${col.originalHeader}»`,
          metaLines: [
            `Файл: ${binding.dataset.fileName}`,
            `Лист: ${binding.dataset.datasetName}`,
            `Тип: ${formatAuditTypeLabel(col.valueType)}`,
            `Столбец: ${col.excelLetter} (индекс ${col.index + 1})`,
          ],
          kind: 'column',
          sortOrder: idx,
        }));

      if (items.length > 0) {
        return {
          from: replaceFrom,
          to: replaceTo,
          items,
        };
      }
    }
  }

  // 3. After ИЗ / СОЕДИНИТЬ / ЛЕВОЕ СОЕДИНЕНИЕ -> real files & sheets from Explorer
  const afterSourceKw = before.match(/(?:ИЗ|СОЕДИНИТЬ|СОЕДИНЕНИЕ)\s+(\[[^\]]*)?$/i);
  if (afterSourceKw) {
    const partial = (afterSourceKw[1] ?? '').replace(/^\[/, '').toLowerCase();
    const from = pos - (afterSourceKw[1]?.length ?? 0);
    const items: AuditCompletionItem[] = schema.datasets
      .filter(
        (ds) =>
          !partial ||
          ds.fileName.toLowerCase().includes(partial) ||
          ds.datasetName.toLowerCase().includes(partial)
      )
      .map((ds) => {
        const ref = `${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(ds.datasetName)}`;
        return {
          label: ref,
          insertText: ref,
          detail: `${ds.rowCount.toLocaleString('ru-RU')} строк`,
          description: `Файл «${ds.fileName}», лист «${ds.datasetName}»`,
          metaLines: [
            `Столбцов: ${ds.columns.length}`,
            `Строк: ${ds.rowCount.toLocaleString('ru-RU')}`,
          ],
          kind: 'source',
        };
      });

    if (items.length > 0) {
      return { from, to: pos, items };
    }
  }

  // 4. After КАК following a source -> free alias suggestion
  const afterAsMatch = before.match(/\]\s+КАК\s+([а-яА-ЯёЁa-zA-Z0-9_]*)$/i);
  if (afterAsMatch) {
    const sheetMatch = before.match(/\[([^[\]]+)\]\s+КАК\s+[а-яА-ЯёЁa-zA-Z0-9_]*$/i);
    const used = new Set(aliasBindings.keys());
    const suggested = suggestFreeAlias(sheetMatch?.[1] ?? 'источник', used);
    const from = pos - (afterAsMatch[1]?.length ?? 0);
    return {
      from,
      to: pos,
      items: [
        {
          label: suggested,
          insertText: suggested,
          detail: 'Предлагаемый алиас',
          description: 'Краткое имя источника для ссылки вида алиас.[Столбец].',
          metaLines: ['Можно заменить на любой короткий русский псевдоним.'],
          kind: 'alias',
        },
      ],
    };
  }

  // 5. After ВАЖНОСТЬ -> 4 allowed Russian severities
  const afterSeverityMatch = before.match(/ВАЖНОСТЬ\s+('[^']*)?$/i);
  if (afterSeverityMatch) {
    const partial = (afterSeverityMatch[1] ?? '').replace(/^'/, '').toLowerCase();
    const from = pos - (afterSeverityMatch[1]?.length ?? 0);
    const afterHasQuote = sourceText[pos] === "'";
    const to = afterHasQuote ? pos + 1 : pos;
    const items: AuditCompletionItem[] = AUDIT_SEVERITY_VALUES.filter(
      (s) => !partial || s.literal.toLowerCase().includes(partial)
    ).map((s) => ({
      label: `'${s.literal}'`,
      insertText: `'${s.literal}'`,
      detail: 'Важность',
      description: s.description,
      metaLines: ['Допустимые значения: Критическая, Высокая, Средняя, Низкая'],
      kind: 'severity',
    }));
    return { from, to, items };
  }

  // 6. Inside expressions / clauses: suggest declared aliases, columns, computed fields, functions, and Russian keywords
  const wordMatch = before.match(/[а-яА-ЯёЁa-zA-Z_[][а-яА-ЯёЁa-zA-Z0-9_]*$/);
  const query = (wordMatch?.[0] ?? '').replace(/^\[/, '').toLowerCase();
  const from = wordMatch ? pos - wordMatch[0].length : pos;

  if (!explicit && !wordMatch) {
    return null;
  }

  const activeClause = getActiveClauseBeforeCursor(sourceText, pos);
  const items: AuditCompletionItem[] = [];

  // Computed fields (in ВЫБРАТЬ / СОРТИРОВАТЬ / ВЫЧИСЛИТЬ)
  for (const name of computedNames) {
    if (!query || name.toLowerCase().includes(query)) {
      const bracketed = formatBracketIdentifier(name);
      items.push({
        label: bracketed,
        insertText: bracketed,
        detail: 'Вычисленное поле',
        description: `Поле из секции ВЫЧИСЛИТЬ: ${name}`,
        metaLines: ['Доступно в ВЫБРАТЬ и СОРТИРОВАТЬ ПО'],
        kind: 'computed',
      });
    }
  }

  // Declared alias.[Column] shortcuts inside expression clauses
  if (
    activeClause === 'ГДЕ' ||
    activeClause === 'ПРОВЕРИТЬ' ||
    activeClause === 'ПО' ||
    activeClause === 'ВЫЧИСЛИТЬ' ||
    activeClause === 'ВЫБРАТЬ' ||
    activeClause === 'ИМЕЮЩИЕ' ||
    activeClause === 'СГРУППИРОВАТЬ' ||
    activeClause === 'СОРТИРОВАТЬ'
  ) {
    for (const binding of aliasBindings.values()) {
      if (!query || binding.alias.toLowerCase().startsWith(query)) {
        items.push({
          label: `${binding.alias}.`,
          insertText: `${binding.alias}.`,
          detail: `${binding.dataset.fileName} · ${binding.dataset.datasetName}`,
          description: `Алиас источника «${binding.dataset.datasetName}»`,
          metaLines: [`Колонок: ${binding.dataset.columns.length}`],
          kind: 'alias',
        });
      }
      for (const col of binding.dataset.columns) {
        const ref = `${binding.alias}.${formatBracketIdentifier(col.canonicalBracketName)}`;
        if (
          query &&
          (col.canonicalBracketName.toLowerCase().includes(query) ||
            col.originalHeader.toLowerCase().includes(query))
        ) {
          items.push({
            label: ref,
            insertText: ref,
            detail: `${formatAuditTypeLabel(col.valueType)} · кол. ${col.excelLetter}`,
            description: `${binding.dataset.fileName} · ${binding.dataset.datasetName}`,
            metaLines: [`Исходный заголовок: ${col.originalHeader || '(пустой)'}`],
            kind: 'column',
          });
        }
      }
    }
  }

  // Russian built-in functions
  for (const fn of AUDIT_FUNCTIONS) {
    if (!query || fn.name.toLowerCase().includes(query)) {
      const insertText = fn.name === 'КОЛИЧЕСТВО' ? 'КОЛИЧЕСТВО(*)' : `${fn.name}()`;
      items.push({
        label: fn.signature,
        insertText,
        detail: fn.kind === 'aggregate' ? 'Агрегат' : 'Функция',
        description: fn.description,
        metaLines: [`Пример: ${fn.example}`],
        kind: 'function',
      });
    }
  }

  // Russian DSL keywords
  for (const kw of AUDIT_KEYWORDS) {
    if (!query || kw.keyword.toLowerCase().includes(query)) {
      items.push({
        label: kw.keyword,
        insertText: kw.keyword,
        detail: 'Команда DSL',
        description: kw.description,
        metaLines: [`Пример: ${kw.usage}`],
        kind: 'keyword',
      });
    }
  }

  return items.length > 0 ? { from, to: pos, items: items.slice(0, 40) } : null;
}

export function getAuditHoverInfo(
  sourceText: string,
  pos: number,
  schema: AuditProjectSchema
): AuditHoverInfo | null {
  const { tokens } = tokenizeAuditDsl(sourceText);
  const aliasBindings = extractDeclaredAliases(sourceText, schema);

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (pos < tok.span.from || pos > tok.span.to) continue;

    // 1. Keyword
    if (tok.kind === 'keyword') {
      const spec = AUDIT_KEYWORD_MAP.get(tok.upper);
      if (spec) {
        return {
          from: tok.span.from,
          to: tok.span.to,
          title: spec.keyword,
          description: spec.description,
          metaLines: [`Синтаксис: ${spec.usage}`],
        };
      }
    }

    // 2. Function name
    if (tok.kind === 'identifier') {
      const fn = AUDIT_FUNCTION_MAP.get(tok.upper);
      if (fn) {
        return {
          from: tok.span.from,
          to: tok.span.to,
          title: fn.signature,
          description: fn.description,
          metaLines: [`Пример: ${fn.example}`],
        };
      }

      // 3. Source alias
      const binding = aliasBindings.get(tok.value.toLowerCase());
      if (binding) {
        return {
          from: tok.span.from,
          to: tok.span.to,
          title: `Алиас «${binding.alias}»`,
          description: `Источник: ${binding.dataset.fileName} · ${binding.dataset.datasetName}`,
          metaLines: [
            `Строк: ${binding.dataset.rowCount.toLocaleString('ru-RU')}`,
            `Столбцов: ${binding.dataset.columns.length}`,
          ],
        };
      }
    }

    // 4. Bracketed column after alias.
    if (
      tok.kind === 'bracketed' &&
      i >= 2 &&
      tokens[i - 1]?.value === '.' &&
      tokens[i - 2]?.kind === 'identifier'
    ) {
      const aliasTok = tokens[i - 2]!;
      const binding = aliasBindings.get(aliasTok.value.toLowerCase());
      if (binding) {
        const col = binding.dataset.columns.find(
          (c) =>
            c.canonicalBracketName.toLowerCase() === tok.value.toLowerCase() ||
            c.originalHeader.toLowerCase() === tok.value.toLowerCase()
        );
        if (col) {
          return {
            from: tok.span.from,
            to: tok.span.to,
            title: col.displayLabel,
            description: `Тип значения: ${formatAuditTypeLabel(col.valueType)}`,
            metaLines: [
              `Файл: ${binding.dataset.fileName}`,
              `Лист: ${binding.dataset.datasetName}`,
              `Столбец ${col.excelLetter} (исходный заголовок: ${col.originalHeader || 'пустой'})`,
            ],
          };
        }
      }
    }

    // 5. Bracketed file or sheet
    if (tok.kind === 'bracketed') {
      const dsMatch = schema.datasets.find(
        (ds) =>
          ds.fileName.toLowerCase() === tok.value.toLowerCase() ||
          ds.datasetName.toLowerCase() === tok.value.toLowerCase()
      );
      if (dsMatch) {
        return {
          from: tok.span.from,
          to: tok.span.to,
          title: `${dsMatch.fileName} · ${dsMatch.datasetName}`,
          description: 'Импортированный источник из раздела «Источники».',
          metaLines: [
            `Строк: ${dsMatch.rowCount.toLocaleString('ru-RU')}`,
            `Столбцов: ${dsMatch.columns.length}`,
          ],
        };
      }
    }
  }

  return null;
}
