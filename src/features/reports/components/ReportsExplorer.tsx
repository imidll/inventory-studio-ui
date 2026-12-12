import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutTemplate,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  validateAndNormalizeReportFileName,
  validateReportFolderName,
  type ReportDocument,
  type ReportFolder,
} from '@/entities/report/types';
import {
  CreateFromTemplateDialog,
  DeleteReportConfirmDialog,
  SaveAsTemplateDialog,
  type DeleteReportConfirmTarget,
} from '@/features/reports/components/ReportTreeDialogs';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ControlledContextMenu,
} from '@/shared/ui/ContextMenu';
import { IconButton } from '@/shared/ui/IconButton';
import { useReportsStore, type BatchReportTreeNodeRef } from '@/store/reportsStore';

type NodeKind = 'folder' | 'document';

function makeNodeKey(kind: NodeKind, id: string): string {
  return `${kind}:${id}`;
}

function parseNodeKey(key: string): BatchReportTreeNodeRef | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon);
  const id = key.slice(colon + 1);
  if ((kind === 'folder' || kind === 'document') && id) {
    return { kind, id };
  }
  return null;
}

function collectFolderDescendantIds(folderId: string, folders: ReportFolder[]): Set<string> {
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

type VisibleReportRow =
  | {
      type: 'inline-create';
      mode: 'folder' | 'document';
      key: string;
      parentId: string | null;
      depth: number;
    }
  | {
      type: 'folder';
      key: string;
      folder: ReportFolder;
      depth: number;
      parentKey: string | null;
      isExpanded: boolean;
      hasChildren: boolean;
    }
  | {
      type: 'document';
      key: string;
      doc: ReportDocument;
      depth: number;
      parentKey: string | null;
    };

type ContextTarget =
  | { kind: 'root' }
  | { kind: 'folder'; folder: ReportFolder }
  | { kind: 'document'; doc: ReportDocument }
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

export function ReportsExplorerHeaderActions() {
  const selection = useReportsStore((state) => state.selection);
  const documents = useReportsStore((state) => state.documents);
  const templates = useReportsStore((state) => state.templates);
  const folders = useReportsStore((state) => state.folders);
  const startInlineCreateDocument = useReportsStore((state) => state.startInlineCreateDocument);
  const startInlineCreateFolder = useReportsStore((state) => state.startInlineCreateFolder);
  const createDocument = useReportsStore((state) => state.createDocument);
  const deleteTemplate = useReportsStore((state) => state.deleteTemplate);

  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);

  const resolveParentFolderId = useMemo((): string | null => {
    if (selection.type === 'folder' && folders.some((f) => f.id === selection.folderId)) {
      return selection.folderId;
    }
    if (selection.type === 'document') {
      return documents.find((d) => d.id === selection.docId)?.folderId ?? null;
    }
    return null;
  }, [selection, folders, documents]);

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <IconButton
        size="xs"
        variant="ghost"
        label="Новый документ"
        icon={<FilePlus2 className="h-3.5 w-3.5" />}
        onClick={() => startInlineCreateDocument(resolveParentFolderId)}
      />
      <IconButton
        size="xs"
        variant="ghost"
        label="Новый документ из шаблона"
        icon={<LayoutTemplate className="h-3.5 w-3.5" />}
        onClick={() => setTemplateDialogOpen(true)}
      />
      <IconButton
        size="xs"
        variant="ghost"
        label="Новая папка"
        icon={<FolderPlus className="h-3.5 w-3.5" />}
        onClick={() => startInlineCreateFolder(resolveParentFolderId)}
      />

      <CreateFromTemplateDialog
        open={templateDialogOpen}
        templates={templates}
        folders={folders}
        defaultFolderId={resolveParentFolderId}
        onOpenChange={setTemplateDialogOpen}
        onCreate={({ name, folderId, template }) => {
          void createDocument(name, folderId, template.content);
        }}
        onDeleteCustomTemplate={(templateId) => {
          void deleteTemplate(templateId);
        }}
      />
    </div>
  );
}

