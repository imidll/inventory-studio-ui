import {
  DATE_ISO_PREFIX,
  type SourceCellValue,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceExtension,
  type SourceFile,
  type SourceFolder,
} from '@/entities/source/types';

export interface DemoProjectSeedPayload {
  folders: SourceFolder[];
  files: SourceFile[];
  datasets: SourceDataset[];
  rowsByDatasetId: Record<string, SourceDatasetRow[]>;
}

const INVENTORY_COLUMNS: SourceColumnDef[] = [
  {
    id: 'col_0',
    key: 'col_0',
    label: 'Инвентарный номер',
    originalHeader: 'Инвентарный номер',
    index: 0,
    detectedType: 'text',
  },
  {
    id: 'col_1',
    key: 'col_1',
    label: 'Наименование объекта',
    originalHeader: 'Наименование объекта',
    index: 1,
    detectedType: 'text',
  },
  {
    id: 'col_2',
    key: 'col_2',
    label: 'МОЛ / участок',
    originalHeader: 'МОЛ / участок',
    index: 2,
    detectedType: 'text',
  },
  {
    id: 'col_3',
    key: 'col_3',
    label: 'Количество по учёту',
    originalHeader: 'Количество по учёту',
    index: 3,
    detectedType: 'number',
  },
  {
    id: 'col_4',
    key: 'col_4',
    label: 'Фактическое количество',
    originalHeader: 'Фактическое количество',
    index: 4,
    detectedType: 'number',
  },
  {
    id: 'col_5',
    key: 'col_5',
    label: 'Отклонение количества',
    originalHeader: 'Отклонение количества',
    index: 5,
    detectedType: 'number',
  },
  {
    id: 'col_6',
    key: 'col_6',
    label: 'Балансовая стоимость',
    originalHeader: 'Балансовая стоимость',
    index: 6,
    detectedType: 'number',
  },
  {
    id: 'col_7',
    key: 'col_7',
    label: 'Сумма отклонения',
    originalHeader: 'Сумма отклонения',
    index: 7,
    detectedType: 'number',
  },
  {
    id: 'col_8',
    key: 'col_8',
    label: 'Дата сверки',
    originalHeader: 'Дата сверки',
    index: 8,
    detectedType: 'date',
  },
  {
    id: 'col_9',
    key: 'col_9',
    label: 'Качество исходного значения',
    originalHeader: 'Качество исходного значения',
    index: 9,
    detectedType: 'text',
  },
  {
    id: 'col_10',
    key: 'col_10',
    label: 'Примечание к качеству',
    originalHeader: 'Примечание к качеству',
    index: 10,
    detectedType: 'text',
  },
  {
    id: 'col_11',
    key: 'col_11',
    label: 'Статус',
    originalHeader: 'Статус',
    index: 11,
    detectedType: 'text',
  },
];

const MOL_COLUMNS: SourceColumnDef[] = [
  {
    id: 'col_0',
    key: 'col_0',
    label: 'Код участка',
    originalHeader: 'Код участка',
    index: 0,
    detectedType: 'text',
  },
  {
    id: 'col_1',
    key: 'col_1',
    label: 'МОЛ / участок',
    originalHeader: 'МОЛ / участок',
    index: 1,
    detectedType: 'text',
  },
  {
    id: 'col_2',
    key: 'col_2',
    label: 'Зона хранения',
    originalHeader: 'Зона хранения',
    index: 2,
    detectedType: 'text',
  },
  {
    id: 'col_3',
    key: 'col_3',
    label: 'Лимит позиций',
    originalHeader: 'Лимит позиций',
    index: 3,
    detectedType: 'number',
  },
  {
    id: 'col_4',
    key: 'col_4',
    label: 'Дата подтверждения',
    originalHeader: 'Дата подтверждения',
    index: 4,
    detectedType: 'date',
  },
];

const EQUIPMENT_OBJECTS = [
  'Стеллаж паллетный ПС-240',
  'Терминал сбора данных Honeywell EDA51',
  'Коммутатор доступа L2 48p',
  'Источник бесперебойного питания 3 кВА',
  'Шкаф телекоммуникационный 42U',
  'Весы платформенные ВСП-1500',
  'Погрузчик электрический ЭП-18',
  'Сканер штрихкодов промышленный DS3678',
  'Датчик температуры и влажности',
  'Модуль оптический SFP+ 10G',
  'Контейнер антистатический ESD-6040',
  'Принтер этикеток термотрансферный ZT411',
];

