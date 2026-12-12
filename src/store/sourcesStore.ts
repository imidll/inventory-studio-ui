import { create } from 'zustand';
import type { Project } from '@/entities/project/types';
import { sourceRepository } from '@/entities/source/repository';
import {
  createSourceId,
  type OpenSourceTab,
  type SourceCellValue,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceFile,
  type SourceFolder,
  type SourcesFeedbackEntry,
  type SourcesFeedbackLevel,
  type SourcesSelection,
} from '@/entities/source/types';
import type { BatchCommitResult } from '@/features/sources/lib/importService';
import { useProjectsStore } from '@/store/projectsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

type ExplorerInlineAction =
  | { mode: 'create-folder'; parentId: string | null; requestId: number }
  | { mode: 'rename-folder'; folderId: string; requestId: number }
  | { mode: 'rename-file'; fileId: string; requestId: number };

export type BatchTreeNodeRef =
  | { kind: 'folder'; id: string }
  | { kind: 'file'; id: string }
  | { kind: 'dataset'; id: string };

interface ImportDialogState {
  open: boolean;
  targetFolderId: string | null;
  pendingFiles: File[];
}

let nativeFilePickerHandler: ((targetFolderId: string | null) => void) | null = null;
let inlineActionSeq = 1;

interface SourcesState {
  activeProjectId: string | null;
  loading: boolean;
  loadError: string | null;
  folders: SourceFolder[];
  files: SourceFile[];
  datasets: SourceDataset[];
  rowsCache: Record<string, SourceDatasetRow[]>;
  loadingDatasetIds: Record<string, boolean>;
  dirtyDatasetIds: Record<string, boolean>;
  openTabs: OpenSourceTab[];
  activeTabId: string | null;
  expandedFolderIds: Record<string, boolean>;
  expandedFileIds: Record<string, boolean>;
  selection: SourcesSelection;
  selectedRowNumbers: number[];
  focusedRowNumber: number | null;
  filteredRowNumbers: number[];
  hiddenColumnIdsByDataset: Record<string, string[]>;
  isolateIssuesByDataset: Record<string, boolean>;
  searchQuery: string;
  feedbackEntries: SourcesFeedbackEntry[];
  activeImportProgress: {
    processedSheets: number;
    totalSheets: number;
    label: string;
  } | null;
  importDialog: ImportDialogState;
  inlineAction: ExplorerInlineAction | null;

  loadForProject: (project: Project) => Promise<void>;
  clearProjectContext: () => void;
  loadDatasetRows: (datasetId: string) => Promise<void>;
  openDatasetTab: (datasetId: string) => void;
  selectTab: (datasetId: string) => void;
  closeTab: (datasetId: string) => void;
  closeOtherTabs: (datasetId: string) => void;
  setSelection: (selection: SourcesSelection) => void;
  toggleFolderExpanded: (folderId: string) => void;
  setFolderExpanded: (folderId: string, expanded: boolean) => void;
  toggleFileExpanded: (fileId: string) => void;
  setFileExpanded: (fileId: string, expanded: boolean) => void;
  setSearchQuery: (query: string) => void;
  setSelectedRowNumbers: (rowNumbers: number[]) => void;
  setFocusedRow: (rowNumber: number | null) => void;
  setColumnHidden: (datasetId: string, columnId: string, hidden: boolean) => void;
  setHiddenColumnIds: (datasetId: string, columnIds: string[]) => void;
  showAllDatasetColumns: (datasetId: string) => void;
  setDatasetIssuesIsolated: (
    datasetId: string,
    isolated: boolean,
    hiddenColumnIds?: string[]
  ) => void;
  setFilteredRowNumbers: (rowNumbers: number[]) => void;
  navigateFocusedRow: (direction: 'prev' | 'next') => void;
  updateDatasetCell: (
    datasetId: string,
    rowNumber: number,
    columnKey: string,
    value: SourceCellValue
  ) => void;
  deleteDatasetRows: (datasetId: string, rowNumbers: number[]) => void;
  saveDatasetChanges: (datasetId: string) => Promise<void>;

  startInlineCreateFolder: (parentId: string | null) => void;
  startInlineRenameFolder: (folderId: string) => void;
  startInlineRenameFile: (fileId: string) => void;
  clearInlineAction: () => void;

  createFolder: (name: string, parentId: string | null) => Promise<SourceFolder | null>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  moveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;
  renameFile: (fileId: string, name: string) => Promise<void>;
  moveFile: (fileId: string, targetFolderId: string | null) => Promise<void>;
  deleteFile: (fileId: string) => Promise<void>;
  deleteDataset: (datasetId: string) => Promise<void>;
  batchMoveNodes: (
    nodes: Array<{ kind: 'folder' | 'file'; id: string }>,
    targetFolderId: string | null
  ) => Promise<void>;
  batchDeleteNodes: (nodes: BatchTreeNodeRef[]) => Promise<void>;

  registerNativeFilePicker: (handler: ((targetFolderId: string | null) => void) | null) => void;
  requestNativeFilePicker: (targetFolderId?: string | null) => void;
  openImportDialog: (targetFolderId?: string | null, initialFiles?: File[]) => void;
  closeImportDialog: () => void;
  clearPendingImportFiles: () => void;
  setImportProgress: (
    progress: { processedSheets: number; totalSheets: number; label: string } | null
  ) => void;
  commitImportedBatch: (result: BatchCommitResult) => Promise<void>;
  pushFeedback: (level: SourcesFeedbackLevel, title: string, details?: string) => void;
  clearFeedback: () => void;
}

