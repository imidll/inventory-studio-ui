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
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderInput,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  validateAndNormalizeReportFileName,
  validateReportFolderName,
  type ReportDocument,
  type ReportFolder,
  type ReportTemplate,
} from '@/entities/report/types';
import {
  DeleteReportConfirmDialog,
  SaveAsTemplateDialog,
  type DeleteReportConfirmTarget,
} from '@/features/reports/components/ReportTreeDialogs';
import { downloadReportMarkdown } from '@/features/reports/lib/exportReport';
import { InlineNameInput } from '@/features/workspace/InlineNameInput';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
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
import { useReportsStore, type BatchReportTreeNodeRef } from '@/store/reportsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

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

function toTemplateDownloadName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'template';
}

type VisibleReportRow =
  | {
      type: 'inline-create';
      mode: 'folder' | 'document';
      key: string;
      parentId: string | null;
      depth: number;
      initialContent?: string;
      suggestedName?: string;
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

type TemplateContextTarget =
  | { kind: 'empty' }
  | { kind: 'single'; template: ReportTemplate }
  | { kind: 'multi'; templates: ReportTemplate[] };


export function ReportsExplorerHeaderActions() {
  const selection = useReportsStore((state) => state.selection);
  const documents = useReportsStore((state) => state.documents);
  const folders = useReportsStore((state) => state.folders);
  const startInlineCreateDocument = useReportsStore((state) => state.startInlineCreateDocument);
  const startInlineCreateFolder = useReportsStore((state) => state.startInlineCreateFolder);
  const importDocumentFiles = useReportsStore((state) => state.importDocumentFiles);

  const fileInputRef = useRef<HTMLInputElement>(null);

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
        label="Новая папка"
        icon={<FolderPlus className="h-3.5 w-3.5" />}
        onClick={() => startInlineCreateFolder(resolveParentFolderId)}
      />
      <IconButton
        size="xs"
        variant="ghost"
        label="Импортировать файлы отчётов"
        icon={<Upload className="h-3.5 w-3.5" />}
        onClick={() => fileInputRef.current?.click()}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            void importDocumentFiles(files, resolveParentFolderId);
          }
          e.target.value = '';
        }}
      />
    </div>
  );
}

