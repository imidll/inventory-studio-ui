import type { AuditFolder, AuditScript } from '@/entities/audit/types';

export interface DemoProjectAuditSeedPayload {
  folders: AuditFolder[];
  scripts: AuditScript[];
}

export function createDemoProjectAuditSeed(
  projectId: string,
  referenceIso: string
): DemoProjectAuditSeedPayload | null {
  if (projectId === 'demo-north-warehouse') {
    const folderRulesId = 'afld-north-rules';
    const folderRecId = 'afld-north-reconciliations';
    const folderFormulasId = 'afld-north-formulas';

    const folders: AuditFolder[] = [
      {
        id: folderRulesId,
        projectId,
        parentId: null,
        name: 'Правила контроля',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
      {
        id: folderRecId,
        projectId,
        parentId: null,
        name: 'Сверки реестров',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
      {
        id: folderFormulasId,
        projectId,
        parentId: null,
        name: 'Расчётные формулы',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
    ];

    const scripts: AuditScript[] = [
      {
        id: 'aud-north-neg-diff',
        projectId,
        folderId: folderRulesId,
        name: 'Недостача по количеству',
        mode: 'rule',
        enabled: true,
        description: 'Выявляет позиции основного узла, где фактическое количество ниже учётного.',
        createdAt: referenceIso,
        updatedAt: referenceIso,
        code: `ПРАВИЛО "Недостача по основному узлу"
ИЗ [Остатки_Склад_Север.xlsx].[Основной_узел] КАК склад
ПРОВЕРИТЬ склад.[Отклонение количества] < 0
ВЫБРАТЬ
    склад.[Инвентарный номер],
    склад.[Наименование объекта],
    склад.[Количество по учёту],
    склад.[Фактическое количество],
    склад.[Отклонение количества],
    склад.[Сумма отклонения]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'По позиции {склад.[Инвентарный номер]} выявлена недостача ({склад.[Отклонение количества]}).'
СОРТИРОВАТЬ ПО склад.[Сумма отклонения] ПО ВОЗРАСТАНИЮ
ОГРАНИЧИТЬ 500;
`,
      },
      {
        id: 'aud-north-empty-status',
        projectId,
        folderId: folderRulesId,
        name: 'Не заполнен статус сверки',
        mode: 'rule',
        enabled: true,
        description: 'Проверяет записи без заполненного статуса или МОЛ в основном узле.',
        createdAt: referenceIso,
        updatedAt: referenceIso,
        code: `ПРАВИЛО "Пустой статус или ответственное лицо"
ИЗ [Остатки_Склад_Север.xlsx].[Основной_узел] КАК склад
ПРОВЕРИТЬ ПУСТО(склад.[Статус]) ИЛИ склад.[МОЛ / участок] = '— не задан —'
ВЫБРАТЬ
    склад.[Инвентарный номер],
    склад.[Наименование объекта],
    склад.[МОЛ / участок],
    склад.[Статус]
ВАЖНОСТЬ 'Средняя'
СООБЩЕНИЕ 'Для объекта {склад.[Инвентарный номер]} не указан статус или МОЛ.';
`,
      },
      {
        id: 'aud-north-rec-mol',
        projectId,
        folderId: folderRecId,
        name: 'Сверка МОЛ со справочником',
        mode: 'reconciliation',
        enabled: true,
        description: 'Ищет строки остатков, для которых МОЛ отсутствует в справочнике участков.',
        createdAt: referenceIso,
        updatedAt: referenceIso,
        code: `СВЕРКА "Отсутствующие МОЛ в справочнике Север"
ИЗ [Остатки_Склад_Север.xlsx].[Основной_узел] КАК склад
ЛЕВОЕ СОЕДИНЕНИЕ [Справочник_МОЛ_Север.csv].[Справочник_МОЛ_Север] КАК мол
    ПО склад.[МОЛ / участок] = мол.[МОЛ / участок]
ПРОВЕРИТЬ мол.[Код участка] ЕСТЬ NULL
ВЫБРАТЬ
    склад.[Инвентарный номер],
    склад.[Наименование объекта],
    склад.[МОЛ / участок],
    мол.[Код участка]
ВАЖНОСТЬ 'Критическая'
СООБЩЕНИЕ 'Указанный МОЛ не найден в актуальном справочнике участков.';
`,
      },
      {
        id: 'aud-north-rec-dup',
        projectId,
        folderId: folderRecId,
        name: 'Дубликаты инвентарных номеров',
        mode: 'reconciliation',
        enabled: true,
        description: 'Обнаруживает повторяющиеся инвентарные номера в листе основного узла.',
        createdAt: referenceIso,
        updatedAt: referenceIso,
        code: `СВЕРКА "Дубликаты инвентарных номеров"
ИЗ [Остатки_Склад_Север.xlsx].[Основной_узел] КАК склад
СГРУППИРОВАТЬ ПО СОКРАТИТЬПРОБЕЛЫ(склад.[Инвентарный номер])
ИМЕЮЩИЕ КОЛИЧЕСТВО(*) > 1
ПРОВЕРИТЬ КОЛИЧЕСТВО(*) > 1
ВЫБРАТЬ
    СОКРАТИТЬПРОБЕЛЫ(склад.[Инвентарный номер]) КАК [Инвентарный номер],
    КОЛИЧЕСТВО(*) КАК [Число записей]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'Обнаружен дублирующийся инвентарный номер в реестре.';
`,
      },
      {
        id: 'aud-north-formula-calc',
        projectId,
        folderId: folderFormulasId,
        name: 'Расчёт отклонения и процента',
        mode: 'formula',
        enabled: true,
        description: 'Вычисляет разницу по количеству и нормализованный код без изменения источника.',
        createdAt: referenceIso,
        updatedAt: referenceIso,
        code: `ФОРМУЛА "Контрольный расчёт отклонений"
ИЗ [Остатки_Склад_Север.xlsx].[Основной_узел] КАК склад
ВЫЧИСЛИТЬ
    СОКРАТИТЬПРОБЕЛЫ(ВЕРХНИЙРЕГИСТР(склад.[Инвентарный номер])) КАК [Код без пробелов],
    склад.[Фактическое количество] - склад.[Количество по учёту] КАК [Разница факта и учёта],
    ОКРУГЛИТЬ(МОДУЛЬ(склад.[Сумма отклонения]), 2) КАК [Модуль отклонения руб]
ВЫБРАТЬ
    [Код без пробелов],
    склад.[Наименование объекта],
    [Разница факта и учёта],
    [Модуль отклонения руб]
СОРТИРОВАТЬ ПО [Модуль отклонения руб] ПО УБЫВАНИЮ
ОГРАНИЧИТЬ 150;
`,
      },
    ];

    return { folders, scripts };
  }

  if (projectId === 'demo-equipment-audit') {
    return {
      folders: [],
      scripts: [
        {
          id: 'aud-equip-neg',
          projectId,
          folderId: null,
          name: 'Расхождения по стойкам ЦОД',
          mode: 'rule',
          enabled: true,
          description: 'Поиск отрицательных отклонений по активному оборудованию ЦОД.',
          createdAt: referenceIso,
          updatedAt: referenceIso,
          code: `ПРАВИЛО "Расхождения по активному оборудованию"
ИЗ [Серверные_стойки_ЦОД.xlsx].[Активное_оборудование] КАК цод
ПРОВЕРИТЬ цод.[Отклонение количества] < 0
ВЫБРАТЬ
    цод.[Инвентарный номер],
    цод.[Наименование объекта],
    цод.[Отклонение количества],
    цод.[Сумма отклонения]
ВАЖНОСТЬ 'Высокая'
СООБЩЕНИЕ 'Обнаружена недостача оборудования ЦОД.';
`,
        },
      ],
    };
  }

  if (projectId === 'demo-west-branch') {
    return {
      folders: [],
      scripts: [
        {
          id: 'aud-west-check',
          projectId,
          folderId: null,
          name: 'Контроль пустых статусов Запад',
          mode: 'rule',
          enabled: true,
          description: 'Проверка заполнения статуса складских карточек филиала «Запад».',
          createdAt: referenceIso,
          updatedAt: referenceIso,
          code: `ПРАВИЛО "Пустой статус филиала Запад"
ИЗ [Карточки_склад_Запад.xlsx].[Складские_карточки] КАК зап
ПРОВЕРИТЬ ПУСТО(зап.[Статус])
ВЫБРАТЬ
    зап.[Инвентарный номер],
    зап.[Наименование объекта],
    зап.[МОЛ / участок]
ВАЖНОСТЬ 'Средняя'
СООБЩЕНИЕ 'Не указан статус складской карточки.';
`,
        },
      ],
    };
  }

  if (projectId === 'demo-archive-components') {
    return {
      folders: [],
      scripts: [
        {
          id: 'aud-arch-diff',
          projectId,
          folderId: null,
          name: 'Контроль отклонений архива',
          mode: 'rule',
          enabled: true,
          description: 'Проверка отклонений в ведомости консервации комплектующих.',
          createdAt: referenceIso,
          updatedAt: referenceIso,
          code: `ПРАВИЛО "Отклонения консервации"
ИЗ [Консервация_узлов.xlsx].[Консервация] КАК арх
ПРОВЕРИТЬ арх.[Отклонение количества] <> 0
ВЫБРАТЬ
    арх.[Инвентарный номер],
    арх.[Наименование объекта],
    арх.[Отклонение количества]
ВАЖНОСТЬ 'Средняя'
СООБЩЕНИЕ 'Обнаружено расхождение количества при консервации.';
`,
        },
      ],
    };
  }

  return null;
}