const CUSTODIANS = [
  'Соколов А.В. / Участок А-1',
  'Морозова Е.И. / Сектор Б-4',
  'Кузнецов Д.П. / Резервный блок',
  'Волкова Н.С. / Узел приёмки',
  'Лебедев И.О. / Зона отгрузки',
  'Новиков К.А. / Серверная-2',
];

const QUALITY_LABELS = ['Корректное', 'Пробелы в коде', 'Пустое поле', 'Формат даты', 'Корректное'];
const SOURCE_STATUSES = ['Подтверждено', 'Сверено', 'Требует уточнения', 'В резерве'];

function buildInventoryRows(
  count: number,
  seedOffset: number,
  prefix: string,
  baseDateIso: string
): SourceDatasetRow[] {
  const rows: SourceDatasetRow[] = [];
  const baseDate = new Date(baseDateIso);

  for (let i = 0; i < count; i += 1) {
    const idx = i + seedOffset;
    const bookQty = 2 + ((idx * 7) % 48);
    const delta = idx % 11 === 0 ? -((idx % 3) + 1) : idx % 17 === 0 ? 1 : 0;
    const factQty = Math.max(0, bookQty + delta);
    const unitPrice = 1250 + ((idx * 317) % 42000);
    const bookCost = bookQty * unitPrice;
    const diffCost = delta * unitPrice;

    const rowDate = new Date(baseDate.getTime() - (idx % 14) * 24 * 60 * 60 * 1000);
    const quality = QUALITY_LABELS[idx % QUALITY_LABELS.length] ?? 'Корректное';
    const note =
      idx % 9 === 0
        ? null
        : idx % 11 === 0
          ? 'Пересчёт выполнен повторно по ведомости смены'
          : 'Первичная выгрузка учётного контура';

    const invCode =
      i === 7 && count > 7
        ? `${prefix}-${String(10001 + seedOffset + 1).padStart(6, '0')}`
        : i === 10
          ? ` ${prefix}-${String(10001 + idx).padStart(6, '0')} `
          : `${prefix}-${String(10001 + idx).padStart(6, '0')}`;

    const custodian =
      i === 0
        ? '— не задан —'
        : (CUSTODIANS[idx % CUSTODIANS.length] ?? 'Основной участок');

    const dateCell: SourceCellValue =
      i === 9 ? '07-12-26' : `${DATE_ISO_PREFIX}${rowDate.toISOString()}`;

    const statusCell: SourceCellValue =
      i === 3 || idx % 19 === 0
        ? null
        : (SOURCE_STATUSES[idx % SOURCE_STATUSES.length] ?? 'Сверено');

    const cells: Record<string, SourceCellValue> = {
      col_0: invCode,
      col_1: `${EQUIPMENT_OBJECTS[idx % EQUIPMENT_OBJECTS.length]} #${(idx % 85) + 1}`,
      col_2: custodian,
      col_3: bookQty,
      col_4: factQty,
      col_5: factQty - bookQty,
      col_6: bookCost,
      col_7: diffCost,
      col_8: dateCell,
      col_9: quality,
      col_10: note,
      col_11: statusCell,
    };

    rows.push({
      rowNumber: i + 1,
      originalRowIndex: i + 2,
      cells,
    });
  }

  return rows;
}

function buildMolRows(count: number, seedOffset: number, baseDateIso: string): SourceDatasetRow[] {
  const zones = ['Зона А (приёмка)', 'Зона Б (стеллажи)', 'Резерв-1', 'Холодный коридор', 'Архив'];
  const baseDate = new Date(baseDateIso);
  const rows: SourceDatasetRow[] = [];

  for (let i = 0; i < count; i += 1) {
    const idx = i + seedOffset;
    const rowDate = new Date(baseDate.getTime() - (idx % 20) * 24 * 60 * 60 * 1000);
    const baseCustodian = CUSTODIANS[idx % CUSTODIANS.length] ?? `Участок ${idx + 1}`;
    rows.push({
      rowNumber: i + 1,
      originalRowIndex: i + 2,
      cells: {
        col_0: `UCH-${String(101 + idx).padStart(4, '0')}`,
        col_1: i < CUSTODIANS.length ? baseCustodian : `${baseCustodian} · секция ${i + 1}`,
        col_2: zones[idx % zones.length] ?? 'Зона А',
        col_3: 50 + ((idx * 15) % 450),
        col_4: `${DATE_ISO_PREFIX}${rowDate.toISOString()}`,
      },
    });
  }

  return rows;
}

