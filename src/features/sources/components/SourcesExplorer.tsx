import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Pencil,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SourceDataset, SourceFile, SourceFolder } from '@/entities/source/types';
import {
  DeleteSourceConfirmDialog,
  type DeleteSourceConfirmTarget,
} from '@/features/sources/components/SourceTreeDialogs';
import {
  matchesDatasetInExplorer,
  matchesFileInExplorer,
  parseSourceSearchQuery,
} from '@/features/sources/lib/searchParser';
import { useExplorerMarqueeSelection } from '@/features/workspace/useExplorerMarqueeSelection';
import {
  clearWorkspaceDragData,
  writeWorkspaceDragData,
} from '@/features/workspace/workspaceDrag';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSubmenu,
  ControlledContextMenu,
} from '@/shared/ui/ContextMenu';
import { IconButton } from '@/shared/ui/IconButton';
import { useSourcesStore, type BatchTreeNodeRef } from '@/store/sourcesStore';

type NodeKind = 'folder' | 'file' | 'dataset';

function makeNodeKey(kind: NodeKind, id: string): string {
  return `${kind}:${id}`;
}

function parseNodeKey(key: string): { kind: NodeKind; id: string } | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon) as NodeKind;
  const id = key.slice(colon + 1);
  if ((kind === 'folder' || kind === 'file' || kind === 'dataset') && id) {
    return { kind, id };
  }
  return null;
}

const INVALID_NAME_REGEX = /[\\/:*?"<>|]/;
const SUPPORTED_EXT_REGEX = /\.(xlsx|xls|csv)$/i;

function hasInvalidNameChars(value: string): boolean {
  if (INVALID_NAME_REGEX.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 32) return true;
  }
  return false;
}

function validateFolderName(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Название не может быть пустым.' };
  }
  if (hasInvalidNameChars(trimmed)) {
    return { ok: false, error: 'Недопустимые символы в названии.' };
  }
  if (trimmed.length > 64) {
    return { ok: false, error: 'Максимум 64 символа.' };
  }
  return { ok: true, value: trimmed };
}

function validateAndNormalizeFileName(
  raw: string,
  originalExtension: SourceFile['extension']
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Имя файла не может быть пустым.' };
  }
  if (hasInvalidNameChars(trimmed)) {
    return { ok: false, error: 'Недопустимые символы в имени файла.' };
  }

  let finalName: string;
  if (SUPPORTED_EXT_REGEX.test(trimmed)) {
    const stem = trimmed.replace(SUPPORTED_EXT_REGEX, '').trim();
    if (!stem) {
      return { ok: false, error: 'Укажите имя файла перед расширением.' };
    }
    finalName = `${stem}${trimmed.slice(trimmed.lastIndexOf('.')).toLowerCase()}`;
  } else {
    finalName = `${trimmed}.${originalExtension}`;
  }

  if (finalName.length > 96) {
    return { ok: false, error: 'Максимум 96 символов.' };
  }
  return { ok: true, value: finalName };
}

function collectFolderDescendantIds(folderId: string, folders: SourceFolder[]): Set<string> {
  const result = new Set<string>([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

type VisibleTreeRow =
  | {
      type: 'inline-create';
      key: string;
      parentId: string | null;
      depth: number;
    }
  | {
      type: 'folder';
      key: string;
      folder: SourceFolder;
      depth: number;
      parentKey: string | null;
      isExpanded: boolean;
      hasChildren: boolean;
    }
  | {
      type: 'file';
      key: string;
      file: SourceFile;
      depth: number;
      parentKey: string | null;
      isExpanded: boolean;
      datasets: SourceDataset[];
    }
  | {
      type: 'dataset';
      key: string;
      dataset: SourceDataset;
      file: SourceFile;
      depth: number;
      parentKey: string;
    };

type ContextTarget =
  | { kind: 'root' }
  | { kind: 'folder'; folder: SourceFolder }
  | { kind: 'file'; file: SourceFile }
  | { kind: 'dataset'; dataset: SourceDataset; file: SourceFile }
  | { kind: 'multi'; keys: string[] };

interface InlineNameInputProps {
  initialValue: string;
  placeholder: string;
  selectStemOnly?: boolean;
  ariaLabel: string;
  validate: (raw: string) => { ok: true; value: string } | { ok: false; error: string };
  onCommit: (value: string) => void;
  onCancel: () => void;
}

function InlineNameInput({
  initialValue,
  placeholder,
  selectStemOnly = false,
  ariaLabel,
  validate,
  onCommit,
  onCancel,
}: InlineNameInputProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (selectStemOnly) {
      const dot = initialValue.lastIndexOf('.');
      el.setSelectionRange(0, dot > 0 ? dot : initialValue.length);
    } else {
      el.select();
    }
  }, [initialValue, selectStemOnly]);

  const tryCommit = (cancelIfEmpty: boolean) => {
    if (finishedRef.current) return;
    if (cancelIfEmpty && value.trim().length === 0) {
      finishedRef.current = true;
      onCancel();
      return;
    }
    const res = validate(value);
    if (!res.ok) {
      if (cancelIfEmpty) {
        finishedRef.current = true;
        onCancel();
        return;
      }
      setError(res.error);
      inputRef.current?.focus();
      return;
    }
    finishedRef.current = true;
    onCommit(res.value);
  };

  const handleCancel = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onCancel();
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={Boolean(error)}
      title={error ?? undefined}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        setValue(e.target.value);
        if (error) setError(null);
      }}
      onBlur={() => tryCommit(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          tryCommit(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handleCancel();
        }
      }}
      className={cn(
        'h-5 min-w-0 flex-1 border-0 bg-transparent p-0 text-xs outline-none placeholder:text-text-muted',
        error
          ? 'text-[var(--status-danger-text)] underline decoration-[var(--status-danger-text)] underline-offset-2'
          : 'text-text-primary'
      )}
    />
  );
}

export function SourcesExplorerHeaderActions() {
  const selection = useSourcesStore((state) => state.selection);
  const folders = useSourcesStore((state) => state.folders);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const startInlineCreateFolder = useSourcesStore((state) => state.startInlineCreateFolder);
  const requestNativeFilePicker = useSourcesStore((state) => state.requestNativeFilePicker);

  const targetFolderId = useMemo(() => {
    if (selection.type === 'folder' && folders.some((f) => f.id === selection.folderId)) {
      return selection.folderId;
    }
    if (selection.type === 'file') {
      return files.find((f) => f.id === selection.fileId)?.folderId ?? null;
    }
    if (selection.type === 'dataset') {
      const ds = datasets.find((d) => d.id === selection.datasetId);
      if (ds) {
        return files.find((f) => f.id === ds.fileId)?.folderId ?? null;
      }
    }
    return null;
  }, [selection, folders, files, datasets]);

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <IconButton
        size="xs"
        variant="ghost"
        label="Новая папка"
        icon={<FolderPlus className="h-3.5 w-3.5" />}
        onClick={() => startInlineCreateFolder(targetFolderId)}
      />
      <IconButton
        size="xs"
        variant="ghost"
        label="Импортировать файлы"
        icon={<Upload className="h-3.5 w-3.5" />}
        onClick={() => requestNativeFilePicker(targetFolderId)}
      />
    </div>
  );
}