export function ReportsExplorer() {
  const loading = useReportsStore((state) => state.loading);
  const loadError = useReportsStore((state) => state.loadError);
  const folders = useReportsStore((state) => state.folders);
  const documents = useReportsStore((state) => state.documents);
  const templates = useReportsStore((state) => state.templates);
  const expandedFolderIds = useReportsStore((state) => state.expandedFolderIds);
  const selection = useReportsStore((state) => state.selection);
  const activeTabId = useReportsStore((state) => state.activeTabId);
  const dirtyDocIds = useReportsStore((state) => state.dirtyDocIds);
  const inlineAction = useReportsStore((state) => state.inlineAction);

  const openDocumentTab = useReportsStore((state) => state.openDocumentTab);
  const setSelection = useReportsStore((state) => state.setSelection);
  const toggleFolderExpanded = useReportsStore((state) => state.toggleFolderExpanded);
  const setFolderExpanded = useReportsStore((state) => state.setFolderExpanded);
  const startInlineCreateFolder = useReportsStore((state) => state.startInlineCreateFolder);
  const startInlineCreateDocument = useReportsStore((state) => state.startInlineCreateDocument);
  const startInlineRenameFolder = useReportsStore((state) => state.startInlineRenameFolder);
  const startInlineRenameDocument = useReportsStore((state) => state.startInlineRenameDocument);
  const clearInlineAction = useReportsStore((state) => state.clearInlineAction);
  const createFolder = useReportsStore((state) => state.createFolder);
  const renameFolder = useReportsStore((state) => state.renameFolder);
  const deleteFolder = useReportsStore((state) => state.deleteFolder);
  const createDocument = useReportsStore((state) => state.createDocument);
  const duplicateDocument = useReportsStore((state) => state.duplicateDocument);
  const renameDocument = useReportsStore((state) => state.renameDocument);
  const deleteDocument = useReportsStore((state) => state.deleteDocument);
  const batchMoveNodes = useReportsStore((state) => state.batchMoveNodes);
  const batchDeleteNodes = useReportsStore((state) => state.batchDeleteNodes);
  const saveAsTemplate = useReportsStore((state) => state.saveAsTemplate);
  const deleteTemplate = useReportsStore((state) => state.deleteTemplate);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [isTreeFocused, setIsTreeFocused] = useState(false);
  const anchorKeyRef = useRef<string | null>(null);

  const [draggedNodes, setDraggedNodes] = useState<BatchReportTreeNodeRef[]>([]);
  const [dropTargetId, setDropTargetId] = useState<string | '__root__' | null>(null);

  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState<ContextTarget>({ kind: 'root' });
  const [contextAnchor, setContextAnchor] = useState<Element | null>(null);
  const [contextHighlightKey, setContextHighlightKey] = useState<string | null>(null);

  const [deleteDialogState, setDeleteDialogState] = useState<{
    target: DeleteReportConfirmTarget;
    execute: () => void;
  } | null>(null);

  const [templateDialogFolderId, setTemplateDialogFolderId] = useState<string | null>(null);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [saveTemplateDoc, setSaveTemplateDoc] = useState<ReportDocument | null>(null);

  const treeContainerRef = useRef<HTMLDivElement>(null);
  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const visibleRows = useMemo<VisibleReportRow[]>(() => {
    const foldersByParent = new Map<string | null, ReportFolder[]>();
    for (const folder of folders) {
      const list = foldersByParent.get(folder.parentId) ?? [];
      list.push(folder);
      foldersByParent.set(folder.parentId, list);
    }
    for (const list of foldersByParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }

    const docsByFolder = new Map<string | null, ReportDocument[]>();
    for (const doc of documents) {
      const list = docsByFolder.get(doc.folderId) ?? [];
      list.push(doc);
      docsByFolder.set(doc.folderId, list);
    }
    for (const list of docsByFolder.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }

    const folderHasChildren = new Set<string>();
    for (const f of folders) {
      if (f.parentId) folderHasChildren.add(f.parentId);
    }
    for (const d of documents) {
      if (d.folderId) folderHasChildren.add(d.folderId);
    }

    const rows: VisibleReportRow[] = [];

    const appendBranch = (parentId: string | null, depth: number, parentKey: string | null) => {
      if (inlineAction?.mode === 'create-folder' && inlineAction.parentId === parentId) {
        rows.push({
          type: 'inline-create',
          mode: 'folder',
          key: `inline-create-folder:${parentId ?? 'root'}:${inlineAction.requestId}`,
          parentId,
          depth,
        });
      }

      const childFolders = foldersByParent.get(parentId) ?? [];
      for (const folder of childFolders) {
        const folderKey = makeNodeKey('folder', folder.id);
        const hasInlineChild =
          (inlineAction?.mode === 'create-folder' || inlineAction?.mode === 'create-doc') &&
          inlineAction.parentId === folder.id;
        const isExpanded = Boolean(expandedFolderIds[folder.id]) || hasInlineChild;

        rows.push({
          type: 'folder',
          key: folderKey,
          folder,
          depth,
          parentKey,
          isExpanded,
          hasChildren: folderHasChildren.has(folder.id) || hasInlineChild,
        });

        if (isExpanded) {
          appendBranch(folder.id, depth + 1, folderKey);
        }
      }

      if (inlineAction?.mode === 'create-doc' && inlineAction.parentId === parentId) {
        rows.push({
          type: 'inline-create',
          mode: 'document',
          key: `inline-create-doc:${parentId ?? 'root'}:${inlineAction.requestId}`,
          parentId,
          depth,
        });
      }

      const childDocs = docsByFolder.get(parentId) ?? [];
      for (const doc of childDocs) {
        rows.push({
          type: 'document',
          key: makeNodeKey('document', doc.id),
          doc,
          depth,
          parentKey,
        });
      }
    };

    appendBranch(null, 0, null);
    return rows;
  }, [folders, documents, expandedFolderIds, inlineAction]);

  const existingNodeKeysSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of folders) set.add(makeNodeKey('folder', f.id));
    for (const d of documents) set.add(makeNodeKey('document', d.id));
    return set;
  }, [folders, documents]);

  const effectiveSelectedKeys = useMemo(
    () => selectedKeys.filter((k) => existingNodeKeysSet.has(k)),
    [selectedKeys, existingNodeKeysSet]
  );

  const storeSelectionKey = useMemo(() => {
    if (selection.type === 'folder') return makeNodeKey('folder', selection.folderId);
    if (selection.type === 'document') return makeNodeKey('document', selection.docId);
    if (activeTabId) return makeNodeKey('document', activeTabId);
    return null;
  }, [selection, activeTabId]);

  const activeSelectionKeys = useMemo(() => {
    if (effectiveSelectedKeys.length > 1) return effectiveSelectedKeys;
    if (storeSelectionKey && existingNodeKeysSet.has(storeSelectionKey)) {
      return [storeSelectionKey];
    }
    return effectiveSelectedKeys;
  }, [effectiveSelectedKeys, storeSelectionKey, existingNodeKeysSet]);

  const activeFocusedKey =
    focusedKey && existingNodeKeysSet.has(focusedKey) ? focusedKey : storeSelectionKey;

  const selectSingleNode = (nodeKey: string) => {
    const parsed = parseNodeKey(nodeKey);
    if (!parsed) return;
    setSelectedKeys([nodeKey]);
    setFocusedKey(nodeKey);
    anchorKeyRef.current = nodeKey;

    if (parsed.kind === 'folder') {
      setSelection({ type: 'folder', folderId: parsed.id });
    } else {
      setSelection({ type: 'document', docId: parsed.id });
      openDocumentTab(parsed.id);
    }
  };

  const clearTreeSelection = () => {
    setSelectedKeys([]);
    setFocusedKey(null);
    anchorKeyRef.current = null;
    setSelection({ type: 'none' });
  };

  const handleNodeClick = (
    row: Exclude<VisibleReportRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    treeContainerRef.current?.focus({ preventScroll: true });
    const selectableOrder = visibleRows
      .filter((r): r is Exclude<VisibleReportRow, { type: 'inline-create' }> => r.type !== 'inline-create')
      .map((r) => r.key);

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
        else if (parsed?.kind === 'document') setSelection({ type: 'document', docId: parsed.id });
      } else {
        setSelection({ type: 'none' });
      }
      return;
    }

    if (row.type === 'folder') {
      setSelectedKeys([row.key]);
      setFocusedKey(row.key);
      anchorKeyRef.current = row.key;
      setSelection({ type: 'folder', folderId: row.folder.id });
      if (event.detail <= 1) {
        toggleFolderExpanded(row.folder.id);
      }
    } else {
      setSelectedKeys([row.key]);
      setFocusedKey(row.key);
      anchorKeyRef.current = row.key;
      openDocumentTab(row.doc.id);
    }
  };

  const handleNodeDoubleClick = (
    row: Exclude<VisibleReportRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    event.stopPropagation();
    if (row.type === 'folder') {
      startInlineRenameFolder(row.folder.id);
    } else {
      startInlineRenameDocument(row.doc.id);
    }
  };

  const requestDeleteForKeys = (keys: string[]) => {
    if (keys.length === 0) return;

    const refs: BatchReportTreeNodeRef[] = [];
    for (const k of keys) {
      const parsed = parseNodeKey(k);
      if (parsed) refs.push(parsed);
    }
    if (refs.length === 0) return;

    if (refs.length === 1) {
      const single = refs[0]!;
      if (single.kind === 'folder') {
        const folder = folders.find((f) => f.id === single.id);
        if (!folder) return;
        const folderTreeIds = collectFolderDescendantIds(folder.id, folders);
        const affectedDocsCount = documents.filter(
          (d) => d.folderId !== null && folderTreeIds.has(d.folderId)
        ).length;
        setDeleteDialogState({
          target: { kind: 'folder', name: folder.name, affectedDocsCount },
          execute: () => void deleteFolder(folder.id),
        });
        return;
      }
      const doc = documents.find((d) => d.id === single.id);
      if (!doc) return;
      setDeleteDialogState({
        target: { kind: 'document', name: doc.name },
        execute: () => void deleteDocument(doc.id),
      });
      return;
    }

    const folderCount = refs.filter((p) => p.kind === 'folder').length;
    const docsCount = refs.filter((p) => p.kind === 'document').length;
    setDeleteDialogState({
      target: { kind: 'multi', foldersCount: folderCount, docsCount },
      execute: () => {
        void batchDeleteNodes(refs);
        setSelectedKeys([]);
      },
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
    const doc = documents.find((d) => d.id === parsed.id);
    return doc ? { kind: 'document', doc } : { kind: 'root' };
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

  const handleTreeTouchStart = (event: TouchEvent<HTMLDivElement>) => {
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
      (r): r is Exclude<VisibleReportRow, { type: 'inline-create' }> => r.type !== 'inline-create'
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
      }
      return;
    }

    if (event.key === 'ArrowLeft' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder' && currentRow.isExpanded) {
        setFolderExpanded(currentRow.folder.id, false);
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
        setSelectedKeys([currentRow.key]);
        setFocusedKey(currentRow.key);
        anchorKeyRef.current = currentRow.key;
        setSelection({ type: 'folder', folderId: currentRow.folder.id });
        toggleFolderExpanded(currentRow.folder.id);
      } else {
        selectSingleNode(currentRow.key);
      }
      return;
    }

    if (event.key === 'F2' && currentRow) {
      event.preventDefault();
      if (currentRow.type === 'folder') {
        startInlineRenameFolder(currentRow.folder.id);
      } else {
        startInlineRenameDocument(currentRow.doc.id);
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

    return draggedNodes.some((node) => {
      if (node.kind === 'folder') {
        return folders.find((f) => f.id === node.id)?.parentId !== targetFolderId;
      }
      return documents.find((d) => d.id === node.id)?.folderId !== targetFolderId;
    });
  };

  const handleDropToTarget = (
    event: DragEvent<HTMLElement>,
    targetFolderId: string | null
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTargetId(null);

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
    let nodesToDrag: BatchReportTreeNodeRef[];
    if (activeSelectionKeys.length > 1 && activeSelectionKeys.includes(key)) {
      nodesToDrag = activeSelectionKeys
        .map((k) => parseNodeKey(k))
        .filter((parsed): parsed is BatchReportTreeNodeRef => parsed !== null);
    } else {
      nodesToDrag = [{ kind, id }];
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', key);
    setDraggedNodes(nodesToDrag);
  };

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-xs text-text-muted">
        Загрузка документов…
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

  const hasAnyReports =
    folders.length > 0 || documents.length > 0 || Boolean(inlineAction);

  const renderContextMenuContent = () => {
    if (contextTarget.kind === 'multi') {
      const movableCount = contextTarget.keys.filter((k) => parseNodeKey(k) !== null).length;

      return (
        <>
          <ContextMenuLabel>Выбрано: {contextTarget.keys.length}</ContextMenuLabel>
          {movableCount > 0 && (
            <ContextMenuItem
              disabled
              icon={<Folder />}
              title="Перетащите выделенные элементы на нужную папку в дереве"
            >
              Переместить в папку (drag-and-drop)
            </ContextMenuItem>
          )}
          <ContextMenuItem icon={<X />} onClick={() => clearTreeSelection()}>
            Снять выделение
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys(contextTarget.keys)}
          >
            Удалить выбранные ({contextTarget.keys.length})
          </ContextMenuItem>
        </>
      );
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
            icon={<FilePlus2 />}
            onClick={() => startInlineCreateDocument(folder.id)}
          >
            Новый документ здесь
          </ContextMenuItem>
          <ContextMenuItem
            icon={<LayoutTemplate />}
            onClick={() => {
              setTemplateDialogFolderId(folder.id);
              setTemplateDialogOpen(true);
            }}
          >
            Из шаблона сюда…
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

    if (contextTarget.kind === 'document') {
      const { doc } = contextTarget;
      return (
        <>
          <ContextMenuItem
            icon={<FileText />}
            shortcut="Enter"
            onClick={() => openDocumentTab(doc.id)}
          >
            Открыть
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Pencil />}
            shortcut="F2"
            onClick={() => startInlineRenameDocument(doc.id)}
          >
            Переименовать
          </ContextMenuItem>
          <ContextMenuItem icon={<Copy />} onClick={() => void duplicateDocument(doc.id)}>
            Создать копию
          </ContextMenuItem>
          <ContextMenuItem
            icon={<BookmarkPlus />}
            onClick={() => setSaveTemplateDoc(doc)}
          >
            Сохранить как шаблон
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys([makeNodeKey('document', doc.id)])}
          >
            Удалить
          </ContextMenuItem>
        </>
      );
    }

    return (
      <>
        <ContextMenuItem
          icon={<FilePlus2 />}
          onClick={() => startInlineCreateDocument(null)}
        >
          Новый документ
        </ContextMenuItem>
        <ContextMenuItem
          icon={<LayoutTemplate />}
          onClick={() => {
            setTemplateDialogFolderId(null);
            setTemplateDialogOpen(true);
          }}
        >
          Из шаблона…
        </ContextMenuItem>
        <ContextMenuItem
          icon={<FolderPlus />}
          onClick={() => startInlineCreateFolder(null)}
        >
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
            aria-label="Дерево документов отчётов"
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
              if (canDropInternalToFolder(null)) {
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
            {!hasAnyReports ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                  <FilePlus2 className="h-[1.125rem] w-[1.125rem]" />
                </div>
                <div className="mt-3 text-xs text-text-primary">
                  Документы не добавлены
                </div>
                <p className="mt-1 text-[0.6875rem] leading-relaxed text-text-secondary">
                  Создайте пустой Markdown-документ или используйте встроенный шаблон.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => startInlineCreateDocument(null)}
                  >
                    Новый документ
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setTemplateDialogFolderId(null);
                      setTemplateDialogOpen(true);
                    }}
                  >
                    Из шаблона
                  </Button>
                </div>
              </div>
            ) : (
              <div
                onClick={(event) => {
                  if (event.target === event.currentTarget) {
                    clearTreeSelection();
                  }
                }}
                className="min-h-0 flex-1 overflow-y-auto py-1"
              >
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
                        className="relative flex h-7 items-center gap-1.5 bg-surface pr-2"
                      >
                        {indentGuides}
                        <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {row.mode === 'folder' ? (
                          <Folder className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                        )}
                        <InlineNameInput
                          initialValue={row.mode === 'folder' ? '' : 'Новый_документ.md'}
                          placeholder={row.mode === 'folder' ? 'Название папки' : 'Имя документа.md'}
                          selectStemOnly={row.mode === 'document'}
                          ariaLabel={
                            row.mode === 'folder' ? 'Название новой папки' : 'Имя нового документа'
                          }
                          validate={
                            row.mode === 'folder'
                              ? validateReportFolderName
                              : validateAndNormalizeReportFileName
                          }
                          onCommit={(val) => {
                            clearInlineAction();
                            if (row.mode === 'folder') {
                              void createFolder(val, row.parentId);
                            } else {
                              void createDocument(val, row.parentId);
                            }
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
                        draggable={!isRenaming}
                        onDragStart={(e) => startInternalDrag(e, 'folder', folder.id)}
                        onDragEnd={() => {
                          setDraggedNodes([]);
                          setDropTargetId(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (canDropInternalToFolder(folder.id)) {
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
                          isActiveRow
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
                            validate={validateReportFolderName}
                            onCommit={(nextName) => {
                              clearInlineAction();
                              if (nextName !== folder.name) {
                                void renameFolder(folder.id, nextName);
                              }
                            }}
                            onCancel={() => clearInlineAction()}
                          />
                        ) : (
                          <span className="min-w-0 flex-1 truncate text-xs">
                            {folder.name}
                          </span>
                        )}
                      </div>
                    );
                  }

                  const { doc } = row;
                  const isRenaming =
                    inlineAction?.mode === 'rename-doc' && inlineAction.docId === doc.id;
                  const isDirty = Boolean(dirtyDocIds[doc.id]);
                  const isActiveTab = activeTabId === doc.id;
                  const isHighlighted = isSelected || isActiveTab;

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
                      draggable={!isRenaming}
                      onDragStart={(e) => startInternalDrag(e, 'document', doc.id)}
                      onDragEnd={() => {
                        setDraggedNodes([]);
                        setDropTargetId(null);
                      }}
                      onDragOver={(e) => {
                        if (canDropInternalToFolder(doc.folderId)) {
                          e.preventDefault();
                          e.stopPropagation();
                          setDropTargetId(doc.folderId ?? '__root__');
                        }
                      }}
                      onDrop={(e) => handleDropToTarget(e, doc.folderId)}
                      onClick={(e) => handleNodeClick(row, e)}
                      onDoubleClick={(e) => {
                        if (!isRenaming) handleNodeDoubleClick(row, e);
                      }}
                      style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                      title={isDirty ? `${doc.name} (есть несохранённые изменения)` : doc.name}
                      className={cn(
                        'relative flex h-7 cursor-pointer items-center gap-1.5 pr-2',
                        isHighlighted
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
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            isDirty ? 'bg-accent' : 'bg-text-muted/65'
                          )}
                        />
                      </span>

                      <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />

                      {isRenaming ? (
                        <InlineNameInput
                          initialValue={doc.name}
                          placeholder="Имя документа.md"
                          selectStemOnly
                          ariaLabel={`Переименовать документ ${doc.name}`}
                          validate={validateAndNormalizeReportFileName}
                          onCommit={(nextName) => {
                            clearInlineAction();
                            if (nextName !== doc.name) {
                              void renameDocument(doc.id, nextName);
                            }
                          }}
                          onCancel={() => clearInlineAction()}
                        />
                      ) : (
                        <span className="min-w-0 flex-1 truncate text-xs">
                          {doc.name}
                        </span>
                      )}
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

      <DeleteReportConfirmDialog
        target={deleteDialogState?.target ?? null}
        onOpenChange={(open) => {
          if (!open) setDeleteDialogState(null);
        }}
        onConfirm={() => {
          deleteDialogState?.execute();
          setDeleteDialogState(null);
        }}
      />

      <CreateFromTemplateDialog
        open={templateDialogOpen}
        templates={templates}
        folders={folders}
        defaultFolderId={templateDialogFolderId}
        onOpenChange={setTemplateDialogOpen}
        onCreate={({ name, folderId, template }) => {
          void createDocument(name, folderId, template.content);
        }}
        onDeleteCustomTemplate={(templateId) => {
          void deleteTemplate(templateId);
        }}
      />

      <SaveAsTemplateDialog
        open={Boolean(saveTemplateDoc)}
        defaultName={saveTemplateDoc?.name ?? 'Новый шаблон'}
        onOpenChange={(open) => {
          if (!open) setSaveTemplateDoc(null);
        }}
        onSubmit={({ name, description }) => {
          if (saveTemplateDoc) {
            void saveAsTemplate(saveTemplateDoc.id, name, description);
          }
          setSaveTemplateDoc(null);
        }}
      />
    </>
  );
}
