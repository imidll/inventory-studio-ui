import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  createColumnHelper,
  rowSelectionFeature,
  tableFeatures,
  useTable,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  Columns3,
  Copy,
  EyeOff,
  FolderOpen,
  KeyRound,
  Minus,
  MoreHorizontal,
  Pencil,
  Save,
  SearchX,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatSourceCellDisplay,
  formatSourceCellForEdit,
  isCellValueEmpty,
  isIsoDateCellValue,
  parseEditedSourceCellValue,
  type OpenSourceTab,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceEditorGroup,
  type SourceFile,
} from '@/entities/source/types';
import {
  buildDatasetDiagnosticsIndex,
  getDatasetRowSeverity,
  inspectDatasetCell,
  type CellIssueSeverity,
  type DatasetDiagnosticsIndex,
} from '@/features/sources/lib/cellDiagnostics';
import {
  matchesTableRow,
  parseSourceSearchQuery,
  removeSearchChip,
} from '@/features/sources/lib/searchParser';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { Popover } from '@/shared/ui/Popover';
import { Select } from '@/shared/ui/Select';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { TabMenu, type TabMenuItem } from '@/features/workspace/TabMenu';
import {
  clearWorkspaceDragData,
  computeDropPlacement,
  getActiveWorkspaceDrag,
  readWorkspaceDragData,
  writeWorkspaceDragData,
  type DropPlacement,
} from '@/features/workspace/workspaceDrag';
import { WorkspaceDropOverlay } from '@/features/workspace/WorkspaceDropOverlay';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

const ROW_HEIGHT_PX = 36;
const CHECKBOX_COL_WIDTH = 40;
const INDEX_COL_WIDTH = 46;
const ACTIONS_COL_WIDTH = 42;
const MIN_COLUMN_WIDTH = 68;
const MAX_AUTO_COLUMN_WIDTH = 520;
const MAX_MANUAL_COLUMN_WIDTH = 720;

const PAGE_SIZE_OPTIONS = [
  { value: '25', label: '25 / стр.' },
  { value: '50', label: '50 / стр.' },
  { value: '100', label: '100 / стр.' },
  { value: '200', label: '200 / стр.' },
];

let measureContext: CanvasRenderingContext2D | null = null;

function measureTextPx(text: string, font: string): number {
  if (!text) return 0;
  if (typeof document === 'undefined') {
    return text.length * 7.8;
  }
  if (!measureContext) {
    const canvas = document.createElement('canvas');
    measureContext = canvas.getContext('2d');
  }
  if (!measureContext) {
    return text.length * 7.8;
  }
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

function getMeasurementFonts(): {
  headerFont: string;
  bodySansFont: string;
  bodyMonoFont: string;
} {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      headerFont: '400 12px Inter, system-ui, -apple-system, sans-serif',
      bodySansFont: '400 12px Inter, system-ui, -apple-system, sans-serif',
      bodyMonoFont: '400 12px ui-monospace, SFMono-Regular, Menlo, monospace',
    };
  }
  const computed = window.getComputedStyle(document.body);
  const sansFamily =
    computed.fontFamily && computed.fontFamily.trim().length > 0
      ? computed.fontFamily
      : 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  return {
    headerFont: `400 12px ${sansFamily}`,
    bodySansFont: `400 12px ${sansFamily}`,
    bodyMonoFont:
      '400 12px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  };
}

function computeAutoColumnWidths(
  dataset: SourceDataset,
  rows: SourceDatasetRow[]
): Record<string, number> {
  const widths: Record<string, number> = {};
  const sampleRows: SourceDatasetRow[] = [];
  if (rows.length <= 2000) {
    sampleRows.push(...rows);
  } else {
    for (let i = 0; i < 400; i += 1) {
      const r = rows[i];
      if (r) sampleRows.push(r);
    }
    const step = (rows.length - 400) / 1600;
    for (let i = 0; i < 1600; i += 1) {
      const r = rows[Math.min(rows.length - 1, Math.floor(400 + i * step))];
      if (r) sampleRows.push(r);
    }
  }

  const { headerFont, bodySansFont, bodyMonoFont } = getMeasurementFonts();

  for (const col of dataset.columns) {
    const isKey = col.id === dataset.keyColumnId;
    const isMono =
      col.detectedType === 'number' ||
      col.detectedType === 'date' ||
      isKey;
    const cellFont = isMono ? bodyMonoFont : bodySansFont;

    // Header chrome: px-2.5 (10) + pr-3 (12) + key icon/gap (16 if key) + sort chevron/gap (18) + buffer (8)
    const headerChromeWidth = 22 + (isKey ? 16 : 0) + 18 + 8;
    let maxWidth = measureTextPx(col.label, headerFont) + headerChromeWidth;

    const seenDisplay = new Set<string>();
    for (const row of sampleRows) {
      const rawValue = row.cells[col.key] ?? null;
      const display = isCellValueEmpty(rawValue)
        ? '(пусто)'
        : formatSourceCellDisplay(rawValue, col.detectedType);
      if (!display || seenDisplay.has(display)) continue;
      seenDisplay.add(display);

      const cellWidth = measureTextPx(display, cellFont) + 28;
      if (cellWidth > maxWidth) {
        maxWidth = cellWidth;
      }
    }

    widths[col.id] = Math.min(
      MAX_AUTO_COLUMN_WIDTH,
      Math.max(84, Math.ceil(maxWidth))
    );
  }

  return widths;
}

const tableFeatureSet = tableFeatures({
  rowSelectionFeature,
});

const columnHelper = createColumnHelper<typeof tableFeatureSet, SourceDatasetRow>();

function parseSortableNumber(val: SourceDatasetRow['cells'][string]): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\s+/g, '').replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseSortableDateMs(val: SourceDatasetRow['cells'][string]): number | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

  if (isIsoDateCellValue(trimmed)) {
    const isoPart = trimmed.slice('__DATE__:'.length);
    const ms = Date.parse(isoPart);
    return Number.isFinite(ms) ? ms : null;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const ms = Date.UTC(year, month, day);
    return Number.isFinite(ms) ? ms : null;
  }

  // DD.MM.YYYY / DD-MM-YYYY / DD.MM.YY / DD-MM-YY
  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    let year = Number(dmyMatch[3]);
    if (dmyMatch[3] && dmyMatch[3].length === 2) {
      year += year >= 70 ? 1900 : 2000;
    }
    const ms = Date.UTC(year, month, day);
    return Number.isFinite(ms) ? ms : null;
  }

  return null;
}

function compareTypedNonEmptyValues(
  a: SourceDatasetRow['cells'][string],
  b: SourceDatasetRow['cells'][string],
  columnType: SourceColumnDef['detectedType']
): number {
  if (columnType === 'number') {
    const numA = parseSortableNumber(a);
    const numB = parseSortableNumber(b);
    if (numA !== null && numB !== null) {
      return numA - numB;
    }
    if (numA !== null) return -1;
    if (numB !== null) return 1;
  }

  if (columnType === 'date') {
    const msA = parseSortableDateMs(a);
    const msB = parseSortableDateMs(b);
    if (msA !== null && msB !== null) {
      return msA - msB;
    }
    if (msA !== null) return -1;
    if (msB !== null) return 1;
  }

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  return String(a).trim().localeCompare(String(b).trim(), 'ru', {
    numeric: true,
    sensitivity: 'base',
  });
}

interface TableCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onToggle: () => void;
}

function TableCheckbox({ checked, indeterminate = false, label, onToggle }: TableCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-label={label}
      aria-checked={indeterminate ? 'mixed' : checked}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'focus-ring inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-[3px] border transition-colors',
        checked || indeterminate
          ? 'border-accent bg-accent text-white'
          : 'border-border-strong bg-transparent hover:border-text-secondary'
      )}
    >
      {indeterminate ? (
        <Minus className="h-2.5 w-2.5 stroke-[2.5]" />
      ) : checked ? (
        <Check className="h-2.5 w-2.5 stroke-[2.5]" />
      ) : null}
    </button>
  );
}

interface DatasetTableViewProps {
  dataset: SourceDataset;
  file: SourceFile | undefined;
  rows: SourceDatasetRow[];
  diagnosticsIndex: DatasetDiagnosticsIndex;
  rowSeverityMap: Map<number, CellIssueSeverity>;
  autoColumnWidths: Record<string, number>;
  hiddenColumnIds: string[];
  isolateIssues: boolean;
  isActiveGroup: boolean;
  onShowAllColumns: () => void;
  onResetIssuesFilter: () => void;
  resetColumnsSeq: number;
}