export function SourcesExplorer() {
  const loading = useSourcesStore((state) => state.loading);
  const loadError = useSourcesStore((state) => state.loadError);
  const folders = useSourcesStore((state) => state.folders);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const expandedFolderIds = useSourcesStore((state) => state.expandedFolderIds);
  const expandedFileIds = useSourcesStore((state) => state.expandedFileIds);
  const selection = useSourcesStore((state) => state.selection);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const searchQuery = useSourcesStore((state) => state.searchQuery);
  const inlineAction = useSourcesStore((state) => state.inlineAction);

  const toggleFolderExpanded = useSourcesStore((state) => state.toggleFolderExpanded);
  const setFolderExpanded = useSourcesStore((state) => state.setFolderExpanded);
  const toggleFileExpanded = useSourcesStore((state) => state.toggleFileExpanded);
  const setFileExpanded = useSourcesStore((state) => state.setFileExpanded);
  const setSelection = useSourcesStore((state) => state.setSelection);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const openDatasetTabs = useSourcesStore((state) => state.openDatasetTabs);
  const startInlineCreateFolder = useSourcesStore((state) => state.startInlineCreateFolder);
  const startInlineRenameFolder = useSourcesStore((state) => state.startInlineRenameFolder);
  const startInlineRenameFile = useSourcesStore((state) => state.startInlineRenameFile);
  const clearInlineAction = useSourcesStore((state) => state.clearInlineAction);
  const createFolder = useSourcesStore((state) => state.createFolder);
  const renameFolder = useSourcesStore((state) => state.renameFolder);
  const renameFile = useSourcesStore((state) => state.renameFile);
  const batchMoveNodes = useSourcesStore((state) => state.batchMoveNodes);
  const batchDeleteNodes = useSourcesStore((state) => state.batchDeleteNodes);
  const openImportDialog = useSourcesStore((state) => state.openImportDialog);
  const requestNativeFilePicker = useSourcesStore((state) => state.requestNativeFilePicker);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [isTreeFocused, setIsTreeFocused] = useState(false);
  const anchorKeyRef = useRef<string | null>(null);

  const [draggedNodes, setDraggedNodes] = useState<Array<{ kind: 'folder' | 'file'; id: string }>>(
    []
  );
  const [dropTargetId, setDropTargetId] = useState<string | '__root__' | null>(null);

  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState<ContextTarget>({ kind: 'root' });
  const [contextAnchor, setContextAnchor] = useState<Element | null>(null);
  const [contextHighlightKey, setContextHighlightKey] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    dialog: DeleteSourceConfirmTarget;
    nodes: BatchTreeNodeRef[];
  } | null>(null);

  const treeContainerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const parsedSearch = useMemo(() => parseSourceSearchQuery(searchQuery), [searchQuery]);

  const datasetsByFileId = useMemo(() => {
    const map = new Map<string, SourceDataset[]>();
    for (const ds of datasets) {
      const list = map.get(ds.fileId) ?? [];
      list.push(ds);
      map.set(ds.fileId, list);
    }
    return map;
  }, [datasets]);

  const visibleMaps = useMemo(() => {
    if (!parsedSearch.hasActiveConditions) {
      return {
        folderIds: new Set(folders.map((f) => f.id)),
        fileIds: new Set(files.map((f) => f.id)),
        datasetIds: new Set(datasets.map((d) => d.id)),
      };
    }

    const visibleFileIds = new Set<string>();
    const visibleDatasetIds = new Set<string>();
    const visibleFolderIds = new Set<string>();
    const folderParentMap = new Map(folders.map((f) => [f.id, f.parentId]));

    const markAncestors = (folderId: string | null) => {
      let cursor = folderId;
      while (cursor) {
        visibleFolderIds.add(cursor);
        cursor = folderParentMap.get(cursor) ?? null;
      }
    };

    for (const file of files) {
      const fileDatasets = datasetsByFileId.get(file.id) ?? [];
      if (matchesFileInExplorer(file, fileDatasets, parsedSearch)) {
        visibleFileIds.add(file.id);
        markAncestors(file.folderId);
        for (const ds of fileDatasets) {
          if (matchesDatasetInExplorer(ds, file, parsedSearch)) {
            visibleDatasetIds.add(ds.id);
          }
        }
      }
    }

    if (
      parsedSearch.fileFilters.length === 0 &&
      parsedSearch.sheetFilters.length === 0 &&
      parsedSearch.columnFilters.length === 0 &&
      !parsedSearch.isEmpty &&
      !parsedSearch.isNotEmpty
    ) {
      for (const folder of folders) {
        const nameLower = folder.name.toLowerCase();
        const matchesPlain =
          parsedSearch.textTerms.every((t) => nameLower.includes(t)) &&
          parsedSearch.phrases.every((p) => nameLower.includes(p));
        if (matchesPlain) {
          markAncestors(folder.id);
        }
      }
    }

    return {
      folderIds: visibleFolderIds,
      fileIds: visibleFileIds,
      datasetIds: visibleDatasetIds,
    };
  }, [parsedSearch, folders, files, datasets, datasetsByFileId]);

  const visibleRows = useMemo<VisibleTreeRow[]>(() => {
    const rows: VisibleTreeRow[] = [];
    const folderHasChildren = new Set<string>();
    const childFoldersByParent = new Map<string | null, SourceFolder[]>();
    const childFilesByParent = new Map<string | null, SourceFile[]>();

    for (const f of folders) {
      if (f.parentId) folderHasChildren.add(f.parentId);
      if (!visibleMaps.folderIds.has(f.id)) continue;
      const list = childFoldersByParent.get(f.parentId) ?? [];
      list.push(f);
      childFoldersByParent.set(f.parentId, list);
    }

    for (const f of files) {
      if (f.folderId) folderHasChildren.add(f.folderId);
      if (!visibleMaps.fileIds.has(f.id)) continue;
      const list = childFilesByParent.get(f.folderId) ?? [];
      list.push(f);
      childFilesByParent.set(f.folderId, list);
    }

    const appendBranch = (parentId: string | null, depth: number, parentKey: string | null) => {
      if (inlineAction?.mode === 'create-folder' && inlineAction.parentId === parentId) {
        rows.push({
          type: 'inline-create',
          key: `inline-create:${parentId ?? 'root'}:${inlineAction.requestId}`,
          parentId,
          depth,
        });
      }

      const childFolders = childFoldersByParent.get(parentId) ?? [];
      const childFiles = childFilesByParent.get(parentId) ?? [];

      for (const folder of childFolders) {
        const folderKey = makeNodeKey('folder', folder.id);
        const isExpanded =
          parsedSearch.hasActiveConditions ||
          Boolean(expandedFolderIds[folder.id]) ||
          (inlineAction?.mode === 'create-folder' && inlineAction.parentId === folder.id);

        rows.push({
          type: 'folder',
          key: folderKey,
          folder,
          depth,
          parentKey,
          isExpanded,
          hasChildren: folderHasChildren.has(folder.id),
        });

        if (isExpanded) {
          appendBranch(folder.id, depth + 1, folderKey);
        }
      }

      for (const file of childFiles) {
        const fileKey = makeNodeKey('file', file.id);
        const fileDatasets = (datasetsByFileId.get(file.id) ?? []).filter((d) =>
          visibleMaps.datasetIds.has(d.id)
        );
        const isCsv = file.extension === 'csv';
        const isExpanded =
          !isCsv && (parsedSearch.hasActiveConditions || Boolean(expandedFileIds[file.id]));

        rows.push({
          type: 'file',
          key: fileKey,
          file,
          depth,
          parentKey,
          isExpanded,
          datasets: fileDatasets,
        });

        if (!isCsv && isExpanded) {
          for (const ds of fileDatasets) {
            rows.push({
              type: 'dataset',
              key: makeNodeKey('dataset', ds.id),
              dataset: ds,
              file,
              depth: depth + 1,
              parentKey: fileKey,
            });
          }
        }
      }
    };

    appendBranch(null, 0, null);
    return rows;
  }, [
    inlineAction,
    folders,
    files,
    visibleMaps,
    parsedSearch.hasActiveConditions,
    expandedFolderIds,
    expandedFileIds,
    datasetsByFileId,
  ]);

  // Keep selectedKeys pruned when items are deleted
  const existingNodeKeysSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of folders) set.add(makeNodeKey('folder', f.id));
    for (const f of files) set.add(makeNodeKey('file', f.id));
    for (const d of datasets) set.add(makeNodeKey('dataset', d.id));
    return set;
  }, [folders, files, datasets]);

  const effectiveSelectedKeys = useMemo(
    () => selectedKeys.filter((k) => existingNodeKeysSet.has(k)),
    [selectedKeys, existingNodeKeysSet]
  );

  // Sync store selection when external selection changes (e.g., tab click or folder create)
  const storeSelectionKey = useMemo(() => {
    if (selection.type === 'folder') return makeNodeKey('folder', selection.folderId);
    if (selection.type === 'file') return makeNodeKey('file', selection.fileId);
    if (selection.type === 'dataset') return makeNodeKey('dataset', selection.datasetId);
    return null;
  }, [selection]);

  const activeSelectionKeys = useMemo(() => {
    if (effectiveSelectedKeys.length > 1) return effectiveSelectedKeys;
    if (storeSelectionKey && existingNodeKeysSet.has(storeSelectionKey)) {
      return [storeSelectionKey];
    }
    return effectiveSelectedKeys;
  }, [effectiveSelectedKeys, storeSelectionKey, existingNodeKeysSet]);

  const activeFocusedKey =
    focusedKey && existingNodeKeysSet.has(focusedKey) ? focusedKey : storeSelectionKey;

  const selectableRowOrder = useMemo(
    () =>
      visibleRows
        .filter(
          (r): r is Exclude<VisibleTreeRow, { type: 'inline-create' }> =>
            r.type !== 'inline-create'
        )
        .map((r) => r.key),
    [visibleRows]
  );

  const { marqueeBox, handleContainerMouseDown, consumeSuppressedClick } =
    useExplorerMarqueeSelection({
      scrollContainerRef,
      rowElementsRef,
      rowOrder: selectableRowOrder,
      activeSelectionKeys,
      onApplySelection: (keys, nextAnchor, nextFocused) => {
        setSelectedKeys(keys);
        setFocusedKey(nextFocused);
        anchorKeyRef.current = nextAnchor;
        if (keys.length === 1 && keys[0]) {
          const parsed = parseNodeKey(keys[0]);
          if (parsed?.kind === 'folder') {
            setSelection({ type: 'folder', folderId: parsed.id });
          } else if (parsed?.kind === 'file') {
            setSelection({ type: 'file', fileId: parsed.id });
          } else if (parsed?.kind === 'dataset') {
            setSelection({ type: 'dataset', datasetId: parsed.id });
          }
        } else {
          setSelection({ type: 'none' });
        }
      },
    });

  const selectSingleNode = (nodeKey: string) => {
    const parsed = parseNodeKey(nodeKey);
    if (!parsed) return;
    setSelectedKeys([nodeKey]);
    setFocusedKey(nodeKey);
    anchorKeyRef.current = nodeKey;

    if (parsed.kind === 'folder') {
      setSelection({ type: 'folder', folderId: parsed.id });
    } else if (parsed.kind === 'file') {
      setSelection({ type: 'file', fileId: parsed.id });
    } else {
      setSelection({ type: 'dataset', datasetId: parsed.id });
    }
  };

  const clearTreeSelection = () => {
    setSelectedKeys([]);
    setFocusedKey(null);
    anchorKeyRef.current = null;
    setSelection({ type: 'none' });
  };

  const handleNodeClick = (
    row: Exclude<VisibleTreeRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    if (consumeSuppressedClick()) return;
    treeContainerRef.current?.focus({ preventScroll: true });
    const selectableOrder = selectableRowOrder;

    if (event.shiftKey && anchorKeyRef.current) {
      const anchorIdx = selectableOrder.indexOf(anchorKeyRef.current);
      const targetIdx = selectableOrder.indexOf(row.key);
      if (anchorIdx >= 0 && targetIdx >= 0) {
        const start = Math.min(anchorIdx, targetIdx);
        const end = Math.max(anchorIdx, targetIdx);
        const range = selectableOrder.slice(start, end + 1);
        setSelectedKeys(range);
        setFocusedKey(row.key);
        if (range.length === 1) {
          selectSingleNode(row.key);
        } else {
          setSelection({ type: 'none' });
        }
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      const base = activeSelectionKeys;
      const exists = base.includes(row.key);
      const next = exists ? base.filter((k) => k !== row.key) : [...base, row.key];
      setSelectedKeys(next);
      setFocusedKey(row.key);
      anchorKeyRef.current = row.key;
      if (next.length === 1 && next[0]) {
        const parsed = parseNodeKey(next[0]);
        if (parsed?.kind === 'folder') setSelection({ type: 'folder', folderId: parsed.id });
        else if (parsed?.kind === 'file') setSelection({ type: 'file', fileId: parsed.id });
        else if (parsed?.kind === 'dataset') setSelection({ type: 'dataset', datasetId: parsed.id });
      } else {
        setSelection({ type: 'none' });
      }
      return;
    }

    if (row.type === 'folder') {
      selectSingleNode(row.key);
      if (event.detail <= 1) {
        toggleFolderExpanded(row.folder.id);
      }
    } else if (row.type === 'file') {
      if (row.file.extension === 'csv') {
        const firstDs = row.datasets[0];
        if (firstDs) {
          setSelectedKeys([row.key]);
          setFocusedKey(row.key);
          anchorKeyRef.current = row.key;
          openDatasetTab(firstDs.id);
        } else {
          selectSingleNode(row.key);
        }
      } else if (event.detail <= 1) {
        if (!row.isExpanded) {
          const firstDs = row.datasets[0];
          if (firstDs) {
            const dsKey = makeNodeKey('dataset', firstDs.id);
            setSelectedKeys([dsKey]);
            setFocusedKey(dsKey);
            anchorKeyRef.current = dsKey;
            openDatasetTab(firstDs.id);
          } else {
            selectSingleNode(row.key);
            setFileExpanded(row.file.id, true);
          }
        } else {
          selectSingleNode(row.key);
          setFileExpanded(row.file.id, false);
        }
      }
    } else if (row.type === 'dataset') {
      setSelectedKeys([row.key]);
      setFocusedKey(row.key);
      anchorKeyRef.current = row.key;
      openDatasetTab(row.dataset.id);
    }
  };

  const handleNodeDoubleClick = (
    row: Exclude<VisibleTreeRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    event.stopPropagation();
    if (row.type === 'folder') {
      startInlineRenameFolder(row.folder.id);
    } else if (row.type === 'file') {
      startInlineRenameFile(row.file.id);
    } else if (row.type === 'dataset') {
      openDatasetTab(row.dataset.id);
    }
  };

  const requestDeleteForKeys = (keys: string[]) => {
    if (keys.length === 0) return;

    const refs: BatchTreeNodeRef[] = [];
    for (const k of keys) {
      const parsed = parseNodeKey(k);
      if (parsed) refs.push(parsed);
    }
    if (refs.length === 0) return;

    if (refs.length === 1) {
      const only = refs[0]!;
      if (only.kind === 'folder') {
        const folder = folders.find((f) => f.id === only.id);
        if (!folder) return;
        const subtreeIds = collectFolderDescendantIds(folder.id, folders);
        const affectedFiles = files.filter((f) => f.folderId && subtreeIds.has(f.folderId));
        const affectedDatasets = affectedFiles.reduce(
          (sum, f) => sum + (datasetsByFileId.get(f.id)?.length ?? 0),
          0
        );
        setPendingDelete({
          dialog: {
            kind: 'folder',
            name: folder.name,
            affectedFilesCount: affectedFiles.length,
            affectedDatasetsCount: affectedDatasets,
          },
          nodes: refs,
        });
        return;
      }

      if (only.kind === 'file') {
        const file = files.find((f) => f.id === only.id);
        if (!file) return;
        setPendingDelete({
          dialog: {
            kind: 'file',
            name: file.name,
            affectedDatasetsCount: (datasetsByFileId.get(file.id) ?? []).length,
          },
          nodes: refs,
        });
        return;
      }

      const ds = datasets.find((d) => d.id === only.id);
      if (!ds) return;
      const parentFile = files.find((f) => f.id === ds.fileId);
      setPendingDelete({
        dialog: {
          kind: 'dataset',
          name: ds.name,
          fileName: parentFile?.name ?? 'Источник',
        },
        nodes: refs,
      });
      return;
    }

    const foldersCount = refs.filter((r) => r.kind === 'folder').length;
    const filesCount = refs.filter((r) => r.kind === 'file').length;
    const datasetsCount = refs.filter((r) => r.kind === 'dataset').length;
    setPendingDelete({
      dialog: {
        kind: 'multi',
        foldersCount,
        filesCount,
        datasetsCount,
      },
      nodes: refs,
    });
  };

  const buildContextTargetForKey = (nodeKey: string | null): ContextTarget => {
    if (!nodeKey) {
      return { kind: 'root' };
    }
    if (activeSelectionKeys.length > 1 && activeSelectionKeys.includes(nodeKey)) {
      return { kind: 'multi', keys: activeSelectionKeys };
    }
    const parsed = parseNodeKey(nodeKey);
    if (!parsed) return { kind: 'root' };

    if (parsed.kind === 'folder') {
      const folder = folders.find((f) => f.id === parsed.id);
      return folder ? { kind: 'folder', folder } : { kind: 'root' };
    }
    if (parsed.kind === 'file') {
      const file = files.find((f) => f.id === parsed.id);
      return file ? { kind: 'file', file } : { kind: 'root' };
    }
    const dataset = datasets.find((d) => d.id === parsed.id);
    const file = dataset ? files.find((f) => f.id === dataset.fileId) : undefined;
    return dataset && file ? { kind: 'dataset', dataset, file } : { kind: 'root' };
  };

  const prepareContextForKey = (nodeKey: string | null, anchorElement: Element | null) => {
    setContextHighlightKey(nodeKey);
    setContextTarget(buildContextTargetForKey(nodeKey));
    setContextAnchor(anchorElement);
  };

  const handleTreeContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    const targetEl = event.target instanceof Element ? event.target : null;
    const nodeEl = targetEl?.closest<HTMLElement>('[data-node-key]');
    const nodeKey = nodeEl?.dataset.nodeKey ?? null;
    prepareContextForKey(nodeKey, null);
  };

  const handleTreeTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const targetEl = event.target instanceof Element ? event.target : null;
    const nodeEl = targetEl?.closest<HTMLElement>('[data-node-key]');
    const nodeKey = nodeEl?.dataset.nodeKey ?? null;
    prepareContextForKey(nodeKey, null);
  };

  const handleTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const targetEl = event.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' ||
        targetEl.tagName === 'TEXTAREA' ||
        targetEl.tagName === 'SELECT' ||
        targetEl.isContentEditable)
    ) {
      return;
    }

    const selectableRows = visibleRows.filter(
      (r): r is Exclude<VisibleTreeRow, { type: 'inline-create' }> => r.type !== 'inline-create'
    );
    if (selectableRows.length === 0) {
      if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
        event.preventDefault();
        prepareContextForKey(null, treeContainerRef.current);
        setContextMenuOpen(true);
      }
      return;
    }

    const currentIdx = activeFocusedKey
      ? selectableRows.findIndex((r) => r.key === activeFocusedKey)
      : -1;
    const currentRow = currentIdx >= 0 ? selectableRows[currentIdx] : undefined;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIdx = currentIdx < 0 ? 0 : Math.min(selectableRows.length - 1, currentIdx + 1);
      const nextRow = selectableRows[nextIdx];
      if (!nextRow) return;
      if (event.shiftKey && anchorKeyRef.current) {
        const anchorIdx = selectableRows.findIndex((r) => r.key === anchorKeyRef.current);
        if (anchorIdx >= 0) {
          const start = Math.min(anchorIdx, nextIdx);
          const end = Math.max(anchorIdx, nextIdx);
          setSelectedKeys(selectableRows.slice(start, end + 1).map((r) => r.key));
          setFocusedKey(nextRow.key);
          return;
        }
      }
      setFocusedKey(nextRow.key);
      rowElementsRef.current.get(nextRow.key)?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIdx = currentIdx < 0 ? selectableRows.length - 1 : Math.max(0, currentIdx - 1);
      const prevRow = selectableRows[prevIdx];
      if (!prevRow) return;
      if (event.shiftKey && anchorKeyRef.current) {
        const anchorIdx = selectableRows.findIndex((r) => r.key === anchorKeyRef.current);
        if (anchorIdx >= 0) {
          const start = Math.min(anchorIdx, prevIdx);
          const end = Math.max(anchorIdx, prevIdx);
          setSelectedKeys(selectableRows.slice(start, end + 1).map((r) => r.key));
          setFocusedKey(prevRow.key);
          return;
        }
      }
      setFocusedKey(prevRow.key);
      rowElementsRef.current.get(prevRow.key)?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if (event.key === 'ArrowRight' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder') {
        if (!currentRow.isExpanded) {
          setFolderExpanded(currentRow.folder.id, true);
        } else if (selectableRows[currentIdx + 1]?.parentKey === currentRow.key) {
          const childKey = selectableRows[currentIdx + 1]!.key;
          setFocusedKey(childKey);
          rowElementsRef.current.get(childKey)?.scrollIntoView({ block: 'nearest' });
        }
      } else if (currentRow.type === 'file' && currentRow.file.extension !== 'csv') {
        if (!currentRow.isExpanded) {
          setFileExpanded(currentRow.file.id, true);
        } else if (selectableRows[currentIdx + 1]?.parentKey === currentRow.key) {
          const childKey = selectableRows[currentIdx + 1]!.key;
          setFocusedKey(childKey);
          rowElementsRef.current.get(childKey)?.scrollIntoView({ block: 'nearest' });
        }
      }
      return;
    }

    if (event.key === 'ArrowLeft' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder' && currentRow.isExpanded) {
        setFolderExpanded(currentRow.folder.id, false);
      } else if (
        currentRow.type === 'file' &&
        currentRow.file.extension !== 'csv' &&
        currentRow.isExpanded
      ) {
        setFileExpanded(currentRow.file.id, false);
      } else if (currentRow.parentKey) {
        setFocusedKey(currentRow.parentKey);
        rowElementsRef.current.get(currentRow.parentKey)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }

    if (event.key === ' ' && currentRow) {
      event.preventDefault();
      selectSingleNode(currentRow.key);
      return;
    }

    if (event.key === 'Enter' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder') {
        selectSingleNode(currentRow.key);
        toggleFolderExpanded(currentRow.folder.id);
      } else if (currentRow.type === 'file') {
        if (currentRow.datasets[0]) {
          if (currentRow.file.extension !== 'csv' && !currentRow.isExpanded) {
            const dsKey = makeNodeKey('dataset', currentRow.datasets[0].id);
            setSelectedKeys([dsKey]);
            setFocusedKey(dsKey);
            anchorKeyRef.current = dsKey;
            openDatasetTab(currentRow.datasets[0].id);
          } else {
            selectSingleNode(currentRow.key);
            openDatasetTab(currentRow.datasets[0].id);
          }
        } else if (currentRow.file.extension !== 'csv') {
          selectSingleNode(currentRow.key);
          toggleFileExpanded(currentRow.file.id);
        }
      } else if (currentRow.type === 'dataset') {
        setSelectedKeys([currentRow.key]);
        setFocusedKey(currentRow.key);
        anchorKeyRef.current = currentRow.key;
        openDatasetTab(currentRow.dataset.id);
      }
      return;
    }

    if (event.key === 'F2' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder') {
        startInlineRenameFolder(currentRow.folder.id);
      } else if (currentRow.type === 'file') {
        startInlineRenameFile(currentRow.file.id);
      }
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (activeSelectionKeys.length > 0) {
        event.preventDefault();
        requestDeleteForKeys(activeSelectionKeys);
      }
      return;
    }

    if (event.key === 'Escape') {
      if (contextMenuOpen) {
        setContextMenuOpen(false);
        return;
      }
      if (inlineAction) {
        clearInlineAction();
        return;
      }
      if (activeSelectionKeys.length > 1) {
        event.preventDefault();
        if (activeFocusedKey) selectSingleNode(activeFocusedKey);
        else clearTreeSelection();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      const allKeys = selectableRows.map((r) => r.key);
      setSelectedKeys(allKeys);
      setFocusedKey(allKeys[allKeys.length - 1] ?? null);
      anchorKeyRef.current = allKeys[0] ?? null;
      if (allKeys.length === 1 && allKeys[0]) {
        const parsed = parseNodeKey(allKeys[0]);
        if (parsed?.kind === 'folder') setSelection({ type: 'folder', folderId: parsed.id });
        else if (parsed?.kind === 'file') setSelection({ type: 'file', fileId: parsed.id });
        else if (parsed?.kind === 'dataset') setSelection({ type: 'dataset', datasetId: parsed.id });
      } else {
        setSelection({ type: 'none' });
      }
      return;
    }

    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
      event.preventDefault();
      const targetKey = activeFocusedKey ?? null;
      const anchorEl = targetKey
        ? rowElementsRef.current.get(targetKey) ?? treeContainerRef.current
        : treeContainerRef.current;
      prepareContextForKey(targetKey, anchorEl);
      setContextMenuOpen(true);
    }
  };

  const canDropInternalToFolder = (targetFolderId: string | null): boolean => {
    if (draggedNodes.length === 0) return false;
    const parentById = new Map(folders.map((f) => [f.id, f.parentId]));
    const isDescendantOrSelf = (candidateId: string, ancestorId: string): boolean => {
      let cur: string | null = candidateId;
      while (cur) {
        if (cur === ancestorId) return true;
        cur = parentById.get(cur) ?? null;
      }
      return false;
    };

    for (const node of draggedNodes) {
      if (node.kind === 'folder') {
        if (node.id === targetFolderId) return false;
        if (targetFolderId && isDescendantOrSelf(targetFolderId, node.id)) return false;
      }
    }

    // Check if at least one dragged node would actually change its parent
    return draggedNodes.some((node) => {
      if (node.kind === 'folder') {
        return folders.find((f) => f.id === node.id)?.parentId !== targetFolderId;
      }
      return files.find((f) => f.id === node.id)?.folderId !== targetFolderId;
    });
  };

  const handleDropToTarget = (
    event: DragEvent<HTMLElement>,
    targetFolderId: string | null
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTargetId(null);
    clearWorkspaceDragData();

    const droppedExternalFiles = Array.from(event.dataTransfer.files ?? []);
    if (droppedExternalFiles.length > 0) {
      setDraggedNodes([]);
      openImportDialog(targetFolderId, droppedExternalFiles);
      return;
    }

    if (draggedNodes.length > 0 && canDropInternalToFolder(targetFolderId)) {
      void batchMoveNodes(draggedNodes, targetFolderId);
    }
    setDraggedNodes([]);
  };

  const startInternalDrag = (
    event: DragEvent<HTMLElement>,
    kind: NodeKind,
    id: string
  ) => {
    const key = makeNodeKey(kind, id);
    const keysToDrag =
      activeSelectionKeys.length > 1 && activeSelectionKeys.includes(key)
        ? activeSelectionKeys
        : [key];

    const parsedRefs = keysToDrag
      .map((k) => parseNodeKey(k))
      .filter((parsed): parsed is { kind: NodeKind; id: string } => parsed !== null);

    const nodesToDrag = parsedRefs.filter(
      (parsed): parsed is { kind: 'folder' | 'file'; id: string } =>
        parsed.kind === 'folder' || parsed.kind === 'file'
    );

    const datasetIds: string[] = [];
    const seenDatasets = new Set<string>();
    const pushDatasetId = (dsId: string) => {
      if (!seenDatasets.has(dsId)) {
        seenDatasets.add(dsId);
        datasetIds.push(dsId);
      }
    };

    for (const ref of parsedRefs) {
      if (ref.kind === 'dataset') {
        pushDatasetId(ref.id);
      } else if (ref.kind === 'file') {
        for (const ds of datasetsByFileId.get(ref.id) ?? []) {
          pushDatasetId(ds.id);
        }
      } else {
        const subtreeFolderIds = collectFolderDescendantIds(ref.id, folders);
        for (const f of files) {
          if (f.folderId && subtreeFolderIds.has(f.folderId)) {
            for (const ds of datasetsByFileId.get(f.id) ?? []) {
              pushDatasetId(ds.id);
            }
          }
        }
      }
    }

    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', key);
    if (datasetIds.length > 0) {
      writeWorkspaceDragData(event, {
        section: 'sources',
        kind: 'datasets',
        datasetIds,
      });
    }
    setDraggedNodes(nodesToDrag);
  };

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-xs text-text-muted">
        Загрузка источников…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs text-[var(--status-danger-text)]">
        {loadError}
      </div>
    );
  }

  const hasAnySources =
    folders.length > 0 || files.length > 0 || inlineAction?.mode === 'create-folder';
  const hasVisibleMatch = visibleRows.length > 0;

  const buildOrderedFolderTargets = (excludedFolderIds: Set<string>) => {
    const byParent = new Map<string | null, SourceFolder[]>();
    for (const f of folders) {
      if (excludedFolderIds.has(f.id)) continue;
      const list = byParent.get(f.parentId) ?? [];
      list.push(f);
      byParent.set(f.parentId, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }
    const ordered: Array<{ folder: SourceFolder; depth: number }> = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const f of byParent.get(parentId) ?? []) {
        ordered.push({ folder: f, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 0);
    return ordered;
  };

  const renderMultiSelectionMenuItems = (keys: string[]) => {
    const movableNodes: Array<{ kind: 'folder' | 'file'; id: string }> = [];
    const excludedFolderIds = new Set<string>();
    const openableDatasetIds: string[] = [];
    const seenDatasets = new Set<string>();

    const pushDatasetId = (id: string) => {
      if (!seenDatasets.has(id)) {
        seenDatasets.add(id);
        openableDatasetIds.push(id);
      }
    };

    for (const k of keys) {
      const parsed = parseNodeKey(k);
      if (!parsed) continue;
      if (parsed.kind === 'folder') {
        movableNodes.push({ kind: 'folder', id: parsed.id });
        for (const id of collectFolderDescendantIds(parsed.id, folders)) {
          excludedFolderIds.add(id);
        }
      } else if (parsed.kind === 'file') {
        movableNodes.push({ kind: 'file', id: parsed.id });
        for (const ds of datasetsByFileId.get(parsed.id) ?? []) {
          pushDatasetId(ds.id);
        }
      } else {
        pushDatasetId(parsed.id);
      }
    }

    const folderTargets = buildOrderedFolderTargets(excludedFolderIds);
    const hasMovableToRoot = movableNodes.some((node) => {
      if (node.kind === 'folder') {
        return folders.find((f) => f.id === node.id)?.parentId !== null;
      }
      return files.find((f) => f.id === node.id)?.folderId !== null;
    });

    return (
      <>
        <ContextMenuLabel>Выбрано: {keys.length}</ContextMenuLabel>
        {openableDatasetIds.length > 0 && (
          <ContextMenuItem
            icon={<Table2 />}
            onClick={() => openDatasetTabs(openableDatasetIds)}
          >
            Открыть во вкладках ({openableDatasetIds.length})
          </ContextMenuItem>
        )}
        {movableNodes.length > 0 && (
          <ContextMenuSubmenu label="Переместить в…" icon={<FolderInput />}>
            <ContextMenuItem
              disabled={!hasMovableToRoot}
              icon={<Folder />}
              onClick={() => void batchMoveNodes(movableNodes, null)}
            >
              Корень проекта
            </ContextMenuItem>
            {folderTargets.length > 0 && <ContextMenuSeparator />}
            {folderTargets.map(({ folder, depth }) => (
              <ContextMenuItem
                key={folder.id}
                icon={<Folder />}
                onClick={() => void batchMoveNodes(movableNodes, folder.id)}
              >
                <span style={{ paddingLeft: `${depth * 0.625}rem` }}>{folder.name}</span>
              </ContextMenuItem>
            ))}
          </ContextMenuSubmenu>
        )}
        <ContextMenuItem icon={<X />} onClick={() => clearTreeSelection()}>
          Снять выделение
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          destructive
          icon={<Trash2 />}
          shortcut="Del"
          onClick={() => requestDeleteForKeys(keys)}
        >
          Удалить выбранные ({keys.length})
        </ContextMenuItem>
      </>
    );
  };

  const renderContextMenuContent = () => {
    if (contextTarget.kind === 'multi') {
      return renderMultiSelectionMenuItems(contextTarget.keys);
    }

    if (contextTarget.kind === 'folder') {
      const { folder } = contextTarget;
      const isExpanded = Boolean(expandedFolderIds[folder.id]);
      return (
        <>
          <ContextMenuItem
            icon={isExpanded ? <ChevronDown /> : <ChevronRight />}
            shortcut="Enter"
            onClick={() => toggleFolderExpanded(folder.id)}
          >
            {isExpanded ? 'Свернуть' : 'Открыть'}
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Upload />}
            onClick={() => requestNativeFilePicker(folder.id)}
          >
            Импортировать сюда…
          </ContextMenuItem>
          <ContextMenuItem
            icon={<FolderPlus />}
            onClick={() => startInlineCreateFolder(folder.id)}
          >
            Новая вложенная папка
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Pencil />}
            shortcut="F2"
            onClick={() => startInlineRenameFolder(folder.id)}
          >
            Переименовать
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys([makeNodeKey('folder', folder.id)])}
          >
            Удалить
          </ContextMenuItem>
        </>
      );
    }

    if (contextTarget.kind === 'file') {
      const { file } = contextTarget;
      const fileDatasets = datasetsByFileId.get(file.id) ?? [];
      const isCsv = file.extension === 'csv';
      const isExpanded = Boolean(expandedFileIds[file.id]);
      const firstDs = fileDatasets[0];

      return (
        <>
          {firstDs && (
            <ContextMenuItem
              icon={<Table2 />}
              shortcut="Enter"
              onClick={() => openDatasetTab(firstDs.id)}
            >
              {isCsv ? 'Открыть набор' : 'Открыть первый лист'}
            </ContextMenuItem>
          )}
          {!isCsv && (
            <ContextMenuItem
              icon={isExpanded ? <ChevronDown /> : <ChevronRight />}
              onClick={() => toggleFileExpanded(file.id)}
            >
              {isExpanded ? 'Свернуть листы' : 'Развернуть листы'}
            </ContextMenuItem>
          )}
          <ContextMenuItem
            icon={<Pencil />}
            shortcut="F2"
            onClick={() => startInlineRenameFile(file.id)}
          >
            Переименовать
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys([makeNodeKey('file', file.id)])}
          >
            Удалить
          </ContextMenuItem>
        </>
      );
    }

    if (contextTarget.kind === 'dataset') {
      const { dataset, file } = contextTarget;
      return (
        <>
          <ContextMenuItem
            icon={<Table2 />}
            shortcut="Enter"
            onClick={() => openDatasetTab(dataset.id)}
          >
            Открыть
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Table2 />}
            onClick={() => openDatasetTab(dataset.id)}
          >
            Открыть во вкладке
          </ContextMenuItem>
          <ContextMenuItem
            icon={<FileSpreadsheet />}
            onClick={() => {
              if (file.folderId) setFolderExpanded(file.folderId, true);
              const fileKey = makeNodeKey('file', file.id);
              selectSingleNode(fileKey);
              rowElementsRef.current.get(fileKey)?.scrollIntoView({ block: 'nearest' });
            }}
          >
            Показать родительский файл
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys([makeNodeKey('dataset', dataset.id)])}
          >
            Исключить из проекта
          </ContextMenuItem>
        </>
      );
    }

    // Root / empty area context menu
    return (
      <>
        {activeSelectionKeys.length > 1 && (
          <>
            {renderMultiSelectionMenuItems(activeSelectionKeys)}
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem icon={<Upload />} onClick={() => requestNativeFilePicker(null)}>
          Импортировать файлы…
        </ContextMenuItem>
        <ContextMenuItem icon={<FolderPlus />} onClick={() => startInlineCreateFolder(null)}>
          Новая папка
        </ContextMenuItem>
      </>
    );
  };

  return (
    <>
      <ControlledContextMenu
        open={contextMenuOpen}
        onOpenChange={(open) => {
          setContextMenuOpen(open);
          if (!open) {
            setContextAnchor(null);
            setContextHighlightKey(null);
          }
        }}
        anchor={contextAnchor}
        finalFocus={inlineAction ? false : undefined}
        trigger={
          <div
            ref={treeContainerRef}
            tabIndex={0}
            role="tree"
            aria-label="Дерево источников проекта"
            onFocus={() => setIsTreeFocused(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsTreeFocused(false);
              }
            }}
            onKeyDown={handleTreeKeyDown}
            onContextMenu={handleTreeContextMenu}
            onTouchStart={handleTreeTouchStart}
            onDragOver={(event) => {
              event.preventDefault();
              const isExternal = Array.from(event.dataTransfer.types).includes('Files');
              if (isExternal || canDropInternalToFolder(null)) {
                setDropTargetId('__root__');
              }
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDropTargetId(null);
              }
            }}
            onDrop={(event) => handleDropToTarget(event, null)}
            className={cn(
              'flex min-h-0 flex-1 flex-col overflow-hidden outline-none select-none',
              dropTargetId === '__root__' && 'bg-accent-subtle/15'
            )}
          >
            {!hasAnySources ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                  <Upload className="h-[1.125rem] w-[1.125rem]" />
                </div>
                <div className="mt-3 text-xs text-text-primary">
                  Источники не добавлены
                </div>
                <p className="mt-1 text-[0.6875rem] leading-relaxed text-text-secondary">
                  Перетащите файлы .xlsx, .xls, .csv сюда или запустите импорт.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => requestNativeFilePicker(null)}
                  >
                    Импортировать
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => startInlineCreateFolder(null)}
                  >
                    Новая папка
                  </Button>
                </div>
              </div>
            ) : !hasVisibleMatch ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
                <p className="text-xs text-text-secondary">
                  По текущему фильтру источники не найдены.
                </p>
              </div>
            ) : (
              <div
                ref={scrollContainerRef}
                onMouseDown={handleContainerMouseDown}
                onClick={(event) => {
                  if (consumeSuppressedClick()) return;
                  if (event.target === event.currentTarget) {
                    clearTreeSelection();
                  }
                }}
                className="relative min-h-0 flex-1 overflow-y-auto pt-1 pb-12"
              >
                {marqueeBox && (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${marqueeBox.left}px`,
                      top: `${marqueeBox.top}px`,
                      width: `${marqueeBox.width}px`,
                      height: `${marqueeBox.height}px`,
                    }}
                    className="pointer-events-none absolute z-20 rounded-[2px] border border-accent bg-accent/15"
                  />
                )}
                {visibleRows.map((row) => {
                  const indentGuides =
                    row.depth > 0
                      ? Array.from({ length: row.depth }, (_, level) => (
                          <span
                            key={level}
                            aria-hidden="true"
                            style={{ left: `${(6 + level * 14 + 8) / 16}rem` }}
                            className="pointer-events-none absolute top-0 bottom-0 w-px bg-border-subtle"
                          />
                        ))
                      : null;

                  if (row.type === 'inline-create') {
                    return (
                      <div
                        key={row.key}
                        style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                        className="relative flex h-7 items-center gap-1.5 pr-2 bg-surface"
                      >
                        {indentGuides}
                        <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <Folder className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                        <InlineNameInput
                          initialValue=""
                          placeholder="Название папки"
                          ariaLabel="Название новой папки"
                          validate={validateFolderName}
                          onCommit={(name) => {
                            clearInlineAction();
                            void createFolder(name, row.parentId);
                          }}
                          onCancel={() => clearInlineAction()}
                        />
                      </div>
                    );
                  }

                  const isSelected = activeSelectionKeys.includes(row.key);
                  const isContextTargeted = contextMenuOpen && contextHighlightKey === row.key;
                  const isKeyboardFocused =
                    isTreeFocused && !contextMenuOpen && activeFocusedKey === row.key;

                  if (row.type === 'folder') {
                    const { folder, isExpanded } = row;
                    const isRenaming =
                      inlineAction?.mode === 'rename-folder' &&
                      inlineAction.folderId === folder.id;
                    const isDropTarget = dropTargetId === folder.id;
                    const isActiveRow = isDropTarget || isSelected;
                    const isMultiSelected = activeSelectionKeys.length > 1 && isSelected;

                    return (
                      <div
                        key={row.key}
                        ref={(el) => {
                          if (el) rowElementsRef.current.set(row.key, el);
                          else rowElementsRef.current.delete(row.key);
                        }}
                        role="treeitem"
                        aria-expanded={isExpanded}
                        aria-selected={isSelected}
                        data-node-key={row.key}
                        draggable={!isRenaming && isMultiSelected}
                        onDragStart={(e) => startInternalDrag(e, 'folder', folder.id)}
                        onDragEnd={() => {
                          clearWorkspaceDragData();
                          setDraggedNodes([]);
                          setDropTargetId(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const isExternal = Array.from(e.dataTransfer.types).includes('Files');
                          if (isExternal || canDropInternalToFolder(folder.id)) {
                            setDropTargetId(folder.id);
                          } else {
                            setDropTargetId(null);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setDropTargetId((prev) => (prev === folder.id ? null : prev));
                          }
                        }}
                        onDrop={(e) => handleDropToTarget(e, folder.id)}
                        onClick={(e) => handleNodeClick(row, e)}
                        onDoubleClick={(e) => {
                          if (!isRenaming) handleNodeDoubleClick(row, e);
                        }}
                        style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                        title={folder.name}
                        className={cn(
                          'relative flex h-7 cursor-pointer items-center gap-1.5 pr-2',
                          isMultiSelected
                            ? 'bg-accent-subtle text-text-bright'
                            : isActiveRow
                              ? 'bg-surface text-text-primary'
                              : isKeyboardFocused
                                ? 'bg-surface/40 text-text-primary shadow-[inset_0_0_0_1px_var(--border-default)]'
                                : isContextTargeted
                                  ? 'bg-surface/50 text-text-primary'
                                  : 'text-text-secondary hover:bg-surface/50 hover:text-text-primary'
                        )}
                      >
                        {indentGuides}
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`${isExpanded ? 'Свернуть' : 'Раскрыть'} папку ${folder.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFolderExpanded(folder.id);
                          }}
                          className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center text-text-muted hover:text-text-primary"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <div
                          data-row-drag-handle="true"
                          draggable={!isRenaming}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            const rowEl = e.currentTarget.closest<HTMLElement>('[data-node-key]');
                            if (rowEl && e.dataTransfer.setDragImage) {
                              e.dataTransfer.setDragImage(rowEl, 16, 14);
                            }
                            startInternalDrag(e, 'folder', folder.id);
                          }}
                          onDragEnd={() => {
                            clearWorkspaceDragData();
                            setDraggedNodes([]);
                            setDropTargetId(null);
                          }}
                          className={cn(
                            'flex min-w-0 items-center gap-1.5',
                            isRenaming ? 'flex-1' : 'max-w-full'
                          )}
                        >
                          {isExpanded ? (
                            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                          ) : (
                            <Folder className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                          )}

                          {isRenaming ? (
                            <InlineNameInput
                              initialValue={folder.name}
                              placeholder="Название папки"
                              ariaLabel={`Переименовать папку ${folder.name}`}
                              validate={validateFolderName}
                              onCommit={(nextName) => {
                                clearInlineAction();
                                if (nextName !== folder.name) {
                                  void renameFolder(folder.id, nextName);
                                }
                              }}
                              onCancel={() => clearInlineAction()}
                            />
                          ) : (
                            <span className="min-w-0 truncate text-xs">
                              {folder.name}
                            </span>
                          )}
                        </div>

                        {!isRenaming && (
                          <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />
                        )}
                      </div>
                    );
                  }

                  if (row.type === 'file') {
                    const { file, isExpanded, datasets: fileDatasets } = row;
                    const isCsv = file.extension === 'csv';
                    const isRenaming =
                      inlineAction?.mode === 'rename-file' && inlineAction.fileId === file.id;
                    const totalRows = fileDatasets.reduce((sum, d) => sum + d.rowCount, 0);
                    const isCsvActive =
                      isCsv &&
                      fileDatasets.some(
                        (ds) =>
                          ds.id === activeTabId ||
                          (selection.type === 'dataset' && selection.datasetId === ds.id)
                      );
                    const isFileHighlighted = isSelected || isCsvActive;
                    const isMultiSelected = activeSelectionKeys.length > 1 && isSelected;

                    return (
                      <div
                        key={row.key}
                        ref={(el) => {
                          if (el) rowElementsRef.current.set(row.key, el);
                          else rowElementsRef.current.delete(row.key);
                        }}
                        role="treeitem"
                        aria-expanded={isCsv ? undefined : isExpanded}
                        aria-selected={isFileHighlighted}
                        data-node-key={row.key}
                        draggable={!isRenaming && isMultiSelected}
                        onDragStart={(e) => startInternalDrag(e, 'file', file.id)}
                        onDragEnd={() => {
                          clearWorkspaceDragData();
                          setDraggedNodes([]);
                          setDropTargetId(null);
                        }}
                        onDragOver={(e) => {
                          const isExternal = Array.from(e.dataTransfer.types).includes('Files');
                          if (isExternal) {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropTargetId(file.folderId ?? '__root__');
                          }
                        }}
                        onDrop={(e) => {
                          const isExternal = Array.from(e.dataTransfer.types).includes('Files');
                          if (isExternal) {
                            handleDropToTarget(e, file.folderId);
                          }
                        }}
                        onClick={(e) => handleNodeClick(row, e)}
                        onDoubleClick={(e) => {
                          if (!isRenaming) handleNodeDoubleClick(row, e);
                        }}
                        style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                        title={`${file.name} · ${file.extension.toUpperCase()} · ${totalRows.toLocaleString('ru-RU')} строк`}
                        className={cn(
                          'relative flex h-7 cursor-pointer items-center gap-1.5 pr-2',
                          isMultiSelected
                            ? 'bg-accent-subtle text-text-bright'
                            : isFileHighlighted
                              ? 'bg-surface text-text-primary'
                              : isKeyboardFocused
                                ? 'bg-surface/40 text-text-primary shadow-[inset_0_0_0_1px_var(--border-default)]'
                                : isContextTargeted
                                  ? 'bg-surface/50 text-text-primary'
                                  : 'text-text-secondary hover:bg-surface/50 hover:text-text-primary'
                        )}
                      >
                        {indentGuides}
                        {isCsv ? (
                          <span
                            className="flex h-4 w-4 shrink-0 items-center justify-center"
                            aria-hidden="true"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-text-muted/65" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={`${isExpanded ? 'Свернуть' : 'Раскрыть'} листы файла ${file.name}`}
                            title="Развернуть или свернуть листы книги"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFileExpanded(file.id);
                            }}
                            className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center text-text-muted hover:text-text-primary"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}

                        <div
                          data-row-drag-handle="true"
                          draggable={!isRenaming}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            const rowEl = e.currentTarget.closest<HTMLElement>('[data-node-key]');
                            if (rowEl && e.dataTransfer.setDragImage) {
                              e.dataTransfer.setDragImage(rowEl, 16, 14);
                            }
                            startInternalDrag(e, 'file', file.id);
                          }}
                          onDragEnd={() => {
                            clearWorkspaceDragData();
                            setDraggedNodes([]);
                            setDropTargetId(null);
                          }}
                          className={cn(
                            'flex min-w-0 items-center gap-1.5',
                            isRenaming ? 'flex-1' : 'max-w-full'
                          )}
                        >
                          {isCsv ? (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                          ) : (
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                          )}

                          {isRenaming ? (
                            <InlineNameInput
                              initialValue={file.name}
                              placeholder="Имя файла"
                              selectStemOnly
                              ariaLabel={`Переименовать файл ${file.name}`}
                              validate={(raw) => validateAndNormalizeFileName(raw, file.extension)}
                              onCommit={(nextName) => {
                                clearInlineAction();
                                if (nextName !== file.name) {
                                  void renameFile(file.id, nextName);
                                }
                              }}
                              onCancel={() => clearInlineAction()}
                            />
                          ) : (
                            <span className="min-w-0 truncate text-xs">
                              {file.name}
                            </span>
                          )}
                        </div>

                        {!isRenaming && (
                          <>
                            <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />
                            <span className="shrink-0 font-mono text-[0.625rem] tabular-nums text-text-muted">
                              {isCsv ? `${totalRows}` : `${fileDatasets.length}л`}
                            </span>
                          </>
                        )}
                      </div>
                    );
                  }

                  // Dataset (Excel sheet) row
                  const { dataset } = row;
                  const isActiveTab = activeTabId === dataset.id;
                  const isHighlighted = isSelected || isActiveTab;
                  const isMultiSelected = activeSelectionKeys.length > 1 && isSelected;

                  return (
                    <div
                      key={row.key}
                      ref={(el) => {
                        if (el) rowElementsRef.current.set(row.key, el);
                        else rowElementsRef.current.delete(row.key);
                      }}
                      role="treeitem"
                      aria-selected={isHighlighted}
                      data-node-key={row.key}
                      draggable={isMultiSelected}
                      onDragStart={(e) => startInternalDrag(e, 'dataset', dataset.id)}
                      onDragEnd={() => {
                        clearWorkspaceDragData();
                        setDraggedNodes([]);
                        setDropTargetId(null);
                      }}
                      onClick={(e) => handleNodeClick(row, e)}
                      onDoubleClick={(e) => handleNodeDoubleClick(row, e)}
                      style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                      title={`${dataset.name} · ${dataset.rowCount.toLocaleString('ru-RU')} строк`}
                      className={cn(
                        'relative flex h-7 cursor-pointer items-center gap-1.5 pr-2',
                        isMultiSelected
                          ? 'bg-accent-subtle text-text-bright'
                          : isHighlighted
                            ? 'bg-surface text-text-primary'
                            : isKeyboardFocused
                              ? 'bg-surface/40 text-text-primary shadow-[inset_0_0_0_1px_var(--border-default)]'
                              : isContextTargeted
                                ? 'bg-surface/50 text-text-primary'
                                : 'text-text-secondary hover:bg-surface/50 hover:text-text-primary'
                      )}
                    >
                      {indentGuides}
                      <span
                        className="flex h-4 w-4 shrink-0 items-center justify-center"
                        aria-hidden="true"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-text-muted/65" />
                      </span>
                      <div
                        data-row-drag-handle="true"
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          const rowEl = e.currentTarget.closest<HTMLElement>('[data-node-key]');
                          if (rowEl && e.dataTransfer.setDragImage) {
                            e.dataTransfer.setDragImage(rowEl, 16, 14);
                          }
                          startInternalDrag(e, 'dataset', dataset.id);
                        }}
                        onDragEnd={() => {
                          clearWorkspaceDragData();
                          setDraggedNodes([]);
                          setDropTargetId(null);
                        }}
                        className="flex min-w-0 max-w-full items-center gap-1.5"
                      >
                        <Table2 className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                        <span className="min-w-0 truncate text-xs">{dataset.name}</span>
                      </div>
                      <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />
                      <span className="shrink-0 font-mono text-[0.625rem] tabular-nums text-text-muted">
                        {dataset.rowCount.toLocaleString('ru-RU')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        }
      >
        {renderContextMenuContent()}
      </ControlledContextMenu>

      <DeleteSourceConfirmDialog
        target={pendingDelete?.dialog ?? null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={() => {
          if (!pendingDelete) return;
          const nodes = pendingDelete.nodes;
          setPendingDelete(null);
          setSelectedKeys([]);
          setFocusedKey(null);
          void batchDeleteNodes(nodes);
        }}
      />
    </>
  );
}