interface SpecFileConfig {
  id: string;
  folderId: string | null;
  name: string;
  extension: SourceExtension;
  sizeBytes: number;
  sheets: Array<{
    id: string;
    name: string;
    rowCount: number;
    kind: 'inventory' | 'mol';
    prefix: string;
    seedOffset: number;
  }>;
}

function buildDemoFromSpec(
  projectId: string,
  importedAt: string,
  folders: SourceFolder[],
  fileSpecs: SpecFileConfig[]
): DemoProjectSeedPayload {
  const files: SourceFile[] = [];
  const datasets: SourceDataset[] = [];
  const rowsByDatasetId: Record<string, SourceDatasetRow[]> = {};

  for (const fileSpec of fileSpecs) {
    const sheetIds = fileSpec.sheets.map((s) => s.id);
    files.push({
      id: fileSpec.id,
      projectId,
      folderId: fileSpec.folderId,
      name: fileSpec.name,
      originalName: fileSpec.name,
      extension: fileSpec.extension,
      sizeBytes: fileSpec.sizeBytes,
      importedAt,
      sheetIds,
      status: 'ready',
    });

    fileSpec.sheets.forEach((sheetSpec, index) => {
      const columns = sheetSpec.kind === 'mol' ? MOL_COLUMNS : INVENTORY_COLUMNS;
      const rows =
        sheetSpec.kind === 'mol'
          ? buildMolRows(sheetSpec.rowCount, sheetSpec.seedOffset, importedAt)
          : buildInventoryRows(sheetSpec.rowCount, sheetSpec.seedOffset, sheetSpec.prefix, importedAt);

      datasets.push({
        id: sheetSpec.id,
        projectId,
        fileId: fileSpec.id,
        name: sheetSpec.name,
        sheetIndex: index,
        rowCount: rows.length,
        columnCount: columns.length,
        headerRowIndex: 0,
        keyColumnId: 'col_0',
        columns: columns.map((col) => ({ ...col })),
        excludedRowCount: 0,
        importedAt,
      });
      rowsByDatasetId[sheetSpec.id] = rows;
    });
  }

  return { folders, files, datasets, rowsByDatasetId };
}