function DatasetTableView({
  dataset,
  file,
  rows,
  diagnosticsIndex,
  rowSeverityMap,
  autoColumnWidths,
  hiddenColumnIds,
  isolateIssues,
  isActiveGroup,
  onShowAllColumns,
  onResetIssuesFilter,
  resetColumnsSeq,
}: DatasetTableViewProps) {
  const searchQuery = useSourcesStore((state) => state.searchQuery);
  const setSearchQuery = useSourcesStore((state) => state.setSearchQuery);
  const selectedRowNumbers = useSourcesStore((state) => state.selectedRowNumbers);
  const focusedRowNumber = useSourcesStore((state) => state.focusedRowNumber);
  const setSelectedRowNumbers = useSourcesStore((state) => state.setSelectedRowNumbers);
  const setFocusedRow = useSourcesStore((state) => state.setFocusedRow);
  const setFilteredRowNumbers = useSourcesStore((state) => state.setFilteredRowNumbers);
  const navigateFocusedRow = useSourcesStore((state) => state.navigateFocusedRow);
  const updateDatasetCell = useSourcesStore((state) => state.updateDatasetCell);
  const deleteDatasetRows = useSourcesStore((state) => state.deleteDatasetRows);
  const pushFeedback = useSourcesStore((state) => state.pushFeedback);
  const uiScale = useWorkspaceStore((state) => state.uiScale);
  const wordWrap = useWorkspaceStore((state) => state.wordWrap);

  const [sorting, setSorting] = useState<SortingState>([]);
  const [pageSize, setPageSize] = useState<number>(50);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [pageInput, setPageInput] = useState<string>('1');
  const [columnWidthOverrides, setColumnWidthOverrides] = useState<Record<string, number>>({});
  const [editingCell, setEditingCell] = useState<{
    rowNumber: number;
    columnKey: string;
    columnType: SourceColumnDef['detectedType'];
    value: string;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const anchorRowRef = useRef<number | null>(null);
  const cellEditorRef = useRef<HTMLInputElement>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  const parsedSearch = useMemo(() => parseSourceSearchQuery(searchQuery), [searchQuery]);

  // Reset sorting, pagination, column overrides, and editing when switching datasets
  useEffect(() => {
    setSorting([]);
    setPageIndex(0);
    setColumnWidthOverrides({});
    setEditingCell(null);
    anchorRowRef.current = null;
  }, [dataset.id]);

  // Reset manual column widths when triggered from tab menu
  useEffect(() => {
    if (resetColumnsSeq > 0) {
      setColumnWidthOverrides({});
    }
  }, [resetColumnsSeq]);

  // Clean up any active drag-resize listeners on unmount
  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  const hiddenColumnSet = useMemo(() => new Set(hiddenColumnIds), [hiddenColumnIds]);

  const visibleColumns = useMemo(
    () =>
      dataset.columns.filter(
        (col) => col.id === dataset.keyColumnId || !hiddenColumnSet.has(col.id)
      ),
    [dataset.columns, dataset.keyColumnId, hiddenColumnSet]
  );

  const hiddenColumnsCount = dataset.columns.length - visibleColumns.length;

  // Reset to page 0 when search, issue isolation, sorting, or pageSize changes
  useEffect(() => {
    setPageIndex(0);
  }, [searchQuery, isolateIssues, sorting, pageSize]);

  const editingCellKey = editingCell ? `${editingCell.rowNumber}:${editingCell.columnKey}` : null;

  useEffect(() => {
    if (editingCellKey) {
      cellEditorRef.current?.focus();
      cellEditorRef.current?.select();
    }
  }, [editingCellKey]);

  const effectiveColumnWidths = useMemo(() => {
    const result: Record<string, number> = {};
    for (const col of visibleColumns) {
      const baseWidth = columnWidthOverrides[col.id] ?? autoColumnWidths[col.id] ?? 140;
      result[col.id] = Math.round(baseWidth * uiScale);
    }
    return result;
  }, [visibleColumns, columnWidthOverrides, autoColumnWidths, uiScale]);

  const scaledCheckboxColWidth = Math.round(CHECKBOX_COL_WIDTH * uiScale);
  const scaledIndexColWidth = Math.round(INDEX_COL_WIDTH * uiScale);
  const scaledActionsColWidth = Math.round(ACTIONS_COL_WIDTH * uiScale);
  const scaledRowHeight = Math.round(ROW_HEIGHT_PX * uiScale);

  const totalTableWidth = useMemo(() => {
    const dataColsSum = visibleColumns.reduce(
      (sum, col) => sum + (effectiveColumnWidths[col.id] ?? Math.round(140 * uiScale)),
      0
    );
    return scaledCheckboxColWidth + scaledIndexColWidth + dataColsSum + scaledActionsColWidth;
  }, [
    visibleColumns,
    effectiveColumnWidths,
    uiScale,
    scaledCheckboxColWidth,
    scaledIndexColWidth,
    scaledActionsColWidth,
  ]);

  const filteredRows = useMemo(() => {
    let base = rows;
    if (isolateIssues) {
      base = base.filter((row) => rowSeverityMap.has(row.rowNumber));
    }
    if (!parsedSearch.hasActiveConditions) return base;
    return base.filter((row) => matchesTableRow(row, dataset, file, parsedSearch));
  }, [rows, isolateIssues, rowSeverityMap, dataset, file, parsedSearch]);

  const sortedRows = useMemo(() => {
    if (sorting.length === 0) return filteredRows;

    const colById = new Map(dataset.columns.map((c) => [c.id, c]));
    const copy = filteredRows.slice();
    copy.sort((rowA, rowB) => {
      for (const sortEntry of sorting) {
        const col = colById.get(sortEntry.id);
        if (!col) continue;
        const valA = rowA.cells[col.key] ?? null;
        const valB = rowB.cells[col.key] ?? null;
        const aEmpty = isCellValueEmpty(valA);
        const bEmpty = isCellValueEmpty(valB);

        if (aEmpty && bEmpty) continue;
        if (aEmpty) return 1;
        if (bEmpty) return -1;

        const cmp = compareTypedNonEmptyValues(valA, valB, col.detectedType);
        if (cmp !== 0) {
          return sortEntry.desc ? -cmp : cmp;
        }
      }
      return rowA.rowNumber - rowB.rowNumber;
    });
    return copy;
  }, [filteredRows, sorting, dataset.columns]);

  const toggleColumnSorting = useCallback((columnId: string, multiSort: boolean) => {
    setPageIndex(0);
    setSorting((prev) => {
      const existing = prev.find((entry) => entry.id === columnId);
      let nextForColumn: { id: string; desc: boolean } | null;
      if (!existing) {
        nextForColumn = { id: columnId, desc: false };
      } else if (!existing.desc) {
        nextForColumn = { id: columnId, desc: true };
      } else {
        nextForColumn = null;
      }

      if (multiSort) {
        const without = prev.filter((entry) => entry.id !== columnId);
        return nextForColumn ? [...without, nextForColumn] : without;
      }
      return nextForColumn ? [nextForColumn] : [];
    });
  }, []);

  const columns = useMemo(
    () =>
      columnHelper.columns(
        visibleColumns.map((col: SourceColumnDef) =>
          columnHelper.accessor((row) => row.cells[col.key] ?? null, {
            id: col.id,
            header: col.label,
          })
        )
      ),
    [visibleColumns]
  );

  const rowSelectionMap = useMemo<RowSelectionState>(() => {
    const map: RowSelectionState = {};
    for (const num of selectedRowNumbers) {
      map[String(num)] = true;
    }
    return map;
  }, [selectedRowNumbers]);

  const table = useTable(
    {
      features: tableFeatureSet,
      columns,
      data: sortedRows,
      getRowId: (row) => String(row.rowNumber),
      state: {
        rowSelection: rowSelectionMap,
      },
    },
    (state) => ({
      rowSelection: state.rowSelection,
    })
  );

  const displayedRows = table.getCoreRowModel().rows;
  const totalRows = displayedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);

  useEffect(() => {
    if (safePageIndex !== pageIndex) {
      setPageIndex(safePageIndex);
    }
  }, [safePageIndex, pageIndex]);

  useEffect(() => {
    setPageInput(String(safePageIndex + 1));
  }, [safePageIndex]);

  useEffect(() => {
    if (!isActiveGroup) return;
    setFilteredRowNumbers(displayedRows.map((r) => r.original.rowNumber));
  }, [isActiveGroup, displayedRows, setFilteredRowNumbers]);

  const pageStart = safePageIndex * pageSize;
  const pagedRows = useMemo(
    () => displayedRows.slice(pageStart, pageStart + pageSize),
    [displayedRows, pageStart, pageSize]
  );

  const rangeStart = totalRows === 0 ? 0 : pageStart + 1;
  const rangeEnd = Math.min(totalRows, pageStart + pagedRows.length);

  // Sync page when focusedRowNumber jumps outside current page (e.g. Inspector navigation)
  useEffect(() => {
    if (focusedRowNumber === null) return;
    const globalIdx = displayedRows.findIndex((r) => r.original.rowNumber === focusedRowNumber);
    if (globalIdx < 0) return;
    const targetPage = Math.floor(globalIdx / pageSize);
    if (targetPage !== safePageIndex) {
      setPageIndex(targetPage);
    }
  }, [focusedRowNumber, displayedRows, pageSize, safePageIndex]);

  const rowVirtualizer = useVirtualizer({
    count: pagedRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => scaledRowHeight,
    overscan: 6,
    ...(wordWrap
      ? { measureElement: (el: Element) => el.getBoundingClientRect().height }
      : {}),
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, wordWrap, uiScale, effectiveColumnWidths, pageSize, safePageIndex]);

  useEffect(() => {
    if (focusedRowNumber === null) return;
    const idxInPage = pagedRows.findIndex((r) => r.original.rowNumber === focusedRowNumber);
    if (idxInPage >= 0) {
      rowVirtualizer.scrollToIndex(idxInPage, { align: 'auto' });
    }
  }, [focusedRowNumber, pagedRows, rowVirtualizer]);

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalVirtualSize = rowVirtualizer.getTotalSize();
  const paddingTop = virtualItems.length > 0 ? virtualItems[0]?.start ?? 0 : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? Math.max(0, totalVirtualSize - (virtualItems[virtualItems.length - 1]?.end ?? 0))
      : 0;

  const visibleTableRows = virtualItems
    .map((item) => ({
      virtualIndex: item.index,
      row: pagedRows[item.index],
    }))
    .filter(
      (entry): entry is { virtualIndex: number; row: NonNullable<(typeof pagedRows)[number]> } =>
        Boolean(entry.row)
    );

  const selectedSet = useMemo(() => new Set(selectedRowNumbers), [selectedRowNumbers]);
  const pageRowNumbers = useMemo(
    () => pagedRows.map((r) => r.original.rowNumber),
    [pagedRows]
  );
  const selectedOnPageCount = useMemo(
    () => pageRowNumbers.filter((n) => selectedSet.has(n)).length,
    [pageRowNumbers, selectedSet]
  );
  const allPageSelected = pageRowNumbers.length > 0 && selectedOnPageCount === pageRowNumbers.length;
  const somePageSelected = selectedOnPageCount > 0 && selectedOnPageCount < pageRowNumbers.length;

  const toggleSelectAllOrClear = () => {
    if (pageRowNumbers.length === 0) return;
    if (allPageSelected || somePageSelected || selectedRowNumbers.length > 0) {
      anchorRowRef.current = null;
      setSelectedRowNumbers([]);
    } else {
      anchorRowRef.current = pageRowNumbers[0] ?? null;
      setSelectedRowNumbers(pageRowNumbers);
    }
  };

  const toggleRowCheckbox = (rowNumber: number) => {
    if (selectedSet.has(rowNumber)) {
      setSelectedRowNumbers(selectedRowNumbers.filter((n) => n !== rowNumber));
    } else {
      anchorRowRef.current = rowNumber;
      setSelectedRowNumbers([...selectedRowNumbers, rowNumber]);
    }
  };

  const startColumnResize = (
    columnId: string,
    startWidth: number,
    event: ReactMouseEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();
    resizeCleanupRef.current?.();

    const startX = event.clientX;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = (moveEvent.clientX - startX) / uiScale;
      const clamped = Math.min(
        MAX_MANUAL_COLUMN_WIDTH,
        Math.max(MIN_COLUMN_WIDTH, Math.round(startWidth / uiScale + delta))
      );
      setColumnWidthOverrides((prev) => ({
        ...prev,
        [columnId]: clamped,
      }));
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      resizeCleanupRef.current = null;
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', cleanup);
  };

  const resetColumnWidthToAuto = (columnId: string) => {
    setColumnWidthOverrides((prev) => {
      if (!(columnId in prev)) return prev;
      const next = { ...prev };
      delete next[columnId];
      return next;
    });
  };

  const handleRowClick = (rowNumber: number) => {
    if (editingCell && editingCell.rowNumber !== rowNumber) {
      commitCellEdit();
    }
    scrollContainerRef.current?.focus({ preventScroll: true });
    setFocusedRow(rowNumber);
  };

  const commitCellEdit = useCallback(() => {
    if (!editingCell) return;
    const parsed = parseEditedSourceCellValue(editingCell.value, editingCell.columnType);
    updateDatasetCell(dataset.id, editingCell.rowNumber, editingCell.columnKey, parsed);
    setEditingCell(null);
  }, [dataset.id, editingCell, updateDatasetCell]);

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const targetEl = event.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' ||
        targetEl.tagName === 'TEXTAREA' ||
        targetEl.tagName === 'BUTTON')
    ) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      navigateFocusedRow('next');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      navigateFocusedRow('prev');
    } else if (event.key === 'Escape' && selectedRowNumbers.length > 0) {
      event.preventDefault();
      setSelectedRowNumbers([]);
    }
  };

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(safePageIndex + 1));
      return;
    }
    const clamped = Math.max(1, Math.min(totalPages, parsed));
    setPageIndex(clamped - 1);
    setPageInput(String(clamped));
  };

  const handleCopyRow = (row: SourceDatasetRow) => {
    const line = visibleColumns
      .map((col) => formatSourceCellDisplay(row.cells[col.key] ?? null, col.detectedType))
      .join('\t');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(line);
      pushFeedback('info', `Строка #${row.rowNumber} скопирована в буфер обмена`);
    }
  };

  const colCountWithChrome = visibleColumns.length + 3;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Active search conditions bar (only visible when filtering/warnings exist) */}
      {(parsedSearch.hasActiveConditions || parsedSearch.warnings.length > 0) && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-panel-subtle px-3">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
            {parsedSearch.chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSearchQuery(removeSearchChip(searchQuery, chip))}
                className="focus-ring inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-[4px] border border-border-default bg-panel px-1.5 font-mono text-[0.6875rem] text-text-primary hover:border-border-strong"
                title="Удалить условие"
              >
                <span>{chip.label}</span>
                <X className="h-2.5 w-2.5 text-text-muted" />
              </button>
            ))}
            {parsedSearch.warnings.length > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] text-[var(--status-warning-text)]">
                <AlertTriangle className="h-3 w-3" />
                <span>{parsedSearch.warnings[0]}</span>
              </span>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[0.6875rem]"
            onClick={() => setSearchQuery('')}
          >
            Сбросить
          </Button>
        </div>
      )}

      {/* Table body / empty state (keeps header & key column visible when rows are hidden) */}
      {rows.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
            <SearchX className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="mt-3 text-xs text-text-primary">
            В этом наборе данных нет строк
          </div>
        </div>
      ) : (
        <>
          <div
            ref={scrollContainerRef}
            tabIndex={0}
            onKeyDown={handleGridKeyDown}
            data-testid="sources-data-grid-scroll"
            className="focus-ring min-h-0 min-w-0 flex-1 overflow-auto bg-panel outline-none"
          >
            <table
              style={{ width: `${totalTableWidth}px` }}
              className="min-w-full table-fixed border-separate border-spacing-0 text-xs"
            >
              <colgroup>
                <col style={{ width: `${scaledCheckboxColWidth}px` }} />
                <col style={{ width: `${scaledIndexColWidth}px` }} />
                {visibleColumns.map((col) => (
                  <col
                    key={col.id}
                    style={{ width: `${effectiveColumnWidths[col.id] ?? Math.round(140 * uiScale)}px` }}
                  />
                ))}
                <col style={{ minWidth: `${scaledActionsColWidth}px` }} />
              </colgroup>

              <thead className="sticky top-0 z-10 bg-panel-subtle shadow-[0_1px_0_0_var(--border-subtle)]">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className={wordWrap ? 'min-h-8' : 'h-8'}>
                    <th className="p-0 text-center">
                      <div className="flex h-8 w-full items-center justify-center">
                        <TableCheckbox
                          checked={allPageSelected}
                          indeterminate={somePageSelected}
                          label={
                            allPageSelected || somePageSelected
                              ? 'Снять выделение со всех строк'
                              : 'Выбрать все строки на странице'
                          }
                          onToggle={toggleSelectAllOrClear}
                        />
                      </div>
                    </th>
                    <th className="px-2 text-right font-mono text-[0.6875rem] font-normal text-text-muted">
                      #
                    </th>
                    {headerGroup.headers.map((header) => {
                      const colDef = dataset.columns.find((c) => c.id === header.column.id);
                      const isNumeric = colDef?.detectedType === 'number';
                      const isKey = colDef?.id === dataset.keyColumnId;
                      const sortEntry = sorting.find((entry) => entry.id === header.column.id);
                      const sortDir = sortEntry ? (sortEntry.desc ? 'desc' : 'asc') : false;
                      const colWidth = colDef
                        ? (effectiveColumnWidths[colDef.id] ?? Math.round(140 * uiScale))
                        : Math.round(140 * uiScale);

                      return (
                        <th
                          key={header.id}
                          className={cn(
                            'relative px-0 font-normal',
                            isNumeric ? 'text-right' : 'text-left',
                            sortDir ? 'text-text-primary' : 'text-text-muted'
                          )}
                        >
                          <button
                            type="button"
                            onClick={(e) => toggleColumnSorting(header.column.id, e.shiftKey)}
                            title={
                              colDef?.originalHeader && colDef.originalHeader !== colDef.label
                                ? `${colDef.label} (исходно: ${colDef.originalHeader})`
                                : colDef?.label
                            }
                            className={cn(
                              'flex w-full cursor-pointer items-center gap-1 px-2.5 pr-3 outline-none hover:bg-surface/60 hover:text-text-primary focus-visible:bg-surface/75',
                              wordWrap ? 'min-h-8 py-1.5' : 'h-8',
                              isNumeric ? 'justify-end text-right' : 'justify-start text-left'
                            )}
                          >
                            {isKey && (
                              <KeyRound
                                aria-label="Ключевой столбец"
                                className="h-3 w-3 shrink-0 text-accent"
                              />
                            )}
                            <span
                              className={
                                wordWrap
                                  ? 'min-w-0 whitespace-normal break-words leading-tight'
                                  : 'truncate'
                              }
                            >
                              <table.FlexRender header={header} />
                            </span>
                            {sortDir === 'asc' && (
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-accent" />
                            )}
                            {sortDir === 'desc' && (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-accent" />
                            )}
                          </button>

                          {colDef && (
                            <div
                              role="separator"
                              aria-orientation="vertical"
                              aria-label={`Изменить ширину столбца ${colDef.label}`}
                              title="Потяните для изменения ширины · Двойной клик — автоширина"
                              onClick={(e) => e.stopPropagation()}
                              onMouseDown={(e) => startColumnResize(colDef.id, colWidth, e)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                resetColumnWidthToAuto(colDef.id);
                              }}
                              className="group/resizer absolute top-1 right-0 bottom-1 flex w-2 cursor-col-resize items-center justify-center select-none"
                            >
                              <span className="h-full w-px bg-transparent group-hover/resizer:bg-accent" />
                            </div>
                          )}
                        </th>
                      );
                    })}
                    <th className="px-2 text-right" aria-label="Действия" />
                  </tr>
                ))}
              </thead>

              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={colCountWithChrome} className="px-6 py-12 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center">
                        <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                          <SearchX className="h-[1.125rem] w-[1.125rem]" />
                        </div>
                        <div className="mt-3 text-xs text-text-primary">
                          {isolateIssues && !parsedSearch.hasActiveConditions
                            ? 'Ошибок и предупреждений не найдено'
                            : 'По текущему фильтру ничего не найдено'}
                        </div>
                        {(parsedSearch.hasActiveConditions || isolateIssues) && (
                          <div className="mt-3 flex items-center gap-2">
                            {isolateIssues && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={onResetIssuesFilter}
                              >
                                Показать все
                              </Button>
                            )}
                            {parsedSearch.hasActiveConditions && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setSearchQuery('')}
                              >
                                Сбросить поиск
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  <>
                    {paddingTop > 0 && (
                      <tr aria-hidden="true" style={{ height: `${paddingTop}px` }}>
                        <td colSpan={colCountWithChrome} />
                      </tr>
                    )}

                    {visibleTableRows.map(({ virtualIndex, row }) => {
                      const rowNum = row.original.rowNumber;
                      const isSelected = selectedSet.has(rowNum);
                      const isFocused = focusedRowNumber === rowNum;
                      const rowSeverity = rowSeverityMap.get(rowNum) ?? null;

                      return (
                        <tr
                          key={row.id}
                          data-index={virtualIndex}
                          ref={wordWrap ? rowVirtualizer.measureElement : undefined}
                          data-selected={isSelected || undefined}
                          onClick={() => handleRowClick(rowNum)}
                          className={cn(
                            'group/row cursor-pointer [&>td]:border-b [&>td]:border-border-subtle',
                            wordWrap ? 'min-h-9' : 'h-9',
                            isFocused
                              ? 'bg-surface text-text-primary'
                              : isSelected
                                ? 'bg-surface/65 text-text-primary'
                                : 'text-text-secondary hover:bg-surface/45 hover:text-text-primary'
                          )}
                        >
                          <td
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              'relative p-0 text-center align-middle',
                              wordWrap && 'py-1.5'
                            )}
                          >
                            {rowSeverity && (
                              <span
                                aria-hidden="true"
                                title={
                                  rowSeverity === 'danger'
                                    ? 'В строке есть ошибки'
                                    : 'В строке есть предупреждения'
                                }
                                className={cn(
                                  'pointer-events-none absolute top-1 bottom-1 left-0 w-[3px] rounded-r-[2px]',
                                  rowSeverity === 'danger'
                                    ? 'bg-[var(--status-danger-dot)]'
                                    : 'bg-[var(--status-warning-dot)]'
                                )}
                              />
                            )}
                            <div className="flex w-full items-center justify-center">
                              <TableCheckbox
                                checked={isSelected}
                                label={`Выбрать строку ${rowNum}`}
                                onToggle={() => toggleRowCheckbox(rowNum)}
                              />
                            </div>
                          </td>

                          <td
                            className={cn(
                              'px-2 text-right font-mono text-[0.6875rem] tabular-nums text-text-muted align-middle',
                              wordWrap && 'py-1.5'
                            )}
                          >
                            {rowNum}
                          </td>

                      {row.getAllCells().map((cell) => {
                        const colDef = dataset.columns.find((c) => c.id === cell.column.id);
                        const isNumeric = colDef?.detectedType === 'number';
                        const isDate = colDef?.detectedType === 'date';
                        const isKey = colDef?.id === dataset.keyColumnId;
                        const rawValue = cell.getValue() as SourceDatasetRow['cells'][string];
                        const display = formatSourceCellDisplay(rawValue, colDef?.detectedType);
                        const isEmpty = isCellValueEmpty(rawValue);

                        const issue = colDef
                          ? inspectDatasetCell(colDef, rawValue, dataset, diagnosticsIndex)
                          : null;

                        const isEditingThisCell =
                          editingCell?.rowNumber === rowNum &&
                          editingCell?.columnKey === (colDef?.key ?? '');

                        const cellText =
                          isEmpty && issue?.code === 'missing' ? '(пусто)' : display;

                        const cellTitle = issue
                          ? isEmpty
                            ? issue.label
                            : `${issue.label}: ${display}`
                          : isEmpty
                            ? undefined
                            : display;

                        return (
                          <td
                            key={cell.id}
                            title={cellTitle}
                            onDoubleClick={(e) => {
                              if (!colDef) return;
                              e.stopPropagation();
                              setEditingCell({
                                rowNumber: rowNum,
                                columnKey: colDef.key,
                                columnType: colDef.detectedType,
                                value: formatSourceCellForEdit(rawValue),
                              });
                            }}
                            className={cn(
                              'px-2.5 align-middle',
                              wordWrap
                                ? 'py-1.5 whitespace-normal break-words leading-snug'
                                : 'truncate',
                              isNumeric && 'text-right font-mono tabular-nums',
                              (isDate || isKey) && 'font-mono tabular-nums',
                              isEmpty && !issue && 'text-text-muted',
                              issue?.severity === 'danger' &&
                                'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]',
                              issue?.severity === 'warning' &&
                                'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                            )}
                          >
                            {isEditingThisCell ? (
                              <input
                                ref={cellEditorRef}
                                data-cell-editor="true"
                                type="text"
                                value={editingCell.value}
                                onChange={(e) =>
                                  setEditingCell((prev) =>
                                    prev ? { ...prev, value: e.target.value } : null
                                  )
                                }
                                onClick={(e) => e.stopPropagation()}
                                onBlur={commitCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitCellEdit();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                className={cn(
                                  'h-6 w-full rounded-[var(--radius-xs)] border border-accent bg-panel px-1.5 text-xs text-text-primary outline-none',
                                  isNumeric && 'text-right font-mono tabular-nums'
                                )}
                              />
                            ) : (
                              cellText
                            )}
                          </td>
                        );
                      })}

                      <td
                        onClick={(e) => e.stopPropagation()}
                        className={cn('px-2 text-right align-middle', wordWrap && 'py-1.5')}
                      >
                        <Menu
                          align="end"
                          trigger={
                            <button
                              type="button"
                              aria-label={`Действия со строкой ${rowNum}`}
                              className="focus-ring inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted opacity-65 hover:bg-surface-hover hover:text-text-primary group-hover/row:opacity-100"
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </button>
                          }
                        >
                          <MenuItem
                            icon={<Table2 className="h-3.5 w-3.5" />}
                            onClick={() => setFocusedRow(rowNum)}
                          >
                            Открыть в инспекторе
                          </MenuItem>
                          {(visibleColumns[0] ?? dataset.columns[0]) && (
                            <MenuItem
                              icon={<Pencil className="h-3.5 w-3.5" />}
                              onClick={() => {
                                const firstCol = visibleColumns[0] ?? dataset.columns[0];
                                if (!firstCol) return;
                                setEditingCell({
                                  rowNumber: rowNum,
                                  columnKey: firstCol.key,
                                  columnType: firstCol.detectedType,
                                  value: formatSourceCellForEdit(
                                    row.original.cells[firstCol.key] ?? null
                                  ),
                                });
                              }}
                            >
                              Редактировать ячейку
                            </MenuItem>
                          )}
                          <MenuItem
                            icon={<Copy className="h-3.5 w-3.5" />}
                            onClick={() => handleCopyRow(row.original)}
                          >
                            Копировать строку
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem
                            destructive
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => deleteDatasetRows(dataset.id, [rowNum])}
                          >
                            Удалить строку
                          </MenuItem>
                        </Menu>
                      </td>
                    </tr>
                      );
                    })}

                    {paddingBottom > 0 && (
                      <tr aria-hidden="true" style={{ height: `${paddingBottom}px` }}>
                        <td colSpan={colCountWithChrome} />
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>

          {/* Paginated Table Footer */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-border-subtle bg-panel-subtle px-3">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto whitespace-nowrap text-[0.6875rem] text-text-muted">
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                {rangeStart}–{rangeEnd} из {totalRows.toLocaleString('ru-RU')}
              </span>
              <Select
                compact
                ariaLabel="Строк на странице"
                value={String(pageSize)}
                onValueChange={(val) => {
                  const next = Number.parseInt(val, 10);
                  if (Number.isFinite(next) && next > 0) {
                    setPageSize(next);
                  }
                }}
                options={PAGE_SIZE_OPTIONS}
                className="h-6 rounded-[var(--radius-sm)] border border-border-default bg-panel px-2 text-[0.6875rem] text-text-primary shadow-none hover:border-border-strong hover:bg-surface/50"
              />
              {isolateIssues ? (
                <button
                  type="button"
                  onClick={onResetIssuesFilter}
                  className="focus-ring inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] px-1.5 text-[0.6875rem] text-[var(--status-warning-text)] hover:bg-surface"
                  title="Показать все строки и столбцы"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>Только проблемы</span>
                  <X className="h-2.5 w-2.5 shrink-0 opacity-75" />
                </button>
              ) : (
                hiddenColumnsCount > 0 && (
                  <button
                    type="button"
                    onClick={onShowAllColumns}
                    className="focus-ring inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] px-1.5 text-[0.6875rem] text-text-secondary hover:bg-surface hover:text-text-primary"
                    title="Показать все скрытые столбцы"
                  >
                    <EyeOff className="h-3 w-3 shrink-0 text-text-muted" />
                    <span>скрыто столбцов: {hiddenColumnsCount}</span>
                  </button>
                )
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[0.6875rem] text-text-muted">
              <IconButton
                size="xs"
                variant="ghost"
                disabled={safePageIndex <= 0}
                label="Первая страница"
                icon={<ChevronsLeft className="h-3.5 w-3.5" />}
                onClick={() => setPageIndex(0)}
              />
              <IconButton
                size="xs"
                variant="ghost"
                disabled={safePageIndex <= 0}
                label="Предыдущая страница"
                icon={<ChevronLeft className="h-3.5 w-3.5" />}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              />
              <div className="flex shrink-0 items-center gap-1 px-0.5">
                <span className="shrink-0 whitespace-nowrap text-[0.6875rem] text-text-muted">Стр.</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Номер страницы"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={commitPageInput}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitPageInput();
                    } else if (e.key === 'Escape') {
                      setPageInput(String(safePageIndex + 1));
                    }
                  }}
                  className={cn(
                    'focus-ring h-6 shrink-0 rounded-[var(--radius-xs)] border border-border-default bg-panel px-1 text-center font-mono text-[0.6875rem] tabular-nums text-text-primary',
                    totalPages >= 1000 ? 'w-11' : totalPages >= 100 ? 'w-9' : 'w-7'
                  )}
                />
                <span className="shrink-0 whitespace-nowrap text-[0.6875rem] tabular-nums text-text-muted">
                  из {totalPages.toLocaleString('ru-RU')}
                </span>
              </div>
              <IconButton
                size="xs"
                variant="ghost"
                disabled={safePageIndex >= totalPages - 1}
                label="Следующая страница"
                icon={<ChevronRight className="h-3.5 w-3.5" />}
                onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              />
              <IconButton
                size="xs"
                variant="ghost"
                disabled={safePageIndex >= totalPages - 1}
                label="Последняя страница"
                icon={<ChevronsRight className="h-3.5 w-3.5" />}
                onClick={() => setPageIndex(totalPages - 1)}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface ColumnVisibilityPopoverProps {
  dataset: SourceDataset;
  hiddenColumnIds: string[];
  columnSeverityMap: Map<string, CellIssueSeverity>;
  onSetColumnHidden: (columnId: string, hidden: boolean) => void;
  onShowAllColumns: () => void;
}

function ColumnVisibilityPopover({
  dataset,
  hiddenColumnIds,
  columnSeverityMap,
  onSetColumnHidden,
  onShowAllColumns,
}: ColumnVisibilityPopoverProps) {
  const [query, setQuery] = useState('');

  const hiddenSet = useMemo(() => new Set(hiddenColumnIds), [hiddenColumnIds]);

  const effectiveHiddenCount = useMemo(
    () =>
      dataset.columns.filter(
        (col) => col.id !== dataset.keyColumnId && hiddenSet.has(col.id)
      ).length,
    [dataset.columns, dataset.keyColumnId, hiddenSet]
  );

  const visibleCount = Math.max(0, dataset.columns.length - effectiveHiddenCount);

  const matchingColumns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dataset.columns;
    return dataset.columns.filter((col) => col.label.toLowerCase().includes(q));
  }, [dataset.columns, query]);

  return (
    <Popover
      align="end"
      popupClassName="w-56 p-1.5"
      trigger={
        <IconButton
          size="xs"
          variant="ghost"
          active={effectiveHiddenCount > 0}
          tooltipSide="bottom"
          label={
            effectiveHiddenCount > 0
              ? `Видимость столбцов (скрыто: ${effectiveHiddenCount})`
              : 'Видимость столбцов'
          }
          className={cn(
            'rounded-[var(--radius-sm)]',
            effectiveHiddenCount === 0 && 'text-text-muted hover:text-text-primary'
          )}
          icon={<EyeOff className="h-3.5 w-3.5" />}
        />
      }
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 px-1.5 py-0.5 text-[0.6875rem] text-text-muted">
          <span className="tabular-nums">
            Столбцы · {visibleCount}/{dataset.columns.length}
          </span>
          {effectiveHiddenCount > 0 && (
            <button
              type="button"
              onClick={onShowAllColumns}
              className="focus-ring cursor-pointer rounded-[var(--radius-xs)] px-1 py-0.5 text-[0.6875rem] text-accent transition-colors hover:bg-surface"
            >
              Показать все
            </button>
          )}
        </div>

        {dataset.columns.length > 10 && (
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фильтр столбцов…"
            aria-label="Поиск столбца для скрытия или показа"
            className="focus-ring h-6.5 w-full rounded-[var(--radius-sm)] border border-border-default bg-panel px-2 text-xs text-text-primary placeholder:text-text-muted"
          />
        )}

        <div className="max-h-60 space-y-0.5 overflow-y-auto">
          {matchingColumns.length === 0 ? (
            <div className="px-2 py-3 text-center text-[0.6875rem] text-text-muted">
              Столбцы не найдены
            </div>
          ) : (
            matchingColumns.map((col) => {
              const isKey = col.id === dataset.keyColumnId;
              const isHidden = !isKey && hiddenSet.has(col.id);
              const severity = columnSeverityMap.get(col.id) ?? null;

              if (isKey) {
                return (
                  <div
                    key={col.id}
                    title={`${col.label} — ключевой столбец всегда отображается`}
                    className="flex h-7 items-center justify-between gap-2 rounded-[var(--radius-sm)] px-1.5 text-xs text-text-primary"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <KeyRound className="h-3 w-3 shrink-0 text-accent" />
                      <span className="truncate">{col.label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {severity && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            severity === 'danger'
                              ? 'bg-[var(--status-danger-dot)]'
                              : 'bg-[var(--status-warning-dot)]'
                          )}
                        />
                      )}
                      <span className="text-[0.625rem] text-text-muted">ключ</span>
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={col.id}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={!isHidden}
                  onClick={() => onSetColumnHidden(col.id, !isHidden)}
                  title={col.label}
                className={cn(
                  'focus-ring flex h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-1.5 text-left text-xs hover:bg-surface',
                  isHidden ? 'text-text-muted' : 'text-text-primary'
                )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {!isHidden && <Check className="h-3 w-3 text-text-secondary" />}
                    </span>
                    <span className="truncate">{col.label}</span>
                  </span>
                  {severity && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        severity === 'danger'
                          ? 'bg-[var(--status-danger-dot)]'
                          : 'bg-[var(--status-warning-dot)]'
                      )}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </Popover>
  );
}

interface PreparedDatasetPayload {
  datasetId: string;
  rowsRef: SourceDatasetRow[];
  diagnosticsIndex: DatasetDiagnosticsIndex;
  rowSeverityMap: Map<number, CellIssueSeverity>;
  columnSeverityMap: Map<string, CellIssueSeverity>;
  autoColumnWidths: Record<string, number>;
}

interface PrepProgressState {
  datasetId: string;
  percent: number;
  processedRows: number;
  totalRows: number;
  phase: 'fetching' | 'indexing';
}

const PREPARATION_CHUNK_SIZE = 1200;
const EMPTY_DIAGNOSTICS_INDEX: DatasetDiagnosticsIndex = {
  duplicateKeyValues: new Set<string>(),
  nonEmptyFractionByKey: {},
};
const EMPTY_ROW_SEVERITY_MAP = new Map<number, CellIssueSeverity>();
const EMPTY_COLUMN_SEVERITY_MAP = new Map<string, CellIssueSeverity>();
const EMPTY_AUTO_WIDTHS: Record<string, number> = {};

const GROUP_SPLITTER_SIZE = 8;

interface SourceEditorPaneProps {
  group: SourceEditorGroup;
  isActiveGroup: boolean;
  canSplitSide: boolean;
  flexWeight?: number;
}

function SourceEditorPane({
  group,
  isActiveGroup,
  canSplitSide,
  flexWeight,
}: SourceEditorPaneProps) {
  const loading = useSourcesStore((state) => state.loading);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const loadingDatasetIds = useSourcesStore((state) => state.loadingDatasetIds);
  const dirtyDatasetIds = useSourcesStore((state) => state.dirtyDatasetIds);
  const hiddenColumnIdsByDataset = useSourcesStore((state) => state.hiddenColumnIdsByDataset);
  const isolateIssuesByDataset = useSourcesStore((state) => state.isolateIssuesByDataset);

  const setActiveGroup = useSourcesStore((state) => state.setActiveGroup);
  const selectTabInGroup = useSourcesStore((state) => state.selectTabInGroup);
  const closeTabInGroup = useSourcesStore((state) => state.closeTabInGroup);
  const closeOtherTabsInGroup = useSourcesStore((state) => state.closeOtherTabsInGroup);
  const dropDatasetsToGroup = useSourcesStore((state) => state.dropDatasetsToGroup);
  const setColumnHidden = useSourcesStore((state) => state.setColumnHidden);
  const showAllDatasetColumns = useSourcesStore((state) => state.showAllDatasetColumns);
  const setDatasetIssuesIsolated = useSourcesStore((state) => state.setDatasetIssuesIsolated);
  const saveDatasetChanges = useSourcesStore((state) => state.saveDatasetChanges);
  const requestNativeFilePicker = useSourcesStore((state) => state.requestNativeFilePicker);

  const [resetColumnsSeq, setResetColumnsSeq] = useState(0);
  const [asyncPrepared, setAsyncPrepared] = useState<PreparedDatasetPayload | null>(null);
  const [prepProgress, setPrepProgress] = useState<PrepProgressState | null>(null);
  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null);
  const [loadbarVisibility, setLoadbarVisibility] = useState<{
    key: string;
    delayed: boolean;
    primary: boolean;
  }>({ key: '', delayed: false, primary: false });

  const openTabs = group.tabs;
  const activeTabId = group.activeTabId;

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

  const cachedRowsForActive = activeDataset ? rowsCache[activeDataset.id] : undefined;
  const activeRows = useMemo(() => cachedRowsForActive ?? [], [cachedRowsForActive]);
  const isFetchingActiveRows = Boolean(activeDataset && loadingDatasetIds[activeDataset.id]);

  // Synchronous fast path for small sheets (<= 350 rows) so they never flash a loadbar
  const syncPrepared = useMemo<PreparedDatasetPayload | null>(() => {
    if (!activeDataset || !cachedRowsForActive || isFetchingActiveRows) return null;
    if (cachedRowsForActive.length > 350) return null;
    const diagnosticsIndex = buildDatasetDiagnosticsIndex(activeDataset, cachedRowsForActive);
    const rowSeverityMap = new Map<number, CellIssueSeverity>();
    const columnSeverityMap = new Map<string, CellIssueSeverity>();
    for (const row of cachedRowsForActive) {
      const severity = getDatasetRowSeverity(
        activeDataset,
        row,
        diagnosticsIndex,
        columnSeverityMap
      );
      if (severity) {
        rowSeverityMap.set(row.rowNumber, severity);
      }
    }
    return {
      datasetId: activeDataset.id,
      rowsRef: cachedRowsForActive,
      diagnosticsIndex,
      rowSeverityMap,
      columnSeverityMap,
      autoColumnWidths: computeAutoColumnWidths(activeDataset, cachedRowsForActive),
    };
  }, [activeDataset, cachedRowsForActive, isFetchingActiveRows]);

  const activePrepared =
    syncPrepared ??
    (activeDataset && asyncPrepared?.datasetId === activeDataset.id ? asyncPrepared : null);

  const isLoadingOrPreparing = Boolean(
    activeDataset && (isFetchingActiveRows || (!activePrepared && cachedRowsForActive !== undefined))
  );

  // Two-stage loadbar timers: short-delay top hairline (60ms) + primary progress bar (160ms)
  useEffect(() => {
    if (!activeDataset || !isLoadingOrPreparing) return;
    const targetKey = activeDataset.id;
    const shortTimer = window.setTimeout(() => {
      setLoadbarVisibility((prev) =>
        prev.key === targetKey
          ? { ...prev, delayed: true }
          : { key: targetKey, delayed: true, primary: false }
      );
    }, 60);
    const primaryTimer = window.setTimeout(() => {
      setLoadbarVisibility({ key: targetKey, delayed: true, primary: true });
    }, 160);
    return () => {
      window.clearTimeout(shortTimer);
      window.clearTimeout(primaryTimer);
    };
  }, [activeDataset, isLoadingOrPreparing]);

  const delayedBarVisible = Boolean(
    activeDataset &&
      isLoadingOrPreparing &&
      loadbarVisibility.key === activeDataset.id &&
      loadbarVisibility.delayed
  );
  const primaryBarVisible = Boolean(
    activeDataset &&
      isLoadingOrPreparing &&
      loadbarVisibility.key === activeDataset.id &&
      loadbarVisibility.primary
  );

  // Chunked non-blocking indexing & diagnostics preparation for large datasets (> 350 rows)
  useEffect(() => {
    if (
      !activeDataset ||
      !cachedRowsForActive ||
      isFetchingActiveRows ||
      cachedRowsForActive.length <= 350
    ) {
      return;
    }

    const dataset = activeDataset;
    const rowsForDataset = cachedRowsForActive;
    if (asyncPrepared?.datasetId === dataset.id && asyncPrepared.rowsRef === rowsForDataset) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    const total = rowsForDataset.length;

    const yieldToBrowser = (fn: () => void) => {
      timerId = window.setTimeout(fn, 0);
    };

    yieldToBrowser(() => {
      if (cancelled) return;
      setPrepProgress({
        datasetId: dataset.id,
        percent: 25,
        processedRows: 0,
        totalRows: total,
        phase: 'indexing',
      });

      const diagnosticsIndex = buildDatasetDiagnosticsIndex(dataset, rowsForDataset);
      const autoColumnWidths =
        asyncPrepared?.datasetId === dataset.id
          ? asyncPrepared.autoColumnWidths
          : computeAutoColumnWidths(dataset, rowsForDataset);
      const rowSeverityMap = new Map<number, CellIssueSeverity>();
      const columnSeverityMap = new Map<string, CellIssueSeverity>();
      let cursor = 0;

      const processChunk = () => {
        if (cancelled) return;
        const limit = Math.min(total, cursor + PREPARATION_CHUNK_SIZE);
        for (let i = cursor; i < limit; i += 1) {
          const row = rowsForDataset[i];
          if (!row) continue;
          const severity = getDatasetRowSeverity(
            dataset,
            row,
            diagnosticsIndex,
            columnSeverityMap
          );
          if (severity) {
            rowSeverityMap.set(row.rowNumber, severity);
          }
        }
        cursor = limit;
        const percent = Math.min(98, 35 + Math.round((cursor / Math.max(1, total)) * 63));
        setPrepProgress({
          datasetId: dataset.id,
          percent,
          processedRows: cursor,
          totalRows: total,
          phase: 'indexing',
        });

        if (cursor < total) {
          yieldToBrowser(processChunk);
        } else {
          setAsyncPrepared({
            datasetId: dataset.id,
            rowsRef: rowsForDataset,
            diagnosticsIndex,
            rowSeverityMap,
            columnSeverityMap,
            autoColumnWidths,
          });
          setPrepProgress(null);
        }
      };

      yieldToBrowser(processChunk);
    });

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [activeDataset, cachedRowsForActive, isFetchingActiveRows, asyncPrepared]);

  const diagnosticsIndex = activePrepared?.diagnosticsIndex ?? EMPTY_DIAGNOSTICS_INDEX;
  const rowSeverityMap = activePrepared?.rowSeverityMap ?? EMPTY_ROW_SEVERITY_MAP;
  const columnSeverityMap = activePrepared?.columnSeverityMap ?? EMPTY_COLUMN_SEVERITY_MAP;
  const autoColumnWidths = activePrepared?.autoColumnWidths ?? EMPTY_AUTO_WIDTHS;

  const hiddenColumnIds = useMemo(
    () => (activeDataset ? hiddenColumnIdsByDataset[activeDataset.id] ?? [] : []),
    [activeDataset, hiddenColumnIdsByDataset]
  );

  const issueColumnsCount = columnSeverityMap.size;
  const issueRowsCount = rowSeverityMap.size;

  const nonIssueColumnIds = useMemo(() => {
    if (!activeDataset || !activePrepared) return [];
    return activeDataset.columns
      .filter((col) => col.id !== activeDataset.keyColumnId && !columnSeverityMap.has(col.id))
      .map((col) => col.id);
  }, [activeDataset, activePrepared, columnSeverityMap]);

  const isIssuesIsolated = Boolean(activeDataset && isolateIssuesByDataset[activeDataset.id]);

  const handleToggleIsolateIssues = useCallback(() => {
    if (!activeDataset || !activePrepared) return;
    if (isIssuesIsolated) {
      setDatasetIssuesIsolated(activeDataset.id, false);
      return;
    }
    setDatasetIssuesIsolated(activeDataset.id, true, nonIssueColumnIds);
  }, [
    activeDataset,
    activePrepared,
    isIssuesIsolated,
    nonIssueColumnIds,
    setDatasetIssuesIsolated,
  ]);

  const isActiveDirty = Boolean(activeDataset && dirtyDatasetIds[activeDataset.id]);

  const tabItems = useMemo<TabMenuItem[]>(
    () =>
      openTabs.map((tab) => {
        const isMissing = !datasets.some((d) => d.id === tab.datasetId);
        const isDirty = Boolean(dirtyDatasetIds[tab.datasetId]);
        return {
          id: tab.datasetId,
          title: tab.title,
          tooltip: `${tab.fileName} · ${tab.title}${isDirty ? ' (есть несохранённые изменения — Ctrl + S)' : ''}`,
          isActive: tab.datasetId === activeTabId,
          isDirty,
          isMissing,
          icon: isMissing ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
          ) : (
            <Table2 className="h-3.5 w-3.5 shrink-0 text-accent" />
          ),
        };
      }),
    [openTabs, datasets, dirtyDatasetIds, activeTabId]
  );

  const activeProgressPercent =
    prepProgress && activeDataset && prepProgress.datasetId === activeDataset.id
      ? prepProgress.percent
      : 18;

  const tabActions =
    openTabs.length > 0 && (activeDataset || (activeTab && openTabs.length > 1)) ? (
      <>
        {activeDataset && (
          <>
            <ColumnVisibilityPopover
              dataset={activeDataset}
              hiddenColumnIds={hiddenColumnIds}
              columnSeverityMap={columnSeverityMap}
              onSetColumnHidden={(columnId, hidden) =>
                setColumnHidden(activeDataset.id, columnId, hidden)
              }
              onShowAllColumns={() => showAllDatasetColumns(activeDataset.id)}
            />

            <IconButton
              size="xs"
              variant="ghost"
              active={isIssuesIsolated}
              disabled={isLoadingOrPreparing}
              label={
                isIssuesIsolated
                  ? 'Показать все строки и столбцы'
                  : issueRowsCount > 0
                    ? `Только проблемы (строк: ${issueRowsCount}, стлб: ${issueColumnsCount})`
                    : 'Показать только строки и столбцы с проблемами'
              }
              aria-pressed={isIssuesIsolated}
              tooltipSide="bottom"
              onClick={handleToggleIsolateIssues}
              className={cn(
                'rounded-[var(--radius-sm)]',
                !isIssuesIsolated && 'text-text-muted hover:text-text-primary'
              )}
              icon={<AlertTriangle className="h-3.5 w-3.5" />}
            />

            <IconButton
              size="xs"
              variant="ghost"
              disabled={!isActiveDirty}
              tooltipSide="bottom"
              label={
                isActiveDirty
                  ? 'Сохранить изменения (Ctrl + S)'
                  : 'Нет несохранённых изменений'
              }
              onClick={() => void saveDatasetChanges(activeDataset.id)}
              className="rounded-[var(--radius-sm)] text-text-muted hover:text-text-primary"
              icon={<Save className="h-3.5 w-3.5" />}
            />
          </>
        )}

        {(activeDataset || (activeTab && openTabs.length > 1)) && (
          <Menu
            align="end"
            sideOffset={4}
            className="min-w-44 p-0.5"
            trigger={
              <button
                type="button"
                title="Действия со вкладками"
                aria-label="Действия со вкладками"
                className="focus-ring inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            }
          >
            {activeDataset && (
              <MenuItem
                icon={<Columns3 className="h-3.5 w-3.5" />}
                onClick={() => setResetColumnsSeq((s) => s + 1)}
              >
                Автоширина столбцов
              </MenuItem>
            )}
            {activeDataset && activeTab && openTabs.length > 1 && <MenuSeparator />}
            {activeTab && openTabs.length > 1 && (
              <MenuItem onClick={() => closeOtherTabsInGroup(group.id, activeTab.datasetId)}>
                Закрыть остальные
              </MenuItem>
            )}
          </Menu>
        )}
      </>
    ) : undefined;

  const resolvePaneDropPlacement = (event: DragEvent<HTMLDivElement>): DropPlacement | null => {
    const payload = getActiveWorkspaceDrag();
    if (!payload || payload.section !== 'sources') return null;

    const rect = event.currentTarget.getBoundingClientRect();
    const allowSideSplit = openTabs.length > 0 && canSplitSide;
    const placement = computeDropPlacement(event.clientX, rect, allowSideSplit);

    if (payload.kind === 'tab' && payload.sourceGroupId === group.id) {
      if (placement === 'center' || openTabs.length <= 1 || !canSplitSide) {
        return null;
      }
    }

    return placement;
  };

  const handlePaneDragOver = (event: DragEvent<HTMLDivElement>) => {
    const placement = resolvePaneDropPlacement(event);
    if (!placement) {
      if (dropPlacement !== null) setDropPlacement(null);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect =
      getActiveWorkspaceDrag()?.kind === 'tab' ? 'move' : 'copy';
    if (dropPlacement !== placement) {
      setDropPlacement(placement);
    }
  };

  const handlePaneDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropPlacement(null);
    }
  };

  const handlePaneDrop = (event: DragEvent<HTMLDivElement>) => {
    const payload = readWorkspaceDragData(event);
    const placement = resolvePaneDropPlacement(event);
    setDropPlacement(null);
    clearWorkspaceDragData();

    if (!payload || payload.section !== 'sources' || !placement) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const datasetIds = payload.kind === 'tab' ? [payload.datasetId] : payload.datasetIds;
    const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
    dropDatasetsToGroup(datasetIds, group.id, placement, sourceGroupId);
  };

  return (
    <div
      style={flexWeight !== undefined ? { flex: `${flexWeight} 1 0%` } : undefined}
      onMouseDownCapture={() => setActiveGroup(group.id)}
      onFocusCapture={() => setActiveGroup(group.id)}
      className={cn(
        'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]',
        flexWeight === undefined && 'flex-1'
      )}
    >
      <TabMenu
        ariaLabel="Открытые таблицы источников"
        items={tabItems}
        actions={tabActions}
        onSelect={(datasetId) => selectTabInGroup(group.id, datasetId)}
        onClose={(datasetId) => closeTabInGroup(group.id, datasetId)}
        onTabDragStart={(event, datasetId) => {
          event.dataTransfer.effectAllowed = 'copyMove';
          event.dataTransfer.setData('text/plain', datasetId);
          writeWorkspaceDragData(event, {
            section: 'sources',
            kind: 'tab',
            datasetId,
            sourceGroupId: group.id,
          });
        }}
        onTabDragEnd={clearWorkspaceDragData}
        canAcceptDrop={() => {
          const payload = getActiveWorkspaceDrag();
          return Boolean(
            payload &&
              payload.section === 'sources' &&
              !(payload.kind === 'tab' && payload.sourceGroupId === group.id)
          );
        }}
        onTabBarDrop={(event) => {
          const payload = readWorkspaceDragData(event);
          clearWorkspaceDragData();
          if (!payload || payload.section !== 'sources') return;
          const datasetIds = payload.kind === 'tab' ? [payload.datasetId] : payload.datasetIds;
          const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
          dropDatasetsToGroup(datasetIds, group.id, 'center', sourceGroupId);
        }}
      />

      {/* Stage 1: short-delay top hairline loadbar */}
      {isLoadingOrPreparing && delayedBarVisible && (
        <div
          aria-hidden="true"
          className="h-[2px] w-full shrink-0 overflow-hidden bg-border-subtle"
        >
          <div
            className="h-full bg-accent transition-[width] duration-150 ease-out"
            style={{ width: `${activeProgressPercent}%` }}
          />
        </div>
      )}

      {/* Main content */}
      <div
        onDragOver={handlePaneDragOver}
        onDragLeave={handlePaneDragLeave}
        onDrop={handlePaneDrop}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        <WorkspaceDropOverlay placement={dropPlacement} />

        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-text-muted">
            Загрузка источников…
          </div>
        ) : activeTab ? (
          activeDataset ? (
            isLoadingOrPreparing ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6">
                {(primaryBarVisible || prepProgress?.phase === 'indexing') && (
                  <div className="w-full max-w-xs space-y-2 text-center">
                    <div className="flex items-center justify-between text-[0.6875rem] tabular-nums text-text-secondary">
                      <span>
                        {prepProgress?.phase === 'indexing'
                          ? `Подготовка строк (${prepProgress.processedRows.toLocaleString('ru-RU')} из ${prepProgress.totalRows.toLocaleString('ru-RU')})`
                          : 'Загрузка таблицы…'}
                      </span>
                      <span className="font-mono text-text-muted">{activeProgressPercent}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-150 ease-out"
                        style={{ width: `${activeProgressPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <DatasetTableView
                dataset={activeDataset}
                file={activeFile}
                rows={activeRows}
                diagnosticsIndex={diagnosticsIndex}
                rowSeverityMap={rowSeverityMap}
                autoColumnWidths={autoColumnWidths}
                hiddenColumnIds={hiddenColumnIds}
                isolateIssues={isIssuesIsolated}
                isActiveGroup={isActiveGroup}
                onShowAllColumns={() => showAllDatasetColumns(activeDataset.id)}
                onResetIssuesFilter={() => setDatasetIssuesIsolated(activeDataset.id, false)}
                resetColumnsSeq={resetColumnsSeq}
              />
            )
          ) : (
            /* Deleted source tab state */
            <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
              <div className="max-w-md space-y-3">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm text-text-primary">Источник удалён</h2>
                  <p className="text-xs leading-relaxed text-text-secondary">
                    Набор данных «{activeTab.title}» из файла «{activeTab.fileName}» больше не
                    существует в проекте.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => closeTabInGroup(group.id, activeTab.datasetId)}
                >
                  Закрыть вкладку
                </Button>
              </div>
            </div>
          )
        ) : files.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-sm space-y-3">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                <Upload className="h-[1.125rem] w-[1.125rem]" />
              </div>
              <div className="space-y-1">
                <h1 className="text-sm text-text-primary">Нет загруженных источников</h1>
                <p className="text-xs leading-relaxed text-text-secondary">
                  Импортируйте файлы .xlsx, .xls или .csv либо перетащите их в проводник слева.
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => requestNativeFilePicker(null)}>
                Импортировать файлы
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-sm space-y-2">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                <FolderOpen className="h-[1.125rem] w-[1.125rem]" />
              </div>
              <h1 className="text-sm text-text-primary">Выберите лист или таблицу</h1>
              <p className="text-xs leading-relaxed text-text-secondary">
                Откройте лист Excel или CSV-файл в проводнике слева, либо перетащите его в эту область.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SourcesMainWorkspace() {
  const editorGroups = useSourcesStore((state) => state.editorGroups);
  const activeGroupId = useSourcesStore((state) => state.activeGroupId);
  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(1000);
  const [groupWeights, setGroupWeights] = useState<Record<string, number>>({});

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || editorGroups.length <= 1) return;

    const updateWidth = () => {
      const measured = el.clientWidth / (uiScale || 1);
      if (measured > 0) {
        setWorkspaceWidth(measured);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [editorGroups.length, uiScale]);

  const groupFractions = useMemo(() => {
    if (editorGroups.length <= 1) return [1];
    const weights = editorGroups.map((g) => groupWeights[g.id] ?? 1);
    const total = weights.reduce((sum, w) => sum + w, 0) || 1;
    return weights.map((w) => w / total);
  }, [editorGroups, groupWeights]);

  const splitterCount = Math.max(0, editorGroups.length - 1);
  const availableWidth = Math.max(200, workspaceWidth - splitterCount * GROUP_SPLITTER_SIZE);

  const handleResizeBoundary = (leftIndex: number, nextLeftPx: number) => {
    const leftGroup = editorGroups[leftIndex];
    const rightGroup = editorGroups[leftIndex + 1];
    if (!leftGroup || !rightGroup || availableWidth <= 0) return;

    const leftFrac = groupFractions[leftIndex] ?? 0.5;
    const rightFrac = groupFractions[leftIndex + 1] ?? 0.5;
    const pairPx = (leftFrac + rightFrac) * availableWidth;
    const minPanePx = Math.min(200, Math.floor(pairPx * 0.35));
    const maxPanePx = Math.max(minPanePx, pairPx - minPanePx);

    const clampedLeftPx = Math.max(minPanePx, Math.min(maxPanePx, nextLeftPx));
    const clampedRightPx = pairPx - clampedLeftPx;

    const nextWeights: Record<string, number> = {};
    editorGroups.forEach((g, idx) => {
      if (idx === leftIndex) {
        nextWeights[g.id] = clampedLeftPx / availableWidth;
      } else if (idx === leftIndex + 1) {
        nextWeights[g.id] = clampedRightPx / availableWidth;
      } else {
        nextWeights[g.id] = groupFractions[idx] ?? 1 / editorGroups.length;
      }
    });
    setGroupWeights(nextWeights);
  };

  return (
    <div
      ref={workspaceRef}
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
    >
      {editorGroups.map((group, idx) => {
        const hasMultiple = editorGroups.length > 1;
        const leftFrac = groupFractions[idx] ?? 1 / editorGroups.length;
        const rightFrac = groupFractions[idx + 1] ?? 1 / editorGroups.length;
        const pairPx = (leftFrac + rightFrac) * availableWidth;
        const minPanePx = Math.min(200, Math.floor(pairPx * 0.35));
        const maxPanePx = Math.max(minPanePx, pairPx - minPanePx);

        return (
          <Fragment key={group.id}>
            <SourceEditorPane
              group={group}
              isActiveGroup={group.id === activeGroupId}
              canSplitSide={!hasMultiple}
              flexWeight={hasMultiple ? leftFrac : undefined}
            />
            {idx < editorGroups.length - 1 && (
              <PanelSplitter
                orientation="vertical"
                label="Изменить ширину областей таблиц"
                value={leftFrac * availableWidth}
                min={minPanePx}
                max={maxPanePx}
                onResize={(nextPx) => handleResizeBoundary(idx, nextPx)}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

