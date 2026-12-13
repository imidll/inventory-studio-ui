import type { AuditSeverity, AuditValueType } from '@/entities/audit/types';

export interface TextSpan {
  from: number;
  to: number;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface AuditKeywordSpec {
  keyword: string;
  category: 'declaration' | 'clause' | 'join' | 'logical' | 'operator' | 'literal';
  description: string;
  usage: string;
}

export const AUDIT_KEYWORDS: readonly AuditKeywordSpec[] = [
  {
    keyword: 'ПРАВИЛО',
    category: 'declaration',
    description: 'Объявляет проверку записей одного источника по условию.',
    usage: 'ПРАВИЛО "Название" ИЗ [Файл.xlsx].[Лист] КАК алиас ПРОВЕРИТЬ ...',
  },
  {
    keyword: 'СВЕРКА',
    category: 'declaration',
    description: 'Объявляет сопоставление двух или более источников по ключу.',
    usage: 'СВЕРКА "Название" ИЗ ... СОЕДИНИТЬ ... ПО ... ПРОВЕРИТЬ ...',
  },
  {
    keyword: 'ФОРМУЛА',
    category: 'declaration',
    description: 'Вычисляет новые производные столбцы без изменения исходных данных.',
    usage: 'ФОРМУЛА "Название" ИЗ ... ВЫЧИСЛИТЬ expr КАК [Поле] ВЫБРАТЬ ...',
  },
  {
    keyword: 'ИЗ',
    category: 'clause',
    description: 'Задаёт основной источник (файл и лист из раздела «Источники»).',
    usage: 'ИЗ [Файл.xlsx].[Лист] КАК алиас',
  },
  {
    keyword: 'КАК',
    category: 'clause',
    description: 'Назначает краткий псевдоним источнику или имя вычисляемому столбцу.',
    usage: 'КАК ОС',
  },
  {
    keyword: 'СОЕДИНИТЬ',
    category: 'join',
    description: 'Внутреннее соединение: оставляет только совпадающие пары строк.',
    usage: 'СОЕДИНИТЬ [Факт.xlsx].[Лист] КАК факт ПО учёт.[Код] = факт.[Код]',
  },
  {
    keyword: 'ЛЕВОЕ',
    category: 'join',
    description: 'Начало конструкции «ЛЕВОЕ СОЕДИНЕНИЕ» для поиска пропусков справа.',
    usage: 'ЛЕВОЕ СОЕДИНЕНИЕ [Справочник.csv].[Лист] КАК спр ПО ...',
  },
  {
    keyword: 'СОЕДИНЕНИЕ',
    category: 'join',
    description: 'Второе слово конструкции «ЛЕВОЕ СОЕДИНЕНИЕ».',
    usage: 'ЛЕВОЕ СОЕДИНЕНИЕ [Файл.xlsx].[Лист] КАК прав ПО ...',
  },
  {
    keyword: 'ПО',
    category: 'clause',
    description: 'Условие связи источников или направление сортировки / группировки.',
    usage: 'ПО лев.[Ключ] = прав.[Ключ]',
  },
  {
    keyword: 'ГДЕ',
    category: 'clause',
    description: 'Предварительно отбирает строки до проверки правила или группировки.',
    usage: "ГДЕ склад.[Статус] = 'Действует'",
  },
  {
    keyword: 'СГРУППИРОВАТЬ',
    category: 'clause',
    description: 'Группирует строки по полям или выражениям (вместе с ПО).',
    usage: 'СГРУППИРОВАТЬ ПО учёт.[Инвентарный номер]',
  },
  {
    keyword: 'ИМЕЮЩИЕ',
    category: 'clause',
    description: 'Фильтрует сгруппированные записи с использованием агрегатов.',
    usage: 'ИМЕЮЩИЕ КОЛИЧЕСТВО(*) > 1',
  },
  {
    keyword: 'ПРОВЕРИТЬ',
    category: 'clause',
    description: 'Логическое условие нарушения: при ИСТИНА строка попадает в результат.',
    usage: 'ПРОВЕРИТЬ склад.[Количество] < 0',
  },
  {
    keyword: 'ВЫЧИСЛИТЬ',
    category: 'clause',
    description: 'Объявляет одно или несколько вычисляемых выражений с псевдонимами КАК.',
    usage: 'ВЫЧИСЛИТЬ факт - учёт КАК [Отклонение]',
  },
  {
    keyword: 'ВЫБРАТЬ',
    category: 'clause',
    description: 'Задаёт столбцы и вычисляемые поля итоговой таблицы результата.',
    usage: 'ВЫБРАТЬ ОС.[Инвентарный номер], ОС.[Наименование]',
  },
  {
    keyword: 'ВАЖНОСТЬ',
    category: 'clause',
    description: "Уровень важности: 'Критическая', 'Высокая', 'Средняя' или 'Низкая'.",
    usage: "ВАЖНОСТЬ 'Высокая'",
  },
  {
    keyword: 'СООБЩЕНИЕ',
    category: 'clause',
    description: 'Пояснение нарушения; поддерживает подстановки вида {алиас.[Поле]}.',
    usage: "СООБЩЕНИЕ 'Обнаружена недостача по объекту {ОС.[Инвентарный номер]}.'",
  },
  {
    keyword: 'СОРТИРОВАТЬ',
    category: 'clause',
    description: 'Сортирует строки результата (СОРТИРОВАТЬ ПО ...).',
    usage: 'СОРТИРОВАТЬ ПО ОС.[Сумма отклонения] ПО УБЫВАНИЮ',
  },
  {
    keyword: 'ВОЗРАСТАНИЮ',
    category: 'clause',
    description: 'Сортировка по возрастанию значений (ПО ВОЗРАСТАНИЮ).',
    usage: 'СОРТИРОВАТЬ ПО ОС.[Код] ПО ВОЗРАСТАНИЮ',
  },
  {
    keyword: 'УБЫВАНИЮ',
    category: 'clause',
    description: 'Сортировка по убыванию значений (ПО УБЫВАНИЮ).',
    usage: 'СОРТИРОВАТЬ ПО ОС.[Сумма] ПО УБЫВАНИЮ',
  },
  {
    keyword: 'ОГРАНИЧИТЬ',
    category: 'clause',
    description: 'Ограничивает максимальное число возвращаемых строк.',
    usage: 'ОГРАНИЧИТЬ 500',
  },
  {
    keyword: 'И',
    category: 'logical',
    description: 'Логическое «И» (оба условия должны быть истинны), а также граница МЕЖДУ ... И ...',
    usage: 'а > 0 И б < 10',
  },
  {
    keyword: 'ИЛИ',
    category: 'logical',
    description: 'Логическое «ИЛИ» (достаточно истинности одного из условий).',
    usage: 'а < 0 ИЛИ ПУСТО(б)',
  },
  {
    keyword: 'НЕ',
    category: 'logical',
    description: 'Логическое отрицание условия или модификатор НЕ В / ЕСТЬ НЕ NULL.',
    usage: 'НЕ ПУСТО(ОС.[Статус])',
  },
  {
    keyword: 'ЕСТЬ',
    category: 'operator',
    description: 'Проверка на отсутствие значения: ЕСТЬ NULL или ЕСТЬ НЕ NULL.',
    usage: 'факт.[Инвентарный номер] ЕСТЬ NULL',
  },
  {
    keyword: 'В',
    category: 'operator',
    description: 'Проверка вхождения значения в список: В (1, 2, 3) или НЕ В (...).',
    usage: "ОС.[Статус] В ('Сверено', 'Подтверждено')",
  },
  {
    keyword: 'МЕЖДУ',
    category: 'operator',
    description: 'Проверка диапазона включительно: МЕЖДУ минимум И максимум.',
    usage: 'ОС.[Количество] МЕЖДУ 1 И 100',
  },
  {
    keyword: 'СОДЕРЖИТ',
    category: 'operator',
    description: 'Проверяет, входит ли подстрока в текст (без учёта регистра).',
    usage: "ОС.[Наименование] СОДЕРЖИТ 'сервер'",
  },
  {
    keyword: 'ИСТИНА',
    category: 'literal',
    description: 'Логическое значение «истина» (true).',
    usage: 'ИСТИНА',
  },
  {
    keyword: 'ЛОЖЬ',
    category: 'literal',
    description: 'Логическое значение «ложь» (false).',
    usage: 'ЛОЖЬ',
  },
  {
    keyword: 'NULL',
    category: 'literal',
    description: 'Отсутствующее значение (пустая ячейка или ненайденная пара при сверке).',
    usage: 'NULL',
  },
] as const;

export const AUDIT_KEYWORD_MAP = new Map<string, AuditKeywordSpec>(
  AUDIT_KEYWORDS.map((spec) => [spec.keyword.toUpperCase(), spec])
);

interface AuditFunctionParam {
  name: string;
  description: string;
  acceptedTypes: AuditValueType[] | 'any';
}

export interface AuditFunctionSpec {
  name: string;
  kind: 'scalar' | 'aggregate';
  minArgs: number;
  maxArgs: number;
  params: AuditFunctionParam[];
  returnType: AuditValueType | 'same_as_first' | 'coalesce';
  signature: string;
  description: string;
  example: string;
}

export const AUDIT_FUNCTIONS: readonly AuditFunctionSpec[] = [
  {
    name: 'МОДУЛЬ',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'число', description: 'Числовое выражение', acceptedTypes: ['number'] }],
    returnType: 'number',
    signature: 'МОДУЛЬ(число)',
    description: 'Возвращает абсолютное значение (модуль) числа.',
    example: 'МОДУЛЬ(ОС.[Сумма отклонения])',
  },
  {
    name: 'ОКРУГЛИТЬ',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 2,
    params: [
      { name: 'число', description: 'Округляемое число', acceptedTypes: ['number'] },
      { name: 'знаков', description: 'Знаков после запятой (по умолчанию 0)', acceptedTypes: ['number'] },
    ],
    returnType: 'number',
    signature: 'ОКРУГЛИТЬ(число, [знаков])',
    description: 'Округляет число до указанного количества знаков после запятой.',
    example: 'ОКРУГЛИТЬ(ОС.[Балансовая стоимость], 2)',
  },
  {
    name: 'ЕСЛИПУСТО',
    kind: 'scalar',
    minArgs: 2,
    maxArgs: 2,
    params: [
      { name: 'значение', description: 'Проверяемое значение', acceptedTypes: 'any' },
      { name: 'замена', description: 'Значение, если первое равно NULL или пусто', acceptedTypes: 'any' },
    ],
    returnType: 'coalesce',
    signature: 'ЕСЛИПУСТО(значение, замена)',
    description: 'Возвращает первое значение, если оно не NULL и не пустая строка; иначе замену.',
    example: "ЕСЛИПУСТО(ОС.[МОЛ / участок], 'Не указан')",
  },
  {
    name: 'НИЖНИЙРЕГИСТР',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'текст', description: 'Строковое значение', acceptedTypes: ['text', 'unknown'] }],
    returnType: 'text',
    signature: 'НИЖНИЙРЕГИСТР(текст)',
    description: 'Преобразует все символы текста в нижний регистр.',
    example: 'НИЖНИЙРЕГИСТР(ОС.[Статус])',
  },
  {
    name: 'ВЕРХНИЙРЕГИСТР',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'текст', description: 'Строковое значение', acceptedTypes: ['text', 'unknown'] }],
    returnType: 'text',
    signature: 'ВЕРХНИЙРЕГИСТР(текст)',
    description: 'Преобразует все символы текста в верхний регистр.',
    example: 'ВЕРХНИЙРЕГИСТР(ОС.[Инвентарный номер])',
  },
  {
    name: 'СОКРАТИТЬПРОБЕЛЫ',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'текст', description: 'Строковое значение', acceptedTypes: ['text', 'unknown'] }],
    returnType: 'text',
    signature: 'СОКРАТИТЬПРОБЕЛЫ(текст)',
    description: 'Удаляет пробелы в начале и конце и схлопывает повторяющиеся пробелы внутри.',
    example: 'СОКРАТИТЬПРОБЕЛЫ(ОС.[Инвентарный номер])',
  },
  {
    name: 'ДЛИНА',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'текст', description: 'Строковое значение', acceptedTypes: ['text', 'unknown'] }],
    returnType: 'number',
    signature: 'ДЛИНА(текст)',
    description: 'Возвращает число символов в строке (для NULL — NULL).',
    example: 'ДЛИНА(ОС.[Инвентарный номер])',
  },
  {
    name: 'ПУСТО',
    kind: 'scalar',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'значение', description: 'Любое поле или выражение', acceptedTypes: 'any' }],
    returnType: 'boolean',
    signature: 'ПУСТО(значение)',
    description: 'Возвращает ИСТИНА, если значение равно NULL или является пустой/пробельной строкой.',
    example: 'ПУСТО(ОС.[МОЛ / участок])',
  },
  {
    name: 'СОДЕРЖИТ',
    kind: 'scalar',
    minArgs: 2,
    maxArgs: 2,
    params: [
      { name: 'текст', description: 'Где искать', acceptedTypes: ['text', 'unknown'] },
      { name: 'фрагмент', description: 'Искомая подстрока', acceptedTypes: ['text'] },
    ],
    returnType: 'boolean',
    signature: 'СОДЕРЖИТ(текст, фрагмент)',
    description: 'Проверяет, содержит ли текст указанный фрагмент (без учёта регистра).',
    example: "СОДЕРЖИТ(ОС.[Наименование], 'сервер')",
  },
  {
    name: 'НАЧИНАЕТСЯС',
    kind: 'scalar',
    minArgs: 2,
    maxArgs: 2,
    params: [
      { name: 'текст', description: 'Проверяемая строка', acceptedTypes: ['text', 'unknown'] },
      { name: 'префикс', description: 'Ожидаемое начало строки', acceptedTypes: ['text'] },
    ],
    returnType: 'boolean',
    signature: 'НАЧИНАЕТСЯС(текст, префикс)',
    description: 'Проверяет, начинается ли строка с указанного префикса (без учёта регистра).',
    example: "НАЧИНАЕТСЯС(ОС.[Инвентарный номер], 'SEV-')",
  },
  {
    name: 'ЗАКАНЧИВАЕТСЯНА',
    kind: 'scalar',
    minArgs: 2,
    maxArgs: 2,
    params: [
      { name: 'текст', description: 'Проверяемая строка', acceptedTypes: ['text', 'unknown'] },
      { name: 'суффикс', description: 'Ожидаемое окончание строки', acceptedTypes: ['text'] },
    ],
    returnType: 'boolean',
    signature: 'ЗАКАНЧИВАЕТСЯНА(текст, суффикс)',
    description: 'Проверяет, заканчивается ли строка указанным суффиксом (без учёта регистра).',
    example: "ЗАКАНЧИВАЕТСЯНА(ОС.[Инвентарный номер], '-01')",
  },
  {
    name: 'ДАТА',
    kind: 'scalar',
    minArgs: 3,
    maxArgs: 3,
    params: [
      { name: 'год', description: 'Год (например, 2026)', acceptedTypes: ['number'] },
      { name: 'месяц', description: 'Месяц от 1 до 12', acceptedTypes: ['number'] },
      { name: 'день', description: 'День месяца от 1 до 31', acceptedTypes: ['number'] },
    ],
    returnType: 'date',
    signature: 'ДАТА(год, месяц, день)',
    description: 'Безопасно формирует значение типа Дата из года, месяца и дня.',
    example: 'ДАТА(2026, 12, 1)',
  },
  {
    name: 'КОЛИЧЕСТВО',
    kind: 'aggregate',
    minArgs: 1,
    maxArgs: 1,
    params: [
      { name: 'выражение_или_*', description: 'Звёздочка (*) или поле', acceptedTypes: 'any' },
    ],
    returnType: 'number',
    signature: 'КОЛИЧЕСТВО(*) | КОЛИЧЕСТВО(поле)',
    description: 'Считает число строк в группе (*) или непустых (не-NULL) значений выражения.',
    example: 'КОЛИЧЕСТВО(*)',
  },
  {
    name: 'СУММА',
    kind: 'aggregate',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'числовое_поле', description: 'Числовое выражение', acceptedTypes: ['number'] }],
    returnType: 'number',
    signature: 'СУММА(числовое_поле)',
    description: 'Вычисляет сумму числовых значений в группе (NULL пропускается).',
    example: 'СУММА(ОС.[Балансовая стоимость])',
  },
  {
    name: 'СРЕДНЕЕ',
    kind: 'aggregate',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'числовое_поле', description: 'Числовое выражение', acceptedTypes: ['number'] }],
    returnType: 'number',
    signature: 'СРЕДНЕЕ(числовое_поле)',
    description: 'Вычисляет среднее арифметическое не-NULL чисел в группе.',
    example: 'СРЕДНЕЕ(ОС.[Количество по учёту])',
  },
  {
    name: 'МИНИМУМ',
    kind: 'aggregate',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'выражение', description: 'Число, дата или текст', acceptedTypes: 'any' }],
    returnType: 'same_as_first',
    signature: 'МИНИМУМ(выражение)',
    description: 'Находит минимальное не-NULL значение в группе.',
    example: 'МИНИМУМ(ОС.[Сумма отклонения])',
  },
  {
    name: 'МАКСИМУМ',
    kind: 'aggregate',
    minArgs: 1,
    maxArgs: 1,
    params: [{ name: 'выражение', description: 'Число, дата или текст', acceptedTypes: 'any' }],
    returnType: 'same_as_first',
    signature: 'МАКСИМУМ(выражение)',
    description: 'Находит максимальное не-NULL значение в группе.',
    example: 'МАКСИМУМ(ОС.[Сумма отклонения])',
  },
] as const;

export const AUDIT_FUNCTION_MAP = new Map<string, AuditFunctionSpec>(
  AUDIT_FUNCTIONS.map((fn) => [fn.name.toUpperCase(), fn])
);

export const AUDIT_SEVERITY_VALUES: ReadonlyArray<{
  literal: 'Критическая' | 'Высокая' | 'Средняя' | 'Низкая';
  severity: AuditSeverity;
  description: string;
}> = [
  {
    literal: 'Критическая',
    severity: 'critical',
    description: 'Критическое расхождение, требующее немедленной проверки.',
  },
  {
    literal: 'Высокая',
    severity: 'high',
    description: 'Существенное нарушение учёта или расхождение остатков.',
  },
  {
    literal: 'Средняя',
    severity: 'medium',
    description: 'Отклонение или незаполненный реквизит средней значимости.',
  },
  {
    literal: 'Низкая',
    severity: 'low',
    description: 'Информационное замечание или незначительное несоответствие.',
  },
];