const TEMPLATES_MIN_HEIGHT = 100;
const TEMPLATES_MAX_HEIGHT = 480;
const TEMPLATES_DEFAULT_HEIGHT = 180;
const TREE_MIN_HEIGHT = 88;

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
  const draftContentByDocId = useReportsStore((state) => state.draftContentByDocId);
  const inlineAction = useReportsStore((state) => state.inlineAction);

  const openDocumentTab = useReportsStore((state) => state.openDocumentTab);
  const openDocumentTabs = useReportsStore((state) => state.openDocumentTabs);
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
  const deleteTemplates = useReportsStore((state) => state.deleteTemplates);
  const importDocumentFiles = useReportsStore((state) => state.importDocumentFiles);
  const importTemplateFiles = useReportsStore((state) => state.importTemplateFiles);

  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [isTreeFocused, setIsTreeFocused] = useState(false);
  const anchorKeyRef = useRef<string | null>(null);

  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [focusedTemplateId, setFocusedTemplateId] = useState<string | null>(null);
  const [isTemplatesFocused, setIsTemplatesFocused] = useState(false);
  const templateAnchorRef = useRef<string | null>(null);

  const [draggedNodes, setDraggedNodes] = useState<BatchReportTreeNodeRef[]>([]);
  const [draggedTemplates, setDraggedTemplates] = useState<ReportTemplate[]>([]);
  const [dropTargetId, setDropTargetId] = useState<string | '__root__' | null>(null);
  const [isTemplatesFileDragOver, setIsTemplatesFileDragOver] = useState(false);

  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState<ContextTarget>({ kind: 'root' });
  const [contextAnchor, setContextAnchor] = useState<Element | null>(null);
  const [contextHighlightKey, setContextHighlightKey] = useState<string | null>(null);

  const [templateContextMenuOpen, setTemplateContextMenuOpen] = useState(false);
  const [templateContextTarget, setTemplateContextTarget] = useState<TemplateContextTarget>({
    kind: 'empty',
  });
  const [templateContextAnchor, setTemplateContextAnchor] = useState<Element | null>(null);
  const [templateContextHighlightId, setTemplateContextHighlightId] = useState<string | null>(null);

  const [deleteDialogState, setDeleteDialogState] = useState<{
    target: DeleteReportConfirmTarget;
    execute: () => void;
  } | null>(null);

  const [templatesDrawerOpen, setTemplatesDrawerOpen] = useState(false);
  const [templatesDrawerHeight, setTemplatesDrawerHeight] = useState(TEMPLATES_DEFAULT_HEIGHT);
  const [isResizingTemplates, setIsResizingTemplates] = useState(false);
  const [explorerHeight, setExplorerHeight] = useState(0);
  const [saveTemplateDoc, setSaveTemplateDoc] = useState<ReportDocument | null>(null);

  const explorerBodyRef = useRef<HTMLDivElement>(null);
  const treeContainerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const templatesContainerRef = useRef<HTMLDivElement>(null);
  const templatesScrollRef = useRef<HTMLDivElement>(null);
  const templateFileInputRef = useRef<HTMLInputElement>(null);
  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const templateElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    const el = explorerBodyRef.current;
    if (!el) return;

    const updateHeight = () => {
      const measured = el.clientHeight / (uiScale || 1);
      if (measured > 0) {
        setExplorerHeight(measured);
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [uiScale, loading, loadError]);

  const maxTemplatesHeight =
    explorerHeight > 0
      ? Math.max(
          TEMPLATES_MIN_HEIGHT,
          Math.min(TEMPLATES_MAX_HEIGHT, Math.floor(explorerHeight - TREE_MIN_HEIGHT))
        )
      : TEMPLATES_MAX_HEIGHT;
  const effectiveTemplatesHeight = Math.max(
    TEMPLATES_MIN_HEIGHT,
    Math.min(templatesDrawerHeight, maxTemplatesHeight)
  );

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
          initialContent: inlineAction.initialContent,
          suggestedName: inlineAction.suggestedName,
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

  const selectableRowOrder = useMemo(
    () =>
      visibleRows
        .filter(
          (r): r is Exclude<VisibleReportRow, { type: 'inline-create' }> =>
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
          } else if (parsed?.kind === 'document') {
            setSelection({ type: 'document', docId: parsed.id });
          }
        } else {
          setSelection({ type: 'none' });
        }
      },
    });

  const templateOrder = useMemo(() => templates.map((t) => t.id), [templates]);
  const existingTemplateIdSet = useMemo(() => new Set(templateOrder), [templateOrder]);
  const effectiveSelectedTemplateIds = useMemo(
    () => selectedTemplateIds.filter((id) => existingTemplateIdSet.has(id)),
    [selectedTemplateIds, existingTemplateIdSet]
  );
  const activeFocusedTemplateId =
    focusedTemplateId && existingTemplateIdSet.has(focusedTemplateId) ? focusedTemplateId : null;

  const {
    marqueeBox: templatesMarqueeBox,
    handleContainerMouseDown: handleTemplatesContainerMouseDown,
    consumeSuppressedClick: consumeTemplatesSuppressedClick,
  } = useExplorerMarqueeSelection({
    scrollContainerRef: templatesScrollRef,
    rowElementsRef: templateElementsRef,
    rowOrder: templateOrder,
    activeSelectionKeys: effectiveSelectedTemplateIds,
    onApplySelection: (keys, nextAnchor, nextFocused) => {
      setSelectedTemplateIds(keys);
      setFocusedTemplateId(nextFocused);
      templateAnchorRef.current = nextAnchor;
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

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      const allKeys = selectableRows.map((r) => r.key);
      setSelectedKeys(allKeys);
      setFocusedKey(allKeys[allKeys.length - 1] ?? null);
      anchorKeyRef.current = allKeys[0] ?? null;
      if (allKeys.length === 1 && allKeys[0]) {
        const parsed = parseNodeKey(allKeys[0]);
        if (parsed?.kind === 'folder') setSelection({ type: 'folder', folderId: parsed.id });
        else if (parsed?.kind === 'document') setSelection({ type: 'document', docId: parsed.id });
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

    return draggedNodes.some((node) => {
      if (node.kind === 'folder') {
        return folders.find((f) => f.id === node.id)?.parentId !== targetFolderId;
      }
      return documents.find((d) => d.id === node.id)?.folderId !== targetFolderId;
    });
  };

  const isExternalFileDrag = (event: DragEvent<HTMLElement>): boolean =>
    Array.from(event.dataTransfer.types).includes('Files');

  const handleDropToTarget = (
    event: DragEvent<HTMLElement>,
    targetFolderId: string | null
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTargetId(null);
    clearWorkspaceDragData();

    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void importDocumentFiles(Array.from(event.dataTransfer.files), targetFolderId);
      setDraggedNodes([]);
      setDraggedTemplates([]);
      return;
    }

    if (draggedTemplates.length > 0) {
      const dropped = [...draggedTemplates];
      setDraggedTemplates([]);
      if (dropped.length === 1 && dropped[0]) {
        const tpl = dropped[0];
        startInlineCreateDocument(targetFolderId, {
          initialContent: tpl.content,
          suggestedName: `${tpl.name.replace(/\s+/g, '_')}.md`,
        });
      } else {
        for (const tpl of dropped) {
          void createDocument(
            `${tpl.name.replace(/\s+/g, '_')}.md`,
            targetFolderId,
            tpl.content
          );
        }
      }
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
    let nodesToDrag: BatchReportTreeNodeRef[];
    if (activeSelectionKeys.length > 1 && activeSelectionKeys.includes(key)) {
      nodesToDrag = activeSelectionKeys
        .map((k) => parseNodeKey(k))
        .filter((parsed): parsed is BatchReportTreeNodeRef => parsed !== null);
    } else {
      nodesToDrag = [{ kind, id }];
    }

    const docIds: string[] = [];
    const seenDocIds = new Set<string>();
    const pushDocId = (docId: string) => {
      if (!seenDocIds.has(docId)) {
        seenDocIds.add(docId);
        docIds.push(docId);
      }
    };
    for (const node of nodesToDrag) {
      if (node.kind === 'document') {
        pushDocId(node.id);
      } else {
        const subtreeFolderIds = collectFolderDescendantIds(node.id, folders);
        for (const d of documents) {
          if (d.folderId && subtreeFolderIds.has(d.folderId)) {
            pushDocId(d.id);
          }
        }
      }
    }

    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', key);
    if (docIds.length > 0) {
      writeWorkspaceDragData(event, {
        section: 'reports',
        kind: 'documents',
        docIds,
      });
    }
    setDraggedTemplates([]);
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

  const buildOrderedFolderTargets = (excludedFolderIds: Set<string>) => {
    const byParent = new Map<string | null, ReportFolder[]>();
    for (const f of folders) {
      if (excludedFolderIds.has(f.id)) continue;
      const list = byParent.get(f.parentId) ?? [];
      list.push(f);
      byParent.set(f.parentId, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }
    const ordered: Array<{ folder: ReportFolder; depth: number }> = [];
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
    const parsedRefs = keys
      .map((k) => parseNodeKey(k))
      .filter((parsed): parsed is BatchReportTreeNodeRef => parsed !== null);

    const excludedFolderIds = new Set<string>();
    const selectedDocs: ReportDocument[] = [];
    for (const ref of parsedRefs) {
      if (ref.kind === 'folder') {
        for (const id of collectFolderDescendantIds(ref.id, folders)) {
          excludedFolderIds.add(id);
        }
      } else {
        const doc = documents.find((d) => d.id === ref.id);
        if (doc) selectedDocs.push(doc);
      }
    }

    const folderTargets = buildOrderedFolderTargets(excludedFolderIds);
    const hasMovableToRoot = parsedRefs.some((ref) => {
      if (ref.kind === 'folder') {
        return folders.find((f) => f.id === ref.id)?.parentId !== null;
      }
      return documents.find((d) => d.id === ref.id)?.folderId !== null;
    });

    return (
      <>
        <ContextMenuLabel>Выбрано: {keys.length}</ContextMenuLabel>
        {selectedDocs.length > 0 && (
          <ContextMenuItem
            icon={<FileText />}
            onClick={() => openDocumentTabs(selectedDocs.map((d) => d.id))}
          >
            Открыть во вкладках ({selectedDocs.length})
          </ContextMenuItem>
        )}
        {parsedRefs.length > 0 && (
          <ContextMenuSubmenu label="Переместить в…" icon={<FolderInput />}>
            <ContextMenuItem
              disabled={!hasMovableToRoot}
              icon={<Folder />}
              onClick={() => void batchMoveNodes(parsedRefs, null)}
            >
              Корень проекта
            </ContextMenuItem>
            {folderTargets.length > 0 && <ContextMenuSeparator />}
            {folderTargets.map(({ folder, depth }) => (
              <ContextMenuItem
                key={folder.id}
                icon={<Folder />}
                onClick={() => void batchMoveNodes(parsedRefs, folder.id)}
              >
                <span style={{ paddingLeft: `${depth * 0.625}rem` }}>{folder.name}</span>
              </ContextMenuItem>
            ))}
          </ContextMenuSubmenu>
        )}
        {selectedDocs.length > 0 && (
          <ContextMenuItem
            icon={<Download />}
            onClick={() => {
              for (const doc of selectedDocs) {
                downloadReportMarkdown(doc.name, draftContentByDocId[doc.id] ?? doc.content);
              }
            }}
          >
            Скачать (.md) ({selectedDocs.length})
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
            icon={<FilePlus2 />}
            onClick={() => startInlineCreateDocument(folder.id)}
          >
            Новый документ здесь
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
          <ContextMenuItem
            icon={<Download />}
            onClick={() =>
              downloadReportMarkdown(doc.name, draftContentByDocId[doc.id] ?? doc.content)
            }
          >
            Скачать (.md)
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
        {activeSelectionKeys.length > 1 && (
          <>
            {renderMultiSelectionMenuItems(activeSelectionKeys)}
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem
          icon={<FilePlus2 />}
          onClick={() => startInlineCreateDocument(null)}
        >
          Новый документ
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

  const requestDeleteTemplates = (templateIds: string[]) => {
    const validIds = templateIds.filter((id) => existingTemplateIdSet.has(id));
    if (validIds.length === 0) return;
    if (validIds.length === 1) {
      void deleteTemplate(validIds[0]!);
      setSelectedTemplateIds((prev) => prev.filter((id) => id !== validIds[0]));
      return;
    }
    setDeleteDialogState({
      target: { kind: 'templates', count: validIds.length },
      execute: () => {
        void deleteTemplates(validIds);
        setSelectedTemplateIds([]);
        setFocusedTemplateId(null);
        templateAnchorRef.current = null;
      },
    });
  };

  const createDocumentsFromTemplates = (list: ReportTemplate[], targetFolderId: string | null = null) => {
    if (list.length === 0) return;
    if (list.length === 1 && list[0]) {
      startInlineCreateDocument(targetFolderId, {
        initialContent: list[0].content,
        suggestedName: `${list[0].name.replace(/\s+/g, '_')}.md`,
      });
      return;
    }
    for (const tpl of list) {
      void createDocument(
        `${tpl.name.replace(/\s+/g, '_')}.md`,
        targetFolderId,
        tpl.content
      );
    }
  };

  const prepareTemplateContext = (templateId: string | null, anchorEl: Element | null) => {
    setTemplateContextHighlightId(templateId);
    setTemplateContextAnchor(anchorEl);
    if (!templateId) {
      setTemplateContextTarget({ kind: 'empty' });
      return;
    }
    if (
      effectiveSelectedTemplateIds.length > 1 &&
      effectiveSelectedTemplateIds.includes(templateId)
    ) {
      const tplMap = new Map(templates.map((t) => [t.id, t]));
      const selectedList = effectiveSelectedTemplateIds
        .map((id) => tplMap.get(id))
        .filter((t): t is ReportTemplate => Boolean(t));
      if (selectedList.length > 1) {
        setTemplateContextTarget({ kind: 'multi', templates: selectedList });
        return;
      }
    }
    const single = templates.find((t) => t.id === templateId);
    setTemplateContextTarget(single ? { kind: 'single', template: single } : { kind: 'empty' });
  };

  const handleTemplateClick = (tpl: ReportTemplate, event: MouseEvent<HTMLDivElement>) => {
    if (consumeTemplatesSuppressedClick()) return;
    templatesContainerRef.current?.focus({ preventScroll: true });

    if (event.shiftKey && templateAnchorRef.current) {
      const anchorIdx = templateOrder.indexOf(templateAnchorRef.current);
      const targetIdx = templateOrder.indexOf(tpl.id);
      if (anchorIdx >= 0 && targetIdx >= 0) {
        const start = Math.min(anchorIdx, targetIdx);
        const end = Math.max(anchorIdx, targetIdx);
        setSelectedTemplateIds(templateOrder.slice(start, end + 1));
        setFocusedTemplateId(tpl.id);
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      const exists = effectiveSelectedTemplateIds.includes(tpl.id);
      const next = exists
        ? effectiveSelectedTemplateIds.filter((id) => id !== tpl.id)
        : [...effectiveSelectedTemplateIds, tpl.id];
      setSelectedTemplateIds(next);
      setFocusedTemplateId(tpl.id);
      templateAnchorRef.current = tpl.id;
      return;
    }

    setSelectedTemplateIds([tpl.id]);
    setFocusedTemplateId(tpl.id);
    templateAnchorRef.current = tpl.id;
    createDocumentsFromTemplates([tpl], null);
  };

  const handleTemplatesKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (templates.length === 0) return;

    const currentIdx = activeFocusedTemplateId
      ? templateOrder.indexOf(activeFocusedTemplateId)
      : -1;
    const currentTpl = currentIdx >= 0 ? templates[currentIdx] : undefined;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIdx = currentIdx < 0 ? 0 : Math.min(templates.length - 1, currentIdx + 1);
      const nextTpl = templates[nextIdx];
      if (!nextTpl) return;
      if (event.shiftKey && templateAnchorRef.current) {
        const anchorIdx = templateOrder.indexOf(templateAnchorRef.current);
        if (anchorIdx >= 0) {
          const start = Math.min(anchorIdx, nextIdx);
          const end = Math.max(anchorIdx, nextIdx);
          setSelectedTemplateIds(templateOrder.slice(start, end + 1));
          setFocusedTemplateId(nextTpl.id);
          return;
        }
      }
      setSelectedTemplateIds([nextTpl.id]);
      setFocusedTemplateId(nextTpl.id);
      templateAnchorRef.current = nextTpl.id;
      templateElementsRef.current.get(nextTpl.id)?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIdx = currentIdx < 0 ? templates.length - 1 : Math.max(0, currentIdx - 1);
      const prevTpl = templates[prevIdx];
      if (!prevTpl) return;
      if (event.shiftKey && templateAnchorRef.current) {
        const anchorIdx = templateOrder.indexOf(templateAnchorRef.current);
        if (anchorIdx >= 0) {
          const start = Math.min(anchorIdx, prevIdx);
          const end = Math.max(anchorIdx, prevIdx);
          setSelectedTemplateIds(templateOrder.slice(start, end + 1));
          setFocusedTemplateId(prevTpl.id);
          return;
        }
      }
      setSelectedTemplateIds([prevTpl.id]);
      setFocusedTemplateId(prevTpl.id);
      templateAnchorRef.current = prevTpl.id;
      templateElementsRef.current.get(prevTpl.id)?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if ((event.key === 'Enter' || event.key === ' ') && currentTpl) {
      event.preventDefault();
      createDocumentsFromTemplates([currentTpl], null);
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      const targetIds =
        effectiveSelectedTemplateIds.length > 0
          ? effectiveSelectedTemplateIds
          : activeFocusedTemplateId
            ? [activeFocusedTemplateId]
            : [];
      if (targetIds.length > 0) {
        event.preventDefault();
        requestDeleteTemplates(targetIds);
      }
      return;
    }

    if (event.key === 'Escape') {
      if (templateContextMenuOpen) {
        setTemplateContextMenuOpen(false);
        return;
      }
      if (effectiveSelectedTemplateIds.length > 0) {
        event.preventDefault();
        setSelectedTemplateIds([]);
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      setSelectedTemplateIds(templateOrder);
      setFocusedTemplateId(templateOrder[templateOrder.length - 1] ?? null);
      templateAnchorRef.current = templateOrder[0] ?? null;
      return;
    }

    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
      event.preventDefault();
      const targetId = activeFocusedTemplateId ?? null;
      const anchorEl = targetId
        ? templateElementsRef.current.get(targetId) ?? templatesContainerRef.current
        : templatesContainerRef.current;
      prepareTemplateContext(targetId, anchorEl);
      setTemplateContextMenuOpen(true);
    }
  };

  const startTemplateDrag = (event: DragEvent<HTMLElement>, tpl: ReportTemplate) => {
    const tplMap = new Map(templates.map((t) => [t.id, t]));
    const draggedList =
      effectiveSelectedTemplateIds.length > 1 && effectiveSelectedTemplateIds.includes(tpl.id)
        ? effectiveSelectedTemplateIds
            .map((id) => tplMap.get(id))
            .filter((t): t is ReportTemplate => Boolean(t))
        : [tpl];

    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/plain', tpl.name);
    clearWorkspaceDragData();
    setDraggedNodes([]);
    setDraggedTemplates(draggedList);
  };

  const renderTemplateMultiItems = (selectedList: ReportTemplate[]) => (
    <>
      <ContextMenuLabel>Выбрано шаблонов: {selectedList.length}</ContextMenuLabel>
      <ContextMenuItem
        icon={<FilePlus2 />}
        onClick={() => createDocumentsFromTemplates(selectedList, null)}
      >
        Создать документы ({selectedList.length})
      </ContextMenuItem>
      <ContextMenuItem
        icon={<Download />}
        onClick={() => {
          for (const tpl of selectedList) {
            downloadReportMarkdown(toTemplateDownloadName(tpl.name), tpl.content);
          }
        }}
      >
        Скачать (.md) ({selectedList.length})
      </ContextMenuItem>
      <ContextMenuItem
        icon={<X />}
        onClick={() => {
          setSelectedTemplateIds([]);
          setFocusedTemplateId(null);
          templateAnchorRef.current = null;
        }}
      >
        Снять выделение
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        destructive
        icon={<Trash2 />}
        shortcut="Del"
        onClick={() => requestDeleteTemplates(selectedList.map((t) => t.id))}
      >
        Удалить выбранные ({selectedList.length})
      </ContextMenuItem>
    </>
  );

  const renderTemplateContextMenuContent = () => {
    if (templateContextTarget.kind === 'multi') {
      return renderTemplateMultiItems(templateContextTarget.templates);
    }

    if (templateContextTarget.kind === 'single') {
      const { template } = templateContextTarget;
      return (
        <>
          <ContextMenuItem
            icon={<FilePlus2 />}
            shortcut="Enter"
            onClick={() => createDocumentsFromTemplates([template], null)}
          >
            Создать документ
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Download />}
            onClick={() =>
              downloadReportMarkdown(toTemplateDownloadName(template.name), template.content)
            }
          >
            Скачать (.md)
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteTemplates([template.id])}
          >
            Удалить
          </ContextMenuItem>
        </>
      );
    }

    const tplMap = new Map(templates.map((t) => [t.id, t]));
    const multiList = effectiveSelectedTemplateIds
      .map((id) => tplMap.get(id))
      .filter((t): t is ReportTemplate => Boolean(t));

    return (
      <>
        {multiList.length > 1 && (
          <>
            {renderTemplateMultiItems(multiList)}
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem
          icon={<Upload />}
          onClick={() => templateFileInputRef.current?.click()}
        >
          Импортировать шаблоны…
        </ContextMenuItem>
      </>
    );
  };

  return (
    <div ref={explorerBodyRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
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
              const isExternal = isExternalFileDrag(event);
              if (
                isExternal ||
                canDropInternalToFolder(null) ||
                draggedTemplates.length > 0
              ) {
                event.preventDefault();
                event.dataTransfer.dropEffect =
                  isExternal || draggedTemplates.length > 0 ? 'copy' : 'move';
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
                  Создайте пустой Markdown-документ или выберите готовый шаблон ниже.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => startInlineCreateDocument(null)}
                  >
                    Новый документ
                  </Button>
                </div>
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
                          initialValue={
                            row.mode === 'folder'
                              ? ''
                              : (row.suggestedName ?? 'Новый_документ.md')
                          }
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
                              void createDocument(val, row.parentId, row.initialContent);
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
                          const isExternal = isExternalFileDrag(e);
                          if (
                            isExternal ||
                            canDropInternalToFolder(folder.id) ||
                            draggedTemplates.length > 0
                          ) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect =
                              isExternal || draggedTemplates.length > 0 ? 'copy' : 'move';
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

                  const { doc } = row;
                  const isRenaming =
                    inlineAction?.mode === 'rename-doc' && inlineAction.docId === doc.id;
                  const isDirty = Boolean(dirtyDocIds[doc.id]);
                  const isActiveTab = activeTabId === doc.id;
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
                      draggable={!isRenaming && isMultiSelected}
                      onDragStart={(e) => startInternalDrag(e, 'document', doc.id)}
                      onDragEnd={() => {
                        clearWorkspaceDragData();
                        setDraggedNodes([]);
                        setDropTargetId(null);
                      }}
                      onDragOver={(e) => {
                        const isExternal = isExternalFileDrag(e);
                        if (
                          isExternal ||
                          canDropInternalToFolder(doc.folderId) ||
                          draggedTemplates.length > 0
                        ) {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect =
                            isExternal || draggedTemplates.length > 0 ? 'copy' : 'move';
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
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            isDirty ? 'bg-accent' : 'bg-text-muted/65'
                          )}
                        />
                      </span>

                      <div
                        data-row-drag-handle="true"
                        draggable={!isRenaming}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          const rowEl = e.currentTarget.closest<HTMLElement>('[data-node-key]');
                          if (rowEl && e.dataTransfer.setDragImage) {
                            e.dataTransfer.setDragImage(rowEl, 16, 14);
                          }
                          startInternalDrag(e, 'document', doc.id);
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
                          <span className="min-w-0 truncate text-xs">
                            {doc.name}
                          </span>
                        )}
                      </div>

                      {!isRenaming && (
                        <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />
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

      {templatesDrawerOpen && (
        <PanelSplitter
          orientation="horizontal"
          label="Изменить высоту панели шаблонов"
          value={effectiveTemplatesHeight}
          min={TEMPLATES_MIN_HEIGHT}
          max={maxTemplatesHeight}
          invertDelta
          className="h-1.5 bg-panel"
          onDraggingChange={setIsResizingTemplates}
          onResize={(nextHeight) => {
            const clamped = Math.max(
              TEMPLATES_MIN_HEIGHT,
              Math.min(maxTemplatesHeight, nextHeight)
            );
            setTemplatesDrawerHeight(clamped);
          }}
        />
      )}

      <section
        aria-label="Шаблоны документов"
        style={{
          height: templatesDrawerOpen
            ? `${effectiveTemplatesHeight / 16}rem`
            : 'calc(2.25rem + 1px)',
        }}
        onDragOver={(e) => {
          if (isExternalFileDrag(e)) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            setIsTemplatesFileDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsTemplatesFileDragOver(false);
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            setIsTemplatesFileDragOver(false);
            void importTemplateFiles(Array.from(e.dataTransfer.files)).then((count) => {
              if (count > 0) setTemplatesDrawerOpen(true);
            });
          }
        }}
        className={cn(
          'relative flex shrink-0 flex-col border-t border-border-subtle bg-panel-subtle select-none',
          !isResizingTemplates && 'transition-[height] duration-200 ease-[var(--ease-standard)]',
          isTemplatesFileDragOver && 'ring-1 ring-inset ring-accent bg-accent-subtle/15'
        )}
      >
        <div className="flex h-9 w-full shrink-0 items-center justify-between gap-1 px-3 transition-colors hover:bg-surface/45">
          <button
            type="button"
            aria-expanded={templatesDrawerOpen}
            onClick={() => setTemplatesDrawerOpen((open) => !open)}
            className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1 text-left outline-none"
          >
            <span className="truncate text-[0.6875rem] tracking-wide text-text-secondary uppercase">
              Шаблоны документов
            </span>
            <span className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-text-muted">
              {templates.length}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              size="xs"
              variant="ghost"
              label="Импортировать шаблон"
              icon={<Upload className="h-3 w-3" />}
              onClick={() => templateFileInputRef.current?.click()}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label={templatesDrawerOpen ? 'Свернуть шаблоны' : 'Развернуть шаблоны'}
              onClick={() => setTemplatesDrawerOpen((open) => !open)}
              className="flex h-6 w-5 cursor-pointer items-center justify-center text-text-secondary hover:text-text-primary"
            >
              <ChevronUp
                className={cn(
                  'h-3.5 w-3.5 shrink-0 transition-transform duration-200',
                  templatesDrawerOpen && 'rotate-180'
                )}
              />
            </button>
          </div>
          <input
            ref={templateFileInputRef}
            type="file"
            multiple
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) {
                void importTemplateFiles(files).then((count) => {
                  if (count > 0) setTemplatesDrawerOpen(true);
                });
              }
              e.target.value = '';
            }}
          />
        </div>

        <div
          aria-hidden={!templatesDrawerOpen}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <ControlledContextMenu
            open={templateContextMenuOpen}
            onOpenChange={(open) => {
              setTemplateContextMenuOpen(open);
              if (!open) {
                setTemplateContextAnchor(null);
                setTemplateContextHighlightId(null);
              }
            }}
            anchor={templateContextAnchor}
            trigger={
              <div
                ref={templatesContainerRef}
                tabIndex={templatesDrawerOpen ? 0 : -1}
                role="listbox"
                aria-multiselectable="true"
                aria-label="Список шаблонов документов"
                onFocus={() => setIsTemplatesFocused(true)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setIsTemplatesFocused(false);
                  }
                }}
                onKeyDown={handleTemplatesKeyDown}
                onContextMenu={(event) => {
                  const targetEl = event.target instanceof Element ? event.target : null;
                  const rowEl = targetEl?.closest<HTMLElement>('[data-node-key]');
                  prepareTemplateContext(rowEl?.dataset.nodeKey ?? null, null);
                }}
                onTouchStart={(event) => {
                  const targetEl = event.target instanceof Element ? event.target : null;
                  const rowEl = targetEl?.closest<HTMLElement>('[data-node-key]');
                  prepareTemplateContext(rowEl?.dataset.nodeKey ?? null, null);
                }}
                className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-border-subtle bg-panel outline-none"
              >
                <div
                  ref={templatesScrollRef}
                  onMouseDown={handleTemplatesContainerMouseDown}
                  onClick={(event) => {
                    if (consumeTemplatesSuppressedClick()) return;
                    if (event.target === event.currentTarget) {
                      setSelectedTemplateIds([]);
                      setFocusedTemplateId(null);
                      templateAnchorRef.current = null;
                    }
                  }}
                  className="relative min-h-0 flex-1 overflow-y-auto py-1"
                >
                  {templatesMarqueeBox && (
                    <div
                      aria-hidden="true"
                      style={{
                        left: `${templatesMarqueeBox.left}px`,
                        top: `${templatesMarqueeBox.top}px`,
                        width: `${templatesMarqueeBox.width}px`,
                        height: `${templatesMarqueeBox.height}px`,
                      }}
                      className="pointer-events-none absolute z-20 rounded-[2px] border border-accent bg-accent/15"
                    />
                  )}
                  {templates.length === 0 ? (
                    <div className="px-3 py-3 text-center text-[0.6875rem] text-text-muted">
                      Шаблоны отсутствуют
                    </div>
                  ) : (
                    templates.map((tpl) => {
                      const isSelected = effectiveSelectedTemplateIds.includes(tpl.id);
                      const isMultiSelected =
                        effectiveSelectedTemplateIds.length > 1 && isSelected;
                      const isKeyboardFocused =
                        isTemplatesFocused &&
                        !templateContextMenuOpen &&
                        activeFocusedTemplateId === tpl.id;
                      const isContextTargeted =
                        templateContextMenuOpen && templateContextHighlightId === tpl.id;

                      return (
                        <div
                          key={tpl.id}
                          ref={(el) => {
                            if (el) templateElementsRef.current.set(tpl.id, el);
                            else templateElementsRef.current.delete(tpl.id);
                          }}
                          role="option"
                          aria-selected={isSelected}
                          data-node-key={tpl.id}
                          draggable={isMultiSelected}
                          title={tpl.description ? `${tpl.name} — ${tpl.description}` : tpl.name}
                          onDragStart={(e) => startTemplateDrag(e, tpl)}
                          onDragEnd={() => {
                            setDraggedTemplates([]);
                            setDropTargetId(null);
                          }}
                          onClick={(e) => handleTemplateClick(tpl, e)}
                          className={cn(
                            'group relative flex h-7 cursor-pointer items-center gap-1.5 pl-3 pr-2',
                            isMultiSelected
                              ? 'bg-accent-subtle text-text-bright'
                              : isSelected
                                ? 'bg-surface text-text-primary'
                                : isKeyboardFocused
                                  ? 'bg-surface/40 text-text-primary shadow-[inset_0_0_0_1px_var(--border-default)]'
                                  : isContextTargeted
                                    ? 'bg-surface/50 text-text-primary'
                                    : 'text-text-secondary hover:bg-surface/50 hover:text-text-primary'
                          )}
                        >
                          <div
                            data-row-drag-handle="true"
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              const rowEl = e.currentTarget.closest<HTMLElement>('[data-node-key]');
                              if (rowEl && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(rowEl, 16, 14);
                              }
                              startTemplateDrag(e, tpl);
                            }}
                            onDragEnd={() => {
                              setDraggedTemplates([]);
                              setDropTargetId(null);
                            }}
                            className="flex min-w-0 max-w-full items-center gap-1.5"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                            <span className="min-w-0 truncate text-xs">{tpl.name}</span>
                          </div>

                          <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />

                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                            <IconButton
                              size="xs"
                              variant="ghost"
                              tabIndex={templatesDrawerOpen ? 0 : -1}
                              label={`Скачать шаблон «${tpl.name}»`}
                              icon={<Download className="h-3 w-3" />}
                              onDragStart={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadReportMarkdown(
                                  toTemplateDownloadName(tpl.name),
                                  tpl.content
                                );
                              }}
                              className="h-5 w-5"
                            />
                            <IconButton
                              size="xs"
                              variant="ghost"
                              tabIndex={templatesDrawerOpen ? 0 : -1}
                              label={`Удалить шаблон «${tpl.name}»`}
                              icon={<Trash2 className="h-3 w-3" />}
                              onDragStart={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                requestDeleteTemplates([tpl.id]);
                              }}
                              className="h-5 w-5"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            }
          >
            {renderTemplateContextMenuContent()}
          </ControlledContextMenu>
        </div>
      </section>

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
    </div>
  );
}