let persistUiTimer: ReturnType<typeof setTimeout> | null = null;

function persistUiSnapshot(state: SourcesState): void {
  if (!state.activeProjectId) return;
  const projectId = state.activeProjectId;
  const payload = {
    openTabs: state.openTabs,
    activeTabId: state.activeTabId,
    expandedFolderIds: state.expandedFolderIds,
    expandedFileIds: state.expandedFileIds,
  };
  if (typeof window === 'undefined') {
    sourceRepository.saveProjectUiState(projectId, payload);
    return;
  }
  if (persistUiTimer !== null) {
    window.clearTimeout(persistUiTimer);
  }
  persistUiTimer = window.setTimeout(() => {
    persistUiTimer = null;
    sourceRepository.saveProjectUiState(projectId, payload);
  }, 120);
}

function syncProjectMetrics(
  projectId: string,
  files: SourceFile[],
  datasets: SourceDataset[]
): void {
  const datasetFileIds = new Set(datasets.map((d) => d.fileId));
  const readyFilesCount = files.filter(
    (f) => f.status === 'ready' && datasetFileIds.has(f.id)
  ).length;
  const totalRows = datasets.reduce((sum, ds) => sum + ds.rowCount, 0);
  useProjectsStore.getState().updateSourceMetrics(projectId, readyFilesCount, totalRows);
}

