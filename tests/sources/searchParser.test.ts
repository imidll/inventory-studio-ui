import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceDataset, SourceDatasetRow, SourceFile } from '@/entities/source/types';
import {
  matchesDatasetInExplorer,
  matchesFileInExplorer,
  matchesTableRow,
  parseSourceSearchQuery,
  removeSearchChip,
} from '@/features/sources/lib/searchParser';

const sampleFile: SourceFile = {
  id: 'file-1',
  projectId: 'p1',
  folderId: null,
  name: 'Ведомость_ЦОД_2026.xlsx',
  originalName: 'Ведомость_ЦОД_2026.xlsx',
  extension: 'xlsx',
  sizeBytes: 4200,
  importedAt: '2026-12-01T10:00:00Z',
  sheetIds: ['ds-1'],
  status: 'ready',
};

const sampleDataset: SourceDataset = {
  id: 'ds-1',
  projectId: 'p1',
  fileId: 'file-1',
  name: 'Серверная 2',
  sheetIndex: 0,
  rowCount: 2,
  columnCount: 3,
  headerRowIndex: 0,
  keyColumnId: 'col_0',
  columns: [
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
      label: 'Примечание',
      originalHeader: 'Примечание',
      index: 2,
      detectedType: 'text',
    },
  ],
  excludedRowCount: 0,
  importedAt: '2026-12-01T10:00:00Z',
};

const rows: SourceDatasetRow[] = [
  {
    rowNumber: 1,
    originalRowIndex: 1,
    cells: {
      col_0: 'INV-001',
      col_1: 'Коммутатор Cisco Nexus',
      col_2: 'Проверить серийный номер',
    },
  },
  {
    rowNumber: 2,
    originalRowIndex: 2,
    cells: {
      col_0: 'INV-002',
      col_1: 'Сервер Dell PowerEdge',
      col_2: null,
    },
  },
];

test('parses plain text, quoted phrases, qualifiers and chips safely', () => {
  const parsed = parseSourceSearchQuery(
    'file:Ведомость sheet:"Серверная 2" column:Примечание "Cisco Nexus" is:not-empty'
  );
  assert.deepEqual(parsed.fileFilters, ['ведомость']);
  assert.deepEqual(parsed.sheetFilters, ['серверная 2']);
  assert.deepEqual(parsed.columnFilters, [{ column: 'примечание' }]);
  assert.deepEqual(parsed.phrases, ['cisco nexus']);
  assert.equal(parsed.isNotEmpty, true);
  assert.equal(parsed.isEmpty, false);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.chips.length, 5);
});

test('produces safe warnings on malformed queries without throwing', () => {
  const unclosed = parseSourceSearchQuery('"незакрытая фраза');
  assert.deepEqual(unclosed.phrases, ['незакрытая фраза']);
  assert.equal(unclosed.warnings.length, 1);

  const badQual = parseSourceSearchQuery('unknown:123 file: is:invalid');
  assert.equal(badQual.warnings.length, 3);
  assert.equal(badQual.fileFilters.length, 0);
});

test('removes individual condition chip cleanly', () => {
  const query = 'file:ЦОД "Cisco Nexus" is:empty';
  const parsed = parseSourceSearchQuery(query);
  const next = removeSearchChip(query, parsed.chips[1]!);
  assert.equal(next, 'file:ЦОД is:empty');
});

test('filters explorer files/datasets and table rows consistently', () => {
  const explorerQuery = parseSourceSearchQuery('file:Ведомость column:Примечание');
  assert.equal(matchesDatasetInExplorer(sampleDataset, sampleFile, explorerQuery), true);
  assert.equal(matchesFileInExplorer(sampleFile, [sampleDataset], explorerQuery), true);

  const emptyNoteQuery = parseSourceSearchQuery('column:Примечание is:empty');
  assert.equal(matchesTableRow(rows[0]!, sampleDataset, sampleFile, emptyNoteQuery), false);
  assert.equal(matchesTableRow(rows[1]!, sampleDataset, sampleFile, emptyNoteQuery), true);

  const filledNoteQuery = parseSourceSearchQuery('is:not-empty "Cisco Nexus"');
  assert.equal(matchesTableRow(rows[0]!, sampleDataset, sampleFile, filledNoteQuery), true);
  assert.equal(matchesTableRow(rows[1]!, sampleDataset, sampleFile, filledNoteQuery), false);
});
