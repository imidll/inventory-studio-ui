import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  tableFeatures,
  useTable,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Layers,
  List,
  SearchX,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatBytes,
  formatSourceCellDisplay,
  isCellValueEmpty,
  isIsoDateCellValue,
  type OpenSourceTab,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceFile,
} from '@/entities/source/types';
import {
  matchesTableRow,
  parseSourceSearchQuery,
  removeSearchChip,
} from '@/features/sources/lib/searchParser';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Select, type SelectOption } from '@/shared/ui/Select';
import { useSourcesStore } from '@/store/sourcesStore';

type TableBrowseMode = 'paginated' | 'virtual';

const PAGE_SIZE_OPTIONS: SelectOption[] = [
  { value: '50', label: '50 / стр' },
  { value: '100', label: '100 / стр' },
  { value: '250', label: '250 / стр' },
];

const ROW_HEIGHT_PX = 36;

const tableFeatureSet = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric },
});

const columnHelper = createColumnHelper<typeof tableFeatureSet, SourceDatasetRow>();

function compareCellValues(a: unknown, b: unknown): number {
  const aEmpty = isCellValueEmpty(a as SourceDatasetRow['cells'][string]);
  const bEmpty = isCellValueEmpty(b as SourceDatasetRow['cells'][string]);
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  if (typeof a === 'string' && typeof b === 'string') {
    if (isIsoDateCellValue(a) && isIsoDateCellValue(b)) {
      return a.localeCompare(b);
    }
    return a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' });
  }

  return String(a).localeCompare(String(b), 'ru', { numeric: true });
}

interface DatasetTableViewProps {
  dataset: SourceDataset;
  file: SourceFile | undefined;
  rows: SourceDatasetRow[];
  isLoadingRows: boolean;
}