export const useSourcesStore = create<SourcesState>((set, get) => ({
  activeProjectId: null,
  loading: false,
  loadError: null,
  folders: [],
  files: [],
  datasets: [],
  rowsCache: {},
  loadingDatasetIds: {},
  dirtyDatasetIds: {},
  openTabs: [],
  activeTabId: null,
  expandedFolderIds: {},
  expandedFileIds: {},
  selection: { type: 'none' },
  selectedRowNumbers: [],
  focusedRowNumber: null,
  filteredRowNumbers: [],
  hiddenColumnIdsByDataset: {},
  isolateIssuesByDataset: {},
  searchQuery: '',
  feedbackEntries: [],
  activeImportProgress: null,
  importDialog: {
    open: false,
    targetFolderId: null,
    pendingFiles: [],
  },
  inlineAction: null,

  loadForProject: async (project) => {
    set({
      activeProjectId: project.id,
      loading: true,
      loadError: null,
      folders: [],
      files: [],
      datasets: [],
      rowsCache: {},
      loadingDatasetIds: {},
      dirtyDatasetIds: {},
      openTabs: [],
      activeTabId: null,
      expandedFolderIds: {},
      expandedFileIds: {},
      selection: { type: 'none' },
      selectedRowNumbers: [],
      focusedRowNumber: null,
      filteredRowNumbers: [],
      hiddenColumnIdsByDataset: {},
      isolateIssuesByDataset: {},
      searchQuery: '',
      activeImportProgress: null,
      importDialog: { open: false, targetFolderId: null, pendingFiles: [] },
      inlineAction: null,
    });

    try {
      const snapshot = await sourceRepository.loadProjectSources(project);
      if (get().activeProjectId !== project.id) return;

      const uiState = sourceRepository.loadProjectUiState(project.id);

      // Default initial expansion for demo projects on first visit so structure is immediately scannable
      let expandedFolderIds = uiState.expandedFolderIds;
      let expandedFileIds = uiState.expandedFileIds;
      if (
        Object.keys(expandedFolderIds).length === 0 &&
        Object.keys(expandedFileIds).length === 0 &&
        (snapshot.folders.length > 0 || snapshot.files.length > 0)
      ) {
        expandedFolderIds = Object.fromEntries(snapshot.folders.map((f) => [f.id, true]));
        const firstBook = snapshot.files.find((f) => f.extension !== 'csv' && f.sheetIds.length > 1);
        expandedFileIds = firstBook ? { [firstBook.id]: true } : {};
      }

      const activeTabId = uiState.activeTabId;
      const initialSelection: SourcesSelection = activeTabId
        ? { type: 'dataset', datasetId: activeTabId }
        : { type: 'none' };

      set({
        loading: false,
        folders: snapshot.folders,
        files: snapshot.files,
        datasets: snapshot.datasets,
        openTabs: uiState.openTabs,
        activeTabId,
        expandedFolderIds,
        expandedFileIds,
        selection: initialSelection,
      });

      syncProjectMetrics(project.id, snapshot.files, snapshot.datasets);

      if (activeTabId && snapshot.datasets.some((ds) => ds.id === activeTabId)) {
        await get().loadDatasetRows(activeTabId);
      }

      const remainingDatasets = snapshot.datasets.filter((ds) => ds.id !== activeTabId);
      if (remainingDatasets.length > 0) {
        void Promise.all(
          remainingDatasets.map(async (ds) => {
            try {
              const rows = await sourceRepository.getDatasetRows(ds.id);
              return [ds.id, rows] as const;
            } catch {
              return null;
            }
          })
        ).then((entries) => {
          if (get().activeProjectId !== project.id) return;
          set((prev) => {
            const nextCache = { ...prev.rowsCache };
            let changed = false;
            for (const entry of entries) {
              if (!entry) continue;
              const [id, rows] = entry;
              if (!nextCache[id]) {
                nextCache[id] = rows;
                changed = true;
              }
            }
            return changed ? { rowsCache: nextCache } : prev;
          });
        });
      }
    } catch (err) {
      if (get().activeProjectId !== project.id) return;
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Не удалось загрузить источники проекта из IndexedDB.';
      set({ loading: false, loadError: msg });
      get().pushFeedback('error', 'Ошибка загрузки источников', msg);
    }
  },

  clearProjectContext: () => {
    set({
      activeProjectId: null,
      loading: false,
      loadError: null,
      folders: [],
      files: [],
      datasets: [],
      rowsCache: {},
      loadingDatasetIds: {},
      dirtyDatasetIds: {},
      openTabs: [],
      activeTabId: null,
      expandedFolderIds: {},
      expandedFileIds: {},
      selection: { type: 'none' },
      selectedRowNumbers: [],
      focusedRowNumber: null,
      filteredRowNumbers: [],
      hiddenColumnIdsByDataset: {},
      isolateIssuesByDataset: {},
      searchQuery: '',
      activeImportProgress: null,
      importDialog: { open: false, targetFolderId: null, pendingFiles: [] },
      inlineAction: null,
    });
  },

  loadDatasetRows: async (datasetId) => {
    const state = get();
    if (state.rowsCache[datasetId] || state.loadingDatasetIds[datasetId]) {
      return;
    }

    set((prev) => ({
      loadingDatasetIds: { ...prev.loadingDatasetIds, [datasetId]: true },
    }));

    try {
      const rows = await sourceRepository.getDatasetRows(datasetId);
      set((prev) => {
        const nextLoading = { ...prev.loadingDatasetIds };
        delete nextLoading[datasetId];
        return {
          rowsCache: { ...prev.rowsCache, [datasetId]: rows },
          loadingDatasetIds: nextLoading,
        };
      });
    } catch (err) {
      set((prev) => {
        const nextLoading = { ...prev.loadingDatasetIds };
        delete nextLoading[datasetId];
        return { loadingDatasetIds: nextLoading };
      });
      const msg = err instanceof Error ? err.message : 'Ошибка чтения строк таблицы.';
      get().pushFeedback('error', 'Не удалось прочитать строки набора данных', msg);
    }
  },

  openDatasetTab: (datasetId) => {
    const state = get();
    const dataset = state.datasets.find((d) => d.id === datasetId);
    if (!dataset) return;
    const file = state.files.find((f) => f.id === dataset.fileId);

    const existing = state.openTabs.some((t) => t.datasetId === datasetId);
    const preservedTabs = state.openTabs.filter(
      (t) => Boolean(state.dirtyDatasetIds[t.datasetId]) || t.datasetId === datasetId
    );
    const nextTabs: OpenSourceTab[] = existing
      ? preservedTabs
      : [
          ...preservedTabs,
          {
            datasetId: dataset.id,
            projectId: dataset.projectId,
            title: file?.extension === 'csv' ? file.name : dataset.name,
            fileName: file?.name ?? 'Источник',
            fileId: dataset.fileId,
          },
        ];

    set((prev) => ({
      openTabs: nextTabs,
      activeTabId: datasetId,
      selection: { type: 'dataset', datasetId },
      selectedRowNumbers: [],
      focusedRowNumber: null,
      filteredRowNumbers: [],
      expandedFileIds:
        file && file.extension !== 'csv'
          ? { ...prev.expandedFileIds, [file.id]: true }
          : prev.expandedFileIds,
    }));

    persistUiSnapshot(get());
    void get().loadDatasetRows(datasetId);
  },

  selectTab: (datasetId) => {
    const existsInDatasets = get().datasets.some((d) => d.id === datasetId);
    set({
      activeTabId: datasetId,
      selection: existsInDatasets ? { type: 'dataset', datasetId } : get().selection,
      selectedRowNumbers: [],
      focusedRowNumber: null,
      filteredRowNumbers: [],
    });
    persistUiSnapshot(get());
    if (existsInDatasets) {
      void get().loadDatasetRows(datasetId);
    }
  },

  closeTab: (datasetId) => {
    const state = get();
    const idx = state.openTabs.findIndex((t) => t.datasetId === datasetId);
    if (idx < 0) return;

    const nextTabs = state.openTabs.filter((t) => t.datasetId !== datasetId);
    let nextActiveTabId = state.activeTabId;
    if (state.activeTabId === datasetId) {
      const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
      nextActiveTabId = fallback ? fallback.datasetId : null;
    }

    const nextSelection: SourcesSelection =
      nextActiveTabId && state.datasets.some((d) => d.id === nextActiveTabId)
        ? { type: 'dataset', datasetId: nextActiveTabId }
        : state.selection.type === 'dataset' && state.selection.datasetId === datasetId
          ? { type: 'none' }
          : state.selection;

    const wasDirty = Boolean(state.dirtyDatasetIds[datasetId]);
    const nextDirty = { ...state.dirtyDatasetIds };
    delete nextDirty[datasetId];
    const nextCache = { ...state.rowsCache };
    if (wasDirty) {
      delete nextCache[datasetId];
    }

    set({
      openTabs: nextTabs,
      activeTabId: nextActiveTabId,
      selection: nextSelection,
      dirtyDatasetIds: nextDirty,
      rowsCache: nextCache,
      selectedRowNumbers: [],
      focusedRowNumber: null,
      filteredRowNumbers: [],
    });
    persistUiSnapshot(get());

    if (nextActiveTabId && state.datasets.some((d) => d.id === nextActiveTabId)) {
      void get().loadDatasetRows(nextActiveTabId);
    }
  },

  closeOtherTabs: (datasetId) => {
    const state = get();
    const keepIds = new Set<string>([datasetId]);
    for (const tab of state.openTabs) {
      if (state.dirtyDatasetIds[tab.datasetId]) {
        keepIds.add(tab.datasetId);
      }
    }
    const nextTabs = state.openTabs.filter((t) => keepIds.has(t.datasetId));
    set({
      openTabs: nextTabs,
      activeTabId: datasetId,
      selection: state.datasets.some((d) => d.id === datasetId)
        ? { type: 'dataset', datasetId }
        : state.selection,
    });
    persistUiSnapshot(get());
  },

  setSelection: (selection) => {
    set({ selection });
  },

  toggleFolderExpanded: (folderId) => {
    set((prev) => ({
      expandedFolderIds: {
        ...prev.expandedFolderIds,
        [folderId]: !prev.expandedFolderIds[folderId],
      },
    }));
    persistUiSnapshot(get());
  },

  setFolderExpanded: (folderId, expanded) => {
    set((prev) => ({
      expandedFolderIds: {
        ...prev.expandedFolderIds,
        [folderId]: expanded,
      },
    }));
    persistUiSnapshot(get());
  },

  toggleFileExpanded: (fileId) => {
    set((prev) => ({
      expandedFileIds: {
        ...prev.expandedFileIds,
        [fileId]: !prev.expandedFileIds[fileId],
      },
    }));
    persistUiSnapshot(get());
  },

  setFileExpanded: (fileId, expanded) => {
    set((prev) => ({
      expandedFileIds: {
        ...prev.expandedFileIds,
        [fileId]: expanded,
      },
    }));
    persistUiSnapshot(get());
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query });
  },

  setSelectedRowNumbers: (rowNumbers) => {
    set({ selectedRowNumbers: rowNumbers });
  },

  setFocusedRow: (rowNumber) => {
    set({ focusedRowNumber: rowNumber });
    if (rowNumber !== null) {
      useWorkspaceStore.getState().setInspectorVisible(true, false);
    }
  },

  setColumnHidden: (datasetId, columnId, hidden) => {
    set((prev) => {
      const dataset = prev.datasets.find((d) => d.id === datasetId);
      if (hidden && dataset?.keyColumnId === columnId) {
        return prev;
      }
      const current = new Set(prev.hiddenColumnIdsByDataset[datasetId] ?? []);
      if (hidden) current.add(columnId);
      else current.delete(columnId);
      if (dataset?.keyColumnId) {
        current.delete(dataset.keyColumnId);
      }
      const nextHidden = Array.from(current);
      const nextMap = { ...prev.hiddenColumnIdsByDataset };
      if (nextHidden.length === 0) {
        delete nextMap[datasetId];
      } else {
        nextMap[datasetId] = nextHidden;
      }
      return { hiddenColumnIdsByDataset: nextMap };
    });
  },

  setHiddenColumnIds: (datasetId, columnIds) => {
    set((prev) => {
      const dataset = prev.datasets.find((d) => d.id === datasetId);
      const keyColId = dataset?.keyColumnId ?? null;
      const validColIds = dataset ? new Set(dataset.columns.map((c) => c.id)) : null;
      const unique = Array.from(
        new Set(
          columnIds.filter((id) => id !== keyColId && (!validColIds || validColIds.has(id)))
        )
      );
      const nextMap = { ...prev.hiddenColumnIdsByDataset };
      if (unique.length === 0) {
        delete nextMap[datasetId];
      } else {
        nextMap[datasetId] = unique;
      }
      return { hiddenColumnIdsByDataset: nextMap };
    });
  },

  showAllDatasetColumns: (datasetId) => {
    set((prev) => {
      if (!(datasetId in prev.hiddenColumnIdsByDataset)) return prev;
      const nextMap = { ...prev.hiddenColumnIdsByDataset };
      delete nextMap[datasetId];
      return { hiddenColumnIdsByDataset: nextMap };
    });
  },

  setDatasetIssuesIsolated: (datasetId, isolated, hiddenColumnIds = []) => {
    set((prev) => {
      const dataset = prev.datasets.find((d) => d.id === datasetId);
      const keyColId = dataset?.keyColumnId ?? null;
      const validColIds = dataset ? new Set(dataset.columns.map((c) => c.id)) : null;

      const nextIsolated = { ...prev.isolateIssuesByDataset };
      const nextHiddenCols = { ...prev.hiddenColumnIdsByDataset };

      if (isolated) {
        nextIsolated[datasetId] = true;
        const unique = Array.from(
          new Set(
            hiddenColumnIds.filter(
              (id) => id !== keyColId && (!validColIds || validColIds.has(id))
            )
          )
        );
        if (unique.length === 0) {
          delete nextHiddenCols[datasetId];
        } else {
          nextHiddenCols[datasetId] = unique;
        }
      } else {
        delete nextIsolated[datasetId];
        delete nextHiddenCols[datasetId];
      }

      return {
        isolateIssuesByDataset: nextIsolated,
        hiddenColumnIdsByDataset: nextHiddenCols,
      };
    });
  },

  setFilteredRowNumbers: (rowNumbers) => {
    const prev = get().filteredRowNumbers;
    if (
      prev.length === rowNumbers.length &&
      prev.every((val, i) => val === rowNumbers[i])
    ) {
      return;
    }
    set({ filteredRowNumbers: rowNumbers });
  },

  navigateFocusedRow: (direction) => {
    const { filteredRowNumbers, focusedRowNumber } = get();
    if (filteredRowNumbers.length === 0) return;

    const currentIdx =
      focusedRowNumber !== null ? filteredRowNumbers.indexOf(focusedRowNumber) : -1;
    let nextIdx: number;
    if (currentIdx < 0) {
      nextIdx = direction === 'next' ? 0 : filteredRowNumbers.length - 1;
    } else if (direction === 'next') {
      nextIdx = Math.min(filteredRowNumbers.length - 1, currentIdx + 1);
    } else {
      nextIdx = Math.max(0, currentIdx - 1);
    }

    const nextRowNumber = filteredRowNumbers[nextIdx];
    if (nextRowNumber === undefined) return;
    set({
      focusedRowNumber: nextRowNumber,
    });
    useWorkspaceStore.getState().setInspectorVisible(true, false);
  },

  updateDatasetCell: (datasetId, rowNumber, columnKey, value) => {
    const currentRows = get().rowsCache[datasetId];
    if (!currentRows) return;
    let changed = false;
    const nextRows = currentRows.map((row) => {
      if (row.rowNumber !== rowNumber) return row;
      const prevVal = row.cells[columnKey] ?? null;
      if (prevVal === value) return row;
      changed = true;
      return {
        ...row,
        cells: {
          ...row.cells,
          [columnKey]: value,
        },
      };
    });
    if (!changed) return;
    set((prev) => ({
      rowsCache: { ...prev.rowsCache, [datasetId]: nextRows },
      dirtyDatasetIds: { ...prev.dirtyDatasetIds, [datasetId]: true },
    }));
  },

  deleteDatasetRows: (datasetId, rowNumbers) => {
    const currentRows = get().rowsCache[datasetId];
    if (!currentRows || rowNumbers.length === 0) return;
    const removeSet = new Set(rowNumbers);
    const nextRows = currentRows.filter((row) => !removeSet.has(row.rowNumber));
    if (nextRows.length === currentRows.length) return;

    set((prev) => ({
      rowsCache: { ...prev.rowsCache, [datasetId]: nextRows },
      dirtyDatasetIds: { ...prev.dirtyDatasetIds, [datasetId]: true },
      selectedRowNumbers: prev.selectedRowNumbers.filter((n) => !removeSet.has(n)),
      focusedRowNumber:
        prev.focusedRowNumber !== null && removeSet.has(prev.focusedRowNumber)
          ? null
          : prev.focusedRowNumber,
    }));
  },

  saveDatasetChanges: async (datasetId) => {
    const state = get();
    const dataset = state.datasets.find((d) => d.id === datasetId);
    const rows = state.rowsCache[datasetId];
    if (!dataset || !rows || !state.dirtyDatasetIds[datasetId]) return;

    const updatedDataset: SourceDataset = {
      ...dataset,
      rowCount: rows.length,
    };

    try {
      await sourceRepository.saveDatasetEdits(updatedDataset, rows);
      set((prev) => {
        const nextDirty = { ...prev.dirtyDatasetIds };
        delete nextDirty[datasetId];
        return {
          datasets: prev.datasets.map((d) => (d.id === datasetId ? updatedDataset : d)),
          dirtyDatasetIds: nextDirty,
        };
      });
      const after = get();
      if (after.activeProjectId) {
        syncProjectMetrics(after.activeProjectId, after.files, after.datasets);
      }
      get().pushFeedback('success', `Изменения в «${updatedDataset.name}» сохранены`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка сохранения изменений в IndexedDB.';
      get().pushFeedback('error', 'Не удалось сохранить изменения', msg);
    }
  },

  startInlineCreateFolder: (parentId) => {
    const requestId = inlineActionSeq++;
    set((prev) => ({
      expandedFolderIds: parentId
        ? { ...prev.expandedFolderIds, [parentId]: true }
        : prev.expandedFolderIds,
      inlineAction: { mode: 'create-folder', parentId, requestId },
    }));
  },

  startInlineRenameFolder: (folderId) => {
    const requestId = inlineActionSeq++;
    set({
      inlineAction: { mode: 'rename-folder', folderId, requestId },
    });
  },

  startInlineRenameFile: (fileId) => {
    const requestId = inlineActionSeq++;
    set({
      inlineAction: { mode: 'rename-file', fileId, requestId },
    });
  },

  clearInlineAction: () => {
    set({ inlineAction: null });
  },

  createFolder: async (name, parentId) => {
    const projectId = get().activeProjectId;
    const trimmed = name.trim();
    if (!projectId || !trimmed) return null;

    const now = new Date().toISOString();
    const folder: SourceFolder = {
      id: createSourceId('fld'),
      projectId,
      parentId,
      name: trimmed,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await sourceRepository.createFolder(folder);
      set((prev) => ({
        folders: [...prev.folders, folder].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        expandedFolderIds: {
          ...prev.expandedFolderIds,
          ...(parentId ? { [parentId]: true } : {}),
          [folder.id]: true,
        },
        selection: { type: 'folder', folderId: folder.id },
      }));
      persistUiSnapshot(get());
      get().pushFeedback('success', `Создана папка «${folder.name}»`);
      return folder;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка создания папки в IndexedDB.';
      get().pushFeedback('error', 'Не удалось создать папку', msg);
      return null;
    }
  },

  renameFolder: async (folderId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await sourceRepository.renameFolder(folderId, trimmed);
      set((prev) => ({
        folders: prev.folders
          .map((f) =>
            f.id === folderId ? { ...f, name: trimmed, updatedAt: new Date().toISOString() } : f
          )
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка переименования папки.';
      get().pushFeedback('error', 'Не удалось переименовать папку', msg);
    }
  },

  moveFolder: async (folderId, targetParentId) => {
    if (folderId === targetParentId) return;
    const folders = get().folders;
    const parentById = new Map(folders.map((f) => [f.id, f.parentId]));
    let cursor = targetParentId;
    while (cursor) {
      if (cursor === folderId) return;
      cursor = parentById.get(cursor) ?? null;
    }

    try {
      await sourceRepository.moveFolder(folderId, targetParentId);
      set((prev) => ({
        folders: prev.folders.map((f) =>
          f.id === folderId
            ? { ...f, parentId: targetParentId, updatedAt: new Date().toISOString() }
            : f
        ),
        expandedFolderIds: targetParentId
          ? { ...prev.expandedFolderIds, [targetParentId]: true }
          : prev.expandedFolderIds,
      }));
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка переноса папки.';
      get().pushFeedback('error', 'Не удалось переместить папку', msg);
    }
  },

  deleteFolder: async (folderId) => {
    const state = get();
    const target = state.folders.find((f) => f.id === folderId);
    if (!target) return;

    try {
      const result = await sourceRepository.deleteFolder(folderId);
      const deletedFolderSet = new Set(result.deletedFolderIds);
      const deletedFileSet = new Set(result.deletedFileIds);
      const deletedDatasetSet = new Set(result.deletedDatasetIds);

      set((prev) => {
        const nextFolders = prev.folders.filter((f) => !deletedFolderSet.has(f.id));
        const nextFiles = prev.files.filter((f) => !deletedFileSet.has(f.id));
        const nextDatasets = prev.datasets.filter((d) => !deletedDatasetSet.has(d.id));
        const nextCache = { ...prev.rowsCache };
        const nextHiddenCols = { ...prev.hiddenColumnIdsByDataset };
        const nextIsolated = { ...prev.isolateIssuesByDataset };
        for (const dsId of result.deletedDatasetIds) {
          delete nextCache[dsId];
          delete nextHiddenCols[dsId];
          delete nextIsolated[dsId];
        }

        // Keep open tabs if active/visible so user sees explicit "source deleted" state with close button,
        // or clear non-active stale selection safely
        let nextSelection = prev.selection;
        if (
          (nextSelection.type === 'folder' && deletedFolderSet.has(nextSelection.folderId)) ||
          (nextSelection.type === 'file' && deletedFileSet.has(nextSelection.fileId)) ||
          (nextSelection.type === 'dataset' && deletedDatasetSet.has(nextSelection.datasetId))
        ) {
          nextSelection = { type: 'none' };
        }

        return {
          folders: nextFolders,
          files: nextFiles,
          datasets: nextDatasets,
          rowsCache: nextCache,
          hiddenColumnIdsByDataset: nextHiddenCols,
          isolateIssuesByDataset: nextIsolated,
          selection: nextSelection,
          selectedRowNumbers:
            prev.activeTabId && deletedDatasetSet.has(prev.activeTabId)
              ? []
              : prev.selectedRowNumbers,
          focusedRowNumber:
            prev.activeTabId && deletedDatasetSet.has(prev.activeTabId)
              ? null
              : prev.focusedRowNumber,
        };
      });

      const after = get();
      if (after.activeProjectId) {
        syncProjectMetrics(after.activeProjectId, after.files, after.datasets);
      }
      get().pushFeedback(
        'info',
        `Удалена папка «${target.name}»`,
        result.deletedDatasetIds.length > 0
          ? `Удалено файлов: ${result.deletedFileIds.length}, листов: ${result.deletedDatasetIds.length}.`
          : 'Папка была пуста.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка удаления папки.';
      get().pushFeedback('error', 'Не удалось удалить папку', msg);
    }
  },

  renameFile: async (fileId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await sourceRepository.renameFile(fileId, trimmed);
      set((prev) => ({
        files: prev.files
          .map((f) => (f.id === fileId ? { ...f, name: trimmed } : f))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        openTabs: prev.openTabs.map((tab) => {
          if (tab.fileId !== fileId) return tab;
          const file = prev.files.find((f) => f.id === fileId);
          return {
            ...tab,
            fileName: trimmed,
            title: file?.extension === 'csv' ? trimmed : tab.title,
          };
        }),
      }));
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка переименования файла.';
      get().pushFeedback('error', 'Не удалось переименовать файл', msg);
    }
  },

  moveFile: async (fileId, targetFolderId) => {
    try {
      await sourceRepository.moveFile(fileId, targetFolderId);
      set((prev) => ({
        files: prev.files.map((f) =>
          f.id === fileId ? { ...f, folderId: targetFolderId } : f
        ),
        expandedFolderIds: targetFolderId
          ? { ...prev.expandedFolderIds, [targetFolderId]: true }
          : prev.expandedFolderIds,
      }));
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка переноса файла.';
      get().pushFeedback('error', 'Не удалось переместить файл', msg);
    }
  },

  deleteFile: async (fileId) => {
    const target = get().files.find((f) => f.id === fileId);
    if (!target) return;

    try {
      const deletedDatasetIds = await sourceRepository.deleteFile(fileId);
      const deletedSet = new Set(deletedDatasetIds);

      set((prev) => {
        const nextFiles = prev.files.filter((f) => f.id !== fileId);
        const nextDatasets = prev.datasets.filter((d) => !deletedSet.has(d.id));
        const nextCache = { ...prev.rowsCache };
        const nextHiddenCols = { ...prev.hiddenColumnIdsByDataset };
        const nextIsolated = { ...prev.isolateIssuesByDataset };
        for (const dsId of deletedDatasetIds) {
          delete nextCache[dsId];
          delete nextHiddenCols[dsId];
          delete nextIsolated[dsId];
        }

        let nextSelection = prev.selection;
        if (
          (nextSelection.type === 'file' && nextSelection.fileId === fileId) ||
          (nextSelection.type === 'dataset' && deletedSet.has(nextSelection.datasetId))
        ) {
          nextSelection = { type: 'none' };
        }

        return {
          files: nextFiles,
          datasets: nextDatasets,
          rowsCache: nextCache,
          hiddenColumnIdsByDataset: nextHiddenCols,
          isolateIssuesByDataset: nextIsolated,
          selection: nextSelection,
          selectedRowNumbers:
            prev.activeTabId && deletedSet.has(prev.activeTabId) ? [] : prev.selectedRowNumbers,
          focusedRowNumber:
            prev.activeTabId && deletedSet.has(prev.activeTabId) ? null : prev.focusedRowNumber,
        };
      });

      const after = get();
      if (after.activeProjectId) {
        syncProjectMetrics(after.activeProjectId, after.files, after.datasets);
      }
      get().pushFeedback(
        'info',
        `Удалён источник «${target.name}»`,
        `Удалено листов/наборов: ${deletedDatasetIds.length}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка удаления файла.';
      get().pushFeedback('error', 'Не удалось удалить файл', msg);
    }
  },

  deleteDataset: async (datasetId) => {
    const target = get().datasets.find((d) => d.id === datasetId);
    if (!target) return;

    try {
      const res = await sourceRepository.deleteDataset(datasetId);
      if (!res.deleted) return;

      set((prev) => {
        const nextDatasets = prev.datasets.filter((d) => d.id !== datasetId);
        const nextFiles = prev.files.map((f) =>
          f.id === res.fileId
            ? { ...f, sheetIds: f.sheetIds.filter((id) => id !== datasetId) }
            : f
        );
        const nextCache = { ...prev.rowsCache };
        delete nextCache[datasetId];
        const nextHiddenCols = { ...prev.hiddenColumnIdsByDataset };
        delete nextHiddenCols[datasetId];
        const nextIsolated = { ...prev.isolateIssuesByDataset };
        delete nextIsolated[datasetId];

        const nextSelection =
          prev.selection.type === 'dataset' && prev.selection.datasetId === datasetId
            ? { type: 'none' as const }
            : prev.selection;

        return {
          files: nextFiles,
          datasets: nextDatasets,
          rowsCache: nextCache,
          hiddenColumnIdsByDataset: nextHiddenCols,
          isolateIssuesByDataset: nextIsolated,
          selection: nextSelection,
          selectedRowNumbers: prev.activeTabId === datasetId ? [] : prev.selectedRowNumbers,
          focusedRowNumber: prev.activeTabId === datasetId ? null : prev.focusedRowNumber,
        };
      });

      const after = get();
      if (after.activeProjectId) {
        syncProjectMetrics(after.activeProjectId, after.files, after.datasets);
      }
      get().pushFeedback(
        'info',
        `Лист «${target.name}» исключён из проекта`,
        'Исходный файл на вашем устройстве не затронут.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка исключения листа.';
      get().pushFeedback('error', 'Не удалось исключить лист', msg);
    }
  },

  batchMoveNodes: async (nodes, targetFolderId) => {
    const state = get();
    const folderIdsToMove = new Set(
      nodes.filter((n) => n.kind === 'folder').map((n) => n.id)
    );

    // Filter out folders whose ancestor is also being moved, and avoid cyclic moves
    const parentById = new Map(state.folders.map((f) => [f.id, f.parentId]));
    const isDescendantOrSelf = (candidateId: string, ancestorId: string): boolean => {
      let cur: string | null = candidateId;
      while (cur) {
        if (cur === ancestorId) return true;
        cur = parentById.get(cur) ?? null;
      }
      return false;
    };

    for (const node of nodes) {
      if (node.kind === 'folder') {
        if (targetFolderId && isDescendantOrSelf(targetFolderId, node.id)) continue;
        if (node.id === targetFolderId) continue;
        // Skip if an ancestor folder is already moved
        const parent = parentById.get(node.id);
        if (parent && folderIdsToMove.has(parent)) continue;
        await get().moveFolder(node.id, targetFolderId);
      } else if (node.kind === 'file') {
        const file = state.files.find((f) => f.id === node.id);
        if (!file) continue;
        if (file.folderId && Array.from(folderIdsToMove).some((fid) => isDescendantOrSelf(file.folderId!, fid))) {
          continue;
        }
        if (file.folderId === targetFolderId) continue;
        await get().moveFile(node.id, targetFolderId);
      }
    }
  },

  batchDeleteNodes: async (nodes) => {
    const folderIds = nodes.filter((n) => n.kind === 'folder').map((n) => n.id);
    for (const folderId of folderIds) {
      if (get().folders.some((f) => f.id === folderId)) {
        await get().deleteFolder(folderId);
      }
    }
    const fileIds = nodes.filter((n) => n.kind === 'file').map((n) => n.id);
    for (const fileId of fileIds) {
      if (get().files.some((f) => f.id === fileId)) {
        await get().deleteFile(fileId);
      }
    }
    const datasetIds = nodes.filter((n) => n.kind === 'dataset').map((n) => n.id);
    for (const datasetId of datasetIds) {
      if (get().datasets.some((d) => d.id === datasetId)) {
        await get().deleteDataset(datasetId);
      }
    }
  },

  registerNativeFilePicker: (handler) => {
    nativeFilePickerHandler = handler;
  },

  requestNativeFilePicker: (targetFolderId = null) => {
    if (nativeFilePickerHandler) {
      nativeFilePickerHandler(targetFolderId);
    }
  },

  openImportDialog: (targetFolderId = null, initialFiles = []) => {
    if (initialFiles.length === 0) {
      if (nativeFilePickerHandler) {
        nativeFilePickerHandler(targetFolderId);
      }
      return;
    }
    set({
      importDialog: {
        open: true,
        targetFolderId,
        pendingFiles: initialFiles,
      },
    });
  },

  closeImportDialog: () => {
    set({
      importDialog: {
        open: false,
        targetFolderId: null,
        pendingFiles: [],
      },
      activeImportProgress: null,
    });
  },

  clearPendingImportFiles: () => {
    set((prev) => ({
      importDialog: {
        ...prev.importDialog,
        pendingFiles: [],
      },
    }));
  },

  setImportProgress: (progress) => {
    set({ activeImportProgress: progress });
  },

  commitImportedBatch: async (result) => {
    const projectId = get().activeProjectId;
    if (!projectId) return;

    await sourceRepository.saveImportedSources({
      projectId,
      files: result.files,
      datasets: result.datasets,
      rowsByDatasetId: result.rowsByDatasetId,
    });

    if (get().activeProjectId !== projectId) return;

    set((prev) => {
      const nextFiles = [...prev.files, ...result.files].sort((a, b) =>
        a.name.localeCompare(b.name, 'ru')
      );
      const nextDatasets = [...prev.datasets, ...result.datasets];
      const nextCache = { ...prev.rowsCache, ...result.rowsByDatasetId };
      const nextExpandedFiles = { ...prev.expandedFileIds };
      const nextExpandedFolders = { ...prev.expandedFolderIds };

      for (const f of result.files) {
        if (f.sheetIds.length > 1) {
          nextExpandedFiles[f.id] = true;
        }
        if (f.folderId) {
          nextExpandedFolders[f.folderId] = true;
        }
      }

      return {
        files: nextFiles,
        datasets: nextDatasets,
        rowsCache: nextCache,
        expandedFileIds: nextExpandedFiles,
        expandedFolderIds: nextExpandedFolders,
        activeImportProgress: null,
      };
    });

    const after = get();
    syncProjectMetrics(projectId, after.files, after.datasets);

    // Automatically open the first imported dataset in a tab for instant verification
    const firstDataset = result.datasets[0];
    if (firstDataset) {
      get().openDatasetTab(firstDataset.id);
    }

    const summaryParts = [
      `файлов: ${result.savedFileCount}`,
      `листов: ${result.savedSheetCount}`,
      `строк: ${result.savedRowCount.toLocaleString('ru-RU')}`,
    ];
    if (result.skippedSheetCount > 0) {
      summaryParts.push(`пропущено: ${result.skippedSheetCount}`);
    }
    if (result.errorCount > 0) {
      summaryParts.push(`ошибок: ${result.errorCount}`);
    }

    get().pushFeedback(
      result.errorCount > 0 ? 'warning' : 'success',
      'Импорт источников завершён',
      summaryParts.join(' · ') +
        (result.errors.length > 0 ? ` (${result.errors.join('; ')})` : '')
    );
  },

  pushFeedback: (level, title, details) => {
    const projectId = get().activeProjectId ?? 'global';
    const entry: SourcesFeedbackEntry = {
      id: createSourceId('fb'),
      projectId,
      level,
      title,
      details,
      createdAt: new Date().toISOString(),
    };
    set((prev) => ({
      feedbackEntries: [entry, ...prev.feedbackEntries].slice(0, 50),
    }));
  },

  clearFeedback: () => {
    set({ feedbackEntries: [] });
  },
}));