export function createDemoProjectSourcesSeed(
  projectId: string,
  referenceIso: string
): DemoProjectSeedPayload | null {
  if (projectId === 'demo-north-warehouse') {
    const folderMainId = 'fld-north-registries';
    const folderSubId = 'fld-north-reserve';
    const folders: SourceFolder[] = [
      {
        id: folderMainId,
        projectId,
        parentId: null,
        name: 'Учётные выгрузки',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
      {
        id: folderSubId,
        projectId,
        parentId: folderMainId,
        name: 'Резервные стеллажи',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
    ];

    // Exact match to seed.ts: 4 sources, 2690 rows total
    return buildDemoFromSpec(projectId, referenceIso, folders, [
      {
        id: 'src-north-1',
        folderId: folderMainId,
        name: 'Остатки_Склад_Север.xlsx',
        extension: 'xlsx',
        sizeBytes: 348_920,
        sheets: [
          {
            id: 'ds-north-1a',
            name: 'Основной_узел',
            rowCount: 940,
            kind: 'inventory',
            prefix: 'SEV-A',
            seedOffset: 0,
          },
          {
            id: 'ds-north-1b',
            name: 'Зона_приёмки',
            rowCount: 480,
            kind: 'inventory',
            prefix: 'SEV-P',
            seedOffset: 940,
          },
        ],
      },
      {
        id: 'src-north-2',
        folderId: folderSubId,
        name: 'Факт_пересчёта_стеллажей.xlsx',
        extension: 'xlsx',
        sizeBytes: 194_410,
        sheets: [
          {
            id: 'ds-north-2a',
            name: 'Пересчёт_Q1',
            rowCount: 520,
            kind: 'inventory',
            prefix: 'SEV-R',
            seedOffset: 1420,
          },
        ],
      },
      {
        id: 'src-north-3',
        folderId: null,
        name: 'Ведомость_учётная_бух.xls',
        extension: 'xls',
        sizeBytes: 142_600,
        sheets: [
          {
            id: 'ds-north-3a',
            name: 'Баланс_склада',
            rowCount: 410,
            kind: 'inventory',
            prefix: 'BAL-N',
            seedOffset: 1940,
          },
        ],
      },
      {
        id: 'src-north-4',
        folderId: null,
        name: 'Справочник_МОЛ_Север.csv',
        extension: 'csv',
        sizeBytes: 28_140,
        sheets: [
          {
            id: 'ds-north-4a',
            name: 'Справочник_МОЛ_Север',
            rowCount: 340,
            kind: 'mol',
            prefix: 'UCH',
            seedOffset: 0,
          },
        ],
      },
    ]);
  }

  if (projectId === 'demo-equipment-audit') {
    const folderId = 'fld-equip-racks';
    const folders: SourceFolder[] = [
      {
        id: folderId,
        projectId,
        parentId: null,
        name: 'Инвентаризация стоек',
        createdAt: referenceIso,
        updatedAt: referenceIso,
      },
    ];

    // Exact match to seed.ts: 2 sources, 780 rows total
    return buildDemoFromSpec(projectId, referenceIso, folders, [
      {
        id: 'src-equip-1',
        folderId,
        name: 'Серверные_стойки_ЦОД.xlsx',
        extension: 'xlsx',
        sizeBytes: 186_240,
        sheets: [
          {
            id: 'ds-equip-1a',
            name: 'Активное_оборудование',
            rowCount: 320,
            kind: 'inventory',
            prefix: 'EQP-A',
            seedOffset: 0,
          },
          {
            id: 'ds-equip-1b',
            name: 'Измерительные_приборы',
            rowCount: 210,
            kind: 'inventory',
            prefix: 'EQP-M',
            seedOffset: 320,
          },
        ],
      },
      {
        id: 'src-equip-2',
        folderId: null,
        name: 'Списанная_техника_2026.csv',
        extension: 'csv',
        sizeBytes: 61_920,
        sheets: [
          {
            id: 'ds-equip-2a',
            name: 'Списанная_техника_2026',
            rowCount: 250,
            kind: 'inventory',
            prefix: 'EQP-W',
            seedOffset: 530,
          },
        ],
      },
    ]);
  }

  if (projectId === 'demo-west-branch') {
    // Exact match to seed.ts: 2 sources, 315 rows total
    return buildDemoFromSpec(projectId, referenceIso, [], [
      {
        id: 'src-west-1',
        folderId: null,
        name: 'Карточки_склад_Запад.xlsx',
        extension: 'xlsx',
        sizeBytes: 94_120,
        sheets: [
          {
            id: 'ds-west-1a',
            name: 'Складские_карточки',
            rowCount: 195,
            kind: 'inventory',
            prefix: 'WST-K',
            seedOffset: 0,
          },
        ],
      },
      {
        id: 'src-west-2',
        folderId: null,
        name: 'Отгрузки_филиала_Запад.csv',
        extension: 'csv',
        sizeBytes: 34_800,
        sheets: [
          {
            id: 'ds-west-2a',
            name: 'Отгрузки_филиала_Запад',
            rowCount: 120,
            kind: 'inventory',
            prefix: 'WST-O',
            seedOffset: 195,
          },
        ],
      },
    ]);
  }

  if (projectId === 'demo-archive-components') {
    // Exact match to seed.ts: 3 sources, 842 rows total
    return buildDemoFromSpec(projectId, referenceIso, [], [
      {
        id: 'src-arch-1',
        folderId: null,
        name: 'Консервация_узлов.xlsx',
        extension: 'xlsx',
        sizeBytes: 158_400,
        sheets: [
          {
            id: 'ds-arch-1a',
            name: 'Консервация',
            rowCount: 412,
            kind: 'inventory',
            prefix: 'ARC-C',
            seedOffset: 0,
          },
        ],
      },
      {
        id: 'src-arch-2',
        folderId: null,
        name: 'Баланс_комплектующих.xls',
        extension: 'xls',
        sizeBytes: 112_800,
        sheets: [
          {
            id: 'ds-arch-2a',
            name: 'Балансовые_позиции',
            rowCount: 280,
            kind: 'inventory',
            prefix: 'ARC-B',
            seedOffset: 412,
          },
        ],
      },
      {
        id: 'src-arch-3',
        folderId: null,
        name: 'Опись_мест_хранения.csv',
        extension: 'csv',
        sizeBytes: 19_450,
        sheets: [
          {
            id: 'ds-arch-3a',
            name: 'Опись_мест_хранения',
            rowCount: 150,
            kind: 'mol',
            prefix: 'UCH',
            seedOffset: 100,
          },
        ],
      },
    ]);
  }

  return null;
}