function DatasetTableView({ dataset, file, rows, isLoadingRows }: DatasetTableViewProps) {
  const searchQuery = useSourcesStore((state) => state.searchQuery);
  const setSearchQuery = useSourcesStore((state) => state.setSearchQuery);
  const selectedRowNumbers = useSourcesStore((state) => state.selectedRowNumbers);
  const focusedRowNumber = useSourcesStore((state) => state.focusedRowNumber);
  const setRowSelection = useSourcesStore((state) => state.setRowSelection);
  const setFilteredRowNumbers = useSourcesStore((state) => state.setFilteredRowNumbers);

  const [browseMode, setBrowseMode] = useState<TableBrowseMode>('paginated');
  const [pageSizePref, setPageSizePref] = useState(50);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 50,
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const anchorRowRef = useRef<number | null>(null);

  const parsedSearch = useMemo(() => parseSourceSearchQuery(searchQuery), [searchQuery]);

  // Reset pagination & sorting when switching datasets
  useEffect(() => {
    setSorting([]);
    setPagination({ pageIndex: 0, pageSize: pageSizePref });
    anchorRowRef.current = null;
  }, [dataset.id, pageSizePref]);

  // Reset page index when search changes
  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchQuery]);

  const filteredRows = useMemo(() => {
    if (!parsedSearch.hasActiveConditions) return rows;
    return rows.filter((row) => matchesTableRow(row, dataset, file, parsedSearch));
  }, [rows, dataset, file, parsedSearch]);

  const columns = useMemo(
    () =>
      columnHelper.columns(
        dataset.columns.map((col: SourceColumnDef) =>
          columnHelper.accessor((row) => row.cells[col.key] ?? null, {
            id: col.id,
            header: col.label,
            enableSorting: true,
            sortFn: (rowA, rowB, columnId) => {
              const valA = rowA.getValue(columnId);
              const valB = rowB.getValue(columnId);
              return compareCellValues(valA, valB);
            },
          })
        )
      ),
    [dataset.columns]
  );

  const rowSelectionMap = useMemo<RowSelectionState>(() => {
    const map: RowSelectionState = {};
    for (const num of selectedRowNumbers) {
      map[String(num)] = true;
    }
    return map;
  }, [selectedRowNumbers]);

  const effectivePagination: PaginationState = useMemo(
    () =>
      browseMode === 'virtual'
        ? { pageIndex: 0, pageSize: Math.max(1, filteredRows.length) }
        : pagination,
    [browseMode, filteredRows.length, pagination]
  );

  const table = useTable(
    {
      features: tableFeatureSet,
      columns,
      data: filteredRows,
      getRowId: (row) => String(row.rowNumber),
      state: {
        sorting,
        pagination: effectivePagination,
        rowSelection: rowSelectionMap,
      },
      onSortingChange: setSorting,
      onPaginationChange: (updater) => {
        if (browseMode === 'virtual') return;
        setPagination((prev) => (typeof updater === 'function' ? updater(prev) : updater));
      },
    },
    (state) => ({
      sorting: state.sorting,
      pagination: state.pagination,
      rowSelection: state.rowSelection,
    })
  );

  // Use sorted pre-pagination order for Inspector Next/Prev navigation across entire filtered sheet
  const sortedAllRows = table.getSortedRowModel().rows;
  useEffect(() => {
    setFilteredRowNumbers(sortedAllRows.map((r) => r.original.rowNumber));
  }, [sortedAllRows, setFilteredRowNumbers]);

  const displayedRows =
    browseMode === 'virtual' ? sortedAllRows : table.getRowModel().rows;

  const rowVirtualizer = useVirtualizer({
    count: browseMode === 'virtual' ? displayedRows.length : 0,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    overscan: 14,
  });

  const virtualItems = browseMode === 'virtual' ? rowVirtualizer.getVirtualItems() : [];
  const totalVirtualSize = browseMode === 'virtual' ? rowVirtualizer.getTotalSize() : 0;
  const paddingTop =
    browseMode === 'virtual' && virtualItems.length > 0 ? virtualItems[0]?.start ?? 0 : 0;
  const paddingBottom =
    browseMode === 'virtual' && virtualItems.length > 0
      ? Math.max(0, totalVirtualSize - (virtualItems[virtualItems.length - 1]?.end ?? 0))
      : 0;

  const visibleTableRows =
    browseMode === 'virtual'
      ? virtualItems
          .map((item) => displayedRows[item.index])
          .filter((r): r is NonNullable<typeof r> => Boolean(r))
      : displayedRows;

  const allDisplayedSelected =
    displayedRows.length > 0 &&
    displayedRows.every((r) => selectedRowNumbers.includes(r.original.rowNumber));

  const handleRowClick = (
    rowNumber: number,
    displayIndex: number,
    event: React.MouseEvent<HTMLTableRowElement>
  ) => {
    if (event.shiftKey && anchorRowRef.current !== null) {
      const anchorIdx = displayedRows.findIndex((r) => r.original.rowNumber === anchorRowRef.current);
      if (anchorIdx >= 0) {
        const start = Math.min(anchorIdx, displayIndex);
        const end = Math.max(anchorIdx, displayIndex);
        const rangeNumbers = displayedRows
          .slice(start, end + 1)
          .map((r) => r.original.rowNumber);
        setRowSelection(rangeNumbers, rowNumber);
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      const exists = selectedRowNumbers.includes(rowNumber);
      const next = exists
        ? selectedRowNumbers.filter((n) => n !== rowNumber)
        : [...selectedRowNumbers, rowNumber];
      anchorRowRef.current = rowNumber;
      setRowSelection(next, rowNumber);
      return;
    }

    anchorRowRef.current = rowNumber;
    setRowSelection([rowNumber], rowNumber);
  };

  const handleToggleCheckbox = (rowNumber: number) => {
    const exists = selectedRowNumbers.includes(rowNumber);
    const next = exists
      ? selectedRowNumbers.filter((n) => n !== rowNumber)
      : [...selectedRowNumbers, rowNumber];
    anchorRowRef.current = rowNumber;
    setRowSelection(next, exists ? (next[next.length - 1] ?? null) : rowNumber);
  };

  const handleToggleSelectAllDisplayed = () => {
    if (allDisplayedSelected) {
      const displayedSet = new Set(displayedRows.map((r) => r.original.rowNumber));
      const remaining = selectedRowNumbers.filter((n) => !displayedSet.has(n));
      setRowSelection(remaining, remaining[0] ?? null);
    } else {
      const merged = Array.from(
        new Set([...selectedRowNumbers, ...displayedRows.map((r) => r.original.rowNumber)])
      );
      setRowSelection(merged, displayedRows[0]?.original.rowNumber ?? null);
    }
  };

  const pageCount = Math.max(1, table.getPageCount());
  const currentPageIndex = table.state.pagination.pageIndex;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Dataset summary & mode/pagination toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-panel px-3">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="truncate font-medium text-text-primary" title={file?.name}>
            {file?.name ?? 'Источник'}
          </span>
          <span className="text-text-muted">/</span>
          <span className="truncate font-semibold text-text-bright" title={dataset.name}>
            {dataset.name}
          </span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
            {parsedSearch.hasActiveConditions
              ? `${filteredRows.length.toLocaleString('ru-RU')} из ${dataset.rowCount.toLocaleString('ru-RU')} строк`
              : `${dataset.rowCount.toLocaleString('ru-RU')} строк`}
            {' · '}
            {dataset.columnCount} стлб
          </span>
          {selectedRowNumbers.length > 0 && (
            <span className="shrink-0 rounded-[4px] border border-accent-border bg-accent-subtle px-1.5 py-px font-mono text-[10px] font-medium tabular-nums text-accent">
              Выбрано: {selectedRowNumbers.length}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setBrowseMode('paginated')}
              className={cn(
                'focus-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] px-2 text-[11px] font-medium transition-colors',
                browseMode === 'paginated'
                  ? 'bg-panel text-text-bright shadow-[var(--shadow-sm)]'
                  : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <List className="h-3 w-3" />
              <span>Страницы</span>
            </button>
            <button
              type="button"
              onClick={() => setBrowseMode('virtual')}
              className={cn(
                'focus-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] px-2 text-[11px] font-medium transition-colors',
                browseMode === 'virtual'
                  ? 'bg-panel text-text-bright shadow-[var(--shadow-sm)]'
                  : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <Layers className="h-3 w-3" />
              <span>Весь лист</span>
            </button>
          </div>

          {browseMode === 'paginated' && (
            <div className="flex items-center gap-1.5">
              <div className="w-[104px]">
                <Select
                  ariaLabel="Строк на странице"
                  value={String(pageSizePref)}
                  onValueChange={(next) => {
                    const num = Number(next);
                    if (Number.isFinite(num) && num > 0) {
                      setPageSizePref(num);
                      setPagination({ pageIndex: 0, pageSize: num });
                    }
                  }}
                  options={PAGE_SIZE_OPTIONS}
                  className="h-7 text-[11px]"
                />
              </div>

              <IconButton
                size="xs"
                variant="secondary"
                disabled={!table.getCanPreviousPage()}
                label="Предыдущая страница"
                icon={<ChevronLeft className="h-3.5 w-3.5" />}
                onClick={() => table.previousPage()}
              />
              <span className="min-w-[68px] text-center font-mono text-[11px] tabular-nums text-text-secondary">
                {currentPageIndex + 1} / {pageCount}
              </span>
              <IconButton
                size="xs"
                variant="secondary"
                disabled={!table.getCanNextPage()}
                label="Следующая страница"
                icon={<ChevronRight className="h-3.5 w-3.5" />}
                onClick={() => table.nextPage()}
              />
            </div>
          )}
        </div>
      </div>

      {/* Active search conditions bar (single fixed-height non-wrapping strip) */}
      {(parsedSearch.hasActiveConditions || parsedSearch.warnings.length > 0) && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-panel-subtle px-3">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
            {parsedSearch.chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSearchQuery(removeSearchChip(searchQuery, chip))}
                className="focus-ring inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-[4px] border border-border-default bg-panel px-1.5 font-mono text-[11px] text-text-primary hover:border-border-strong"
                title="Удалить условие"
              >
                <span>{chip.label}</span>
                <X className="h-2.5 w-2.5 text-text-muted" />
              </button>
            ))}
            {parsedSearch.warnings.length > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[var(--status-warning-text)]">
                <AlertTriangle className="h-3 w-3" />
                <span>{parsedSearch.warnings[0]}</span>
              </span>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={() => setSearchQuery('')}
          >
            Сбросить
          </Button>
        </div>
      )}

      {/* Table body / loading / empty search */}
      {isLoadingRows ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-text-muted">
          Загрузка строк из IndexedDB…
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
            <SearchX className="h-[18px] w-[18px]" />
          </div>
          <div className="mt-3 text-xs font-medium text-text-primary">
            {rows.length === 0
              ? 'В этом наборе данных нет строк'
              : 'По текущему поисковому запросу ничего не найдено'}
          </div>
          {parsedSearch.hasActiveConditions && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setSearchQuery('')}
            >
              Сбросить поиск
            </Button>
          )}
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          data-testid="sources-data-grid-scroll"
          className="min-h-0 min-w-0 flex-1 overflow-auto bg-panel"
        >
          <table className="w-max min-w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-panel-subtle shadow-[0_1px_0_0_var(--border-subtle)]">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id} className="h-8">
                  <th className="w-9 border-r border-border-subtle px-2 text-center">
                    <input
                      type="checkbox"
                      checked={allDisplayedSelected}
                      aria-label="Выбрать все видимые строки"
                      onChange={handleToggleSelectAllDisplayed}
                      className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent-default)]"
                    />
                  </th>
                  <th className="w-14 border-r border-border-subtle px-2.5 text-right font-mono text-[11px] font-medium text-text-muted">
                    #
                  </th>
                  {headerGroup.headers.map((header) => {
                    const colDef = dataset.columns.find((c) => c.id === header.column.id);
                    const isKey = colDef?.id === dataset.keyColumnId;
                    const sortDir = header.column.getIsSorted();

                    return (
                      <th
                        key={header.id}
                        className={cn(
                          'min-w-[140px] max-w-[260px] border-r border-border-subtle px-0 text-left font-medium',
                          isKey ? 'bg-accent-subtle/60 text-text-bright' : 'text-text-primary'
                        )}
                      >
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          title={
                            colDef?.originalHeader && colDef.originalHeader !== colDef.label
                              ? `${colDef.label} (исходно: ${colDef.originalHeader})`
                              : colDef?.label
                          }
                          className="focus-ring flex h-8 w-full cursor-pointer items-center justify-between gap-1.5 px-2.5 text-left hover:bg-surface/60"
                        >
                          <span className="flex min-w-0 items-center gap-1">
                            {isKey && (
                              <KeyRound
                                aria-label="Ключевой столбец"
                                className="h-3 w-3 shrink-0 text-accent"
                              />
                            )}
                            <span className="truncate">
                              <table.FlexRender header={header} />
                            </span>
                          </span>

                          <span className="shrink-0 text-text-muted">
                            {sortDir === 'asc' ? (
                              <ArrowUp className="h-3 w-3 text-accent" />
                            ) : sortDir === 'desc' ? (
                              <ArrowDown className="h-3 w-3 text-accent" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-45" />
                            )}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>

            <tbody>
              {paddingTop > 0 && (
                <tr aria-hidden="true" style={{ height: `${paddingTop}px` }}>
                  <td colSpan={dataset.columns.length + 2} />
                </tr>
              )}

              {visibleTableRows.map((row, idx) => {
                const rowNum = row.original.rowNumber;
                const isSelected = selectedRowNumbers.includes(rowNum);
                const isFocused = focusedRowNumber === rowNum;

                return (
                  <tr
                    key={row.id}
                    data-selected={isSelected || undefined}
                    onClick={(event) => handleRowClick(rowNum, idx, event)}
                    className={cn(
                      'h-9 cursor-pointer border-b border-border-subtle transition-colors',
                      isFocused
                        ? 'bg-accent-subtle text-text-bright'
                        : isSelected
                          ? 'bg-accent-subtle/45 text-text-primary'
                          : 'hover:bg-surface/55 text-text-primary'
                    )}
                  >
                    <td
                      className="border-r border-border-subtle px-2 text-center"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        aria-label={`Выбрать строку ${rowNum}`}
                        onChange={() => handleToggleCheckbox(rowNum)}
                        className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent-default)]"
                      />
                    </td>
                    <td className="border-r border-border-subtle px-2.5 text-right font-mono text-[11px] tabular-nums text-text-muted">
                      {rowNum}
                    </td>

                    {row.getAllCells().map((cell) => {
                      const colDef = dataset.columns.find((c) => c.id === cell.column.id);
                      const rawValue = cell.getValue() as SourceDatasetRow['cells'][string];
                      const display = formatSourceCellDisplay(rawValue, colDef?.detectedType);
                      const isEmpty = isCellValueEmpty(rawValue);

                      return (
                        <td
                          key={cell.id}
                          title={isEmpty ? undefined : display}
                          className={cn(
                            'max-w-[260px] truncate border-r border-border-subtle px-2.5',
                            isEmpty && 'text-text-muted',
                            (colDef?.detectedType === 'number' || colDef?.detectedType === 'date') &&
                              'tabular-nums'
                          )}
                        >
                          {display}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {paddingBottom > 0 && (
                <tr aria-hidden="true" style={{ height: `${paddingBottom}px` }}>
                  <td colSpan={dataset.columns.length + 2} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SourcesMainWorkspace() {
  const loading = useSourcesStore((state) => state.loading);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const openTabs = useSourcesStore((state) => state.openTabs);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const selection = useSourcesStore((state) => state.selection);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const loadingDatasetIds = useSourcesStore((state) => state.loadingDatasetIds);

  const selectTab = useSourcesStore((state) => state.selectTab);
  const closeTab = useSourcesStore((state) => state.closeTab);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const openImportDialog = useSourcesStore((state) => state.openImportDialog);

  const activeTab: OpenSourceTab | null = useMemo(
    () => openTabs.find((t) => t.datasetId === activeTabId) ?? null,
    [openTabs, activeTabId]
  );

  const activeDataset = useMemo(
    () => (activeTab ? datasets.find((d) => d.id === activeTab.datasetId) ?? null : null),
    [activeTab, datasets]
  );

  const activeFile = useMemo(
    () => (activeDataset ? files.find((f) => f.id === activeDataset.fileId) : undefined),
    [activeDataset, files]
  );

  const selectedFile = useMemo(
    () =>
      selection.type === 'file' ? files.find((f) => f.id === selection.fileId) ?? null : null,
    [selection, files]
  );

  const selectedFileDatasets = useMemo(
    () => (selectedFile ? datasets.filter((d) => d.fileId === selectedFile.id) : []),
    [selectedFile, datasets]
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Open datasets tab bar */}
      <div
        role="tablist"
        aria-label="Открытые таблицы источников"
        className="flex h-9 shrink-0 items-center overflow-x-auto border-b border-border-subtle bg-panel-subtle"
      >
        {openTabs.length === 0 ? (
          <div className="px-3.5 text-xs text-text-muted">Нет открытых вкладок</div>
        ) : (
          openTabs.map((tab) => {
            const isActive = tab.datasetId === activeTabId;
            const isMissing = !datasets.some((d) => d.id === tab.datasetId);

            return (
              <div
                key={tab.datasetId}
                role="presentation"
                className={cn(
                  'group flex h-9 max-w-[230px] min-w-[120px] shrink-0 items-center gap-1.5 border-r border-border-subtle px-2.5 transition-colors',
                  isActive
                    ? 'bg-panel text-text-bright shadow-[inset_0_-2px_0_0_var(--accent-default)]'
                    : 'bg-panel-subtle text-text-secondary hover:bg-surface/65 hover:text-text-primary'
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={`${tab.fileName} · ${tab.title}`}
                  onClick={() => selectTab(tab.datasetId)}
                  className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                >
                  {isMissing ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
                  ) : (
                    <Table2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                  <span
                    className={cn(
                      'truncate text-xs font-medium',
                      isMissing && 'line-through text-text-muted'
                    )}
                  >
                    {tab.title}
                  </span>
                </button>

                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Закрыть вкладку ${tab.title}`}
                  icon={<X className="h-3 w-3" />}
                  onClick={() => closeTab(tab.datasetId)}
                  className="h-5 w-5 opacity-70 group-hover:opacity-100"
                />
              </div>
            );
          })
        )}
      </div>

      {/* Main content */}
      {loading ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-text-muted">
          Инициализация источников проекта…
        </div>
      ) : activeTab ? (
        activeDataset ? (
          <DatasetTableView
            dataset={activeDataset}
            file={activeFile}
            rows={rowsCache[activeDataset.id] ?? []}
            isLoadingRows={Boolean(loadingDatasetIds[activeDataset.id])}
          />
        ) : (
          /* Deleted source tab state */
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-md space-y-3">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-text-bright">
                  Источник или лист был удалён
                </h2>
                <p className="text-xs leading-relaxed text-text-secondary">
                  Набор данных «{activeTab.title}» из файла «{activeTab.fileName}» больше не
                  существует в проекте. Закройте вкладку или откройте другой источник в проводнике.
                </p>
              </div>
              <Button variant="primary" size="md" onClick={() => closeTab(activeTab.datasetId)}>
                Закрыть вкладку
              </Button>
            </div>
          </div>
        )
      ) : selectedFile ? (
        /* File selected, no sheet open */
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-border-subtle bg-panel-subtle p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel text-accent">
                {selectedFile.extension === 'csv' ? (
                  <FileText className="h-[18px] w-[18px]" />
                ) : (
                  <FileSpreadsheet className="h-[18px] w-[18px]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-semibold text-text-bright">
                  {selectedFile.name}
                </h2>
                <p className="mt-0.5 text-xs text-text-secondary tabular-nums">
                  {selectedFile.extension.toUpperCase()} · {formatBytes(selectedFile.sizeBytes)} ·{' '}
                  Листов: {selectedFileDatasets.length}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="text-[11px] font-medium text-text-muted uppercase tracking-wide">
                Доступные наборы данных
              </div>
              <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle bg-panel">
                {selectedFileDatasets.map((ds) => (
                  <div
                    key={ds.id}
                    className="flex h-9 items-center justify-between gap-3 px-3"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Table2 className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                      <span className="truncate text-xs font-medium text-text-primary">
                        {ds.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-mono text-[11px] tabular-nums text-text-muted">
                        {ds.rowCount.toLocaleString('ru-RU')} строк · {ds.columnCount} стлб
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openDatasetTab(ds.id)}
                      >
                        Открыть
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : files.length === 0 ? (
        /* Project has no sources yet */
        <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-3">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-secondary">
              <Upload className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-sm font-semibold text-text-bright">
                Проект пока не содержит источников
              </h1>
              <p className="text-xs leading-relaxed text-text-secondary">
                Импортируйте один или несколько локальных реестров (.xlsx, .xls, .csv) или
                перетащите файлы прямо в проводник слева.
              </p>
            </div>
            <Button variant="primary" size="md" onClick={() => openImportDialog(null)}>
              <Upload className="h-4 w-4" />
              <span>Импортировать источники</span>
            </Button>
          </div>
        </div>
      ) : (
        /* Project has sources, none open */
        <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-3">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-secondary">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-sm font-semibold text-text-bright">
                Выберите лист для просмотра
              </h1>
              <p className="text-xs leading-relaxed text-text-secondary">
                Раскройте книгу в проводнике и нажмите на нужный лист или CSV-файл, чтобы открыть
                его в отдельной вкладке.
              </p>
            </div>
            <Button variant="secondary" size="md" onClick={() => openImportDialog(null)}>
              <Upload className="h-4 w-4" />
              <span>Импортировать ещё файлы</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
