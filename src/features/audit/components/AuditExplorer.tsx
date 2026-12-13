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
  Calculator,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FilePlus2,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GitCompareArrows,
  Pencil,
  Play,
  Power,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUDIT_SCENARIO_META,
  BUILT_IN_AUDIT_TEMPLATES,
  validateAuditFolderName,
  validateAuditScriptName,
  type AuditFolder,
  type AuditScenarioMode,
  type AuditScript,
  type AuditTemplate,
} from '@/entities/audit/types';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import { adaptAuditTemplateToProjectSchema } from '@/features/audit/adapters/templateAdapter';
import {
  DeleteAuditConfirmDialog,
  type DeleteAuditConfirmTarget,
} from '@/features/audit/components/AuditTreeDialogs';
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
import { Menu, MenuItem } from '@/shared/ui/Menu';
import { useAuditStore, type BatchAuditTreeNodeRef } from '@/store/auditStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

type NodeKind = 'folder' | 'script';

function makeNodeKey(kind: NodeKind, id: string): string {
  return `${kind}:${id}`;
}

function parseNodeKey(key: string): BatchAuditTreeNodeRef | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon);
  const id = key.slice(colon + 1);
  if ((kind === 'folder' || kind === 'script') && id) {
    return { kind, id };
  }
  return null;
}

function collectFolderDescendantIds(folderId: string, folders: AuditFolder[]): Set<string> {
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

function ScenarioIcon({
  mode,
  className,
}: {
  mode: AuditScenarioMode;
  className?: string;
}) {
  if (mode === 'reconciliation') {
    return <GitCompareArrows className={cn('h-3.5 w-3.5 shrink-0 text-text-secondary', className)} />;
  }
  if (mode === 'formula') {
    return <Calculator className={cn('h-3.5 w-3.5 shrink-0 text-text-secondary', className)} />;
  }
  return <ShieldCheck className={cn('h-3.5 w-3.5 shrink-0 text-text-secondary', className)} />;
}

const DEFAULT_SCRIPT_NAMES: Record<AuditScenarioMode, string> = {
  rule: 'Новое правило',
  reconciliation: 'Новая сверка',
  formula: 'Новая формула',
};

type VisibleAuditRow =
  | {
      type: 'inline-create';
      mode: 'folder' | 'script';
      key: string;
      parentId: string | null;
      depth: number;
      scenarioMode?: AuditScenarioMode;
      initialCode?: string;
      suggestedName?: string;
    }
  | {
      type: 'folder';
      key: string;
      folder: AuditFolder;
      depth: number;
      parentKey: string | null;
      isExpanded: boolean;
      hasChildren: boolean;
    }
  | {
      type: 'script';
      key: string;
      script: AuditScript;
      depth: number;
      parentKey: string | null;
    };

type ContextTarget =
  | { kind: 'root' }
  | { kind: 'folder'; folder: AuditFolder }
  | { kind: 'script'; script: AuditScript }
  | { kind: 'multi'; keys: string[] };

export function AuditExplorerHeaderActions() {
  const selection = useAuditStore((state) => state.selection);
  const scripts = useAuditStore((state) => state.scripts);
  const folders = useAuditStore((state) => state.folders);
  const startInlineCreateScript = useAuditStore((state) => state.startInlineCreateScript);
  const startInlineCreateFolder = useAuditStore((state) => state.startInlineCreateFolder);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);

  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);

  const resolveParentFolderId = useMemo((): string | null => {
    if (selection.type === 'folder' && folders.some((f) => f.id === selection.folderId)) {
      return selection.folderId;
    }
    if (selection.type === 'script') {
      return scripts.find((s) => s.id === selection.scriptId)?.folderId ?? null;
    }
    return null;
  }, [selection, folders, scripts]);

  const startScenarioCreate = (scenarioMode: AuditScenarioMode) => {
    const starter = BUILT_IN_AUDIT_TEMPLATES.find((t) => t.mode === scenarioMode);
    const code = starter ? adaptAuditTemplateToProjectSchema(starter.code, schema) : undefined;
    startInlineCreateScript(resolveParentFolderId, {
      scenarioMode,
      initialCode: code,
      suggestedName: DEFAULT_SCRIPT_NAMES[scenarioMode],
    });
  };

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Menu
        align="end"
        sideOffset={4}
        className="min-w-52 p-0.5"
        trigger={
          <IconButton
            size="xs"
            variant="ghost"
            label="Новый скрипт (правило, сверка, формула)"
            icon={<FilePlus2 className="h-3.5 w-3.5" />}
          />
        }
      >
        <MenuItem
          icon={<ShieldCheck className="h-3.5 w-3.5 text-text-secondary" />}
          onClick={() => startScenarioCreate('rule')}
        >
          Аудит правил (ПРАВИЛО)
        </MenuItem>
        <MenuItem
          icon={<GitCompareArrows className="h-3.5 w-3.5 text-text-secondary" />}
          onClick={() => startScenarioCreate('reconciliation')}
        >
          Сверка источников (СВЕРКА)
        </MenuItem>
        <MenuItem
          icon={<Calculator className="h-3.5 w-3.5 text-text-secondary" />}
          onClick={() => startScenarioCreate('formula')}
        >
          Вычисление (ФОРМУЛА)
        </MenuItem>
      </Menu>

      <IconButton
        size="xs"
        variant="ghost"
        label="Новая папка"
        icon={<FolderPlus className="h-3.5 w-3.5" />}
        onClick={() => startInlineCreateFolder(resolveParentFolderId)}
      />
    </div>
  );
}

const TEMPLATES_MIN_HEIGHT = 110;
const TEMPLATES_MAX_HEIGHT = 460;
const TEMPLATES_DEFAULT_HEIGHT = 210;
const TREE_MIN_HEIGHT = 88;

export function AuditExplorer() {
  const loading = useAuditStore((state) => state.loading);
  const loadError = useAuditStore((state) => state.loadError);
  const folders = useAuditStore((state) => state.folders);
  const scripts = useAuditStore((state) => state.scripts);
  const expandedFolderIds = useAuditStore((state) => state.expandedFolderIds);
  const selection = useAuditStore((state) => state.selection);
  const activeTabId = useAuditStore((state) => state.activeTabId);
  const dirtyScriptIds = useAuditStore((state) => state.dirtyScriptIds);
  const inlineAction = useAuditStore((state) => state.inlineAction);

  const openScriptTab = useAuditStore((state) => state.openScriptTab);
  const openScriptTabs = useAuditStore((state) => state.openScriptTabs);
  const setSelection = useAuditStore((state) => state.setSelection);
  const toggleFolderExpanded = useAuditStore((state) => state.toggleFolderExpanded);
  const setFolderExpanded = useAuditStore((state) => state.setFolderExpanded);
  const startInlineCreateFolder = useAuditStore((state) => state.startInlineCreateFolder);
  const startInlineCreateScript = useAuditStore((state) => state.startInlineCreateScript);
  const startInlineRenameFolder = useAuditStore((state) => state.startInlineRenameFolder);
  const startInlineRenameScript = useAuditStore((state) => state.startInlineRenameScript);
  const clearInlineAction = useAuditStore((state) => state.clearInlineAction);
  const createFolder = useAuditStore((state) => state.createFolder);
  const renameFolder = useAuditStore((state) => state.renameFolder);
  const deleteFolder = useAuditStore((state) => state.deleteFolder);
  const createScript = useAuditStore((state) => state.createScript);
  const duplicateScript = useAuditStore((state) => state.duplicateScript);
  const renameScript = useAuditStore((state) => state.renameScript);
  const deleteScript = useAuditStore((state) => state.deleteScript);
  const toggleScriptEnabled = useAuditStore((state) => state.toggleScriptEnabled);
  const batchMoveNodes = useAuditStore((state) => state.batchMoveNodes);
  const batchDeleteNodes = useAuditStore((state) => state.batchDeleteNodes);
  const runScript = useAuditStore((state) => state.runScript);

  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);

  const uiScale = useWorkspaceStore((state) => state.uiScale);
  const openAuditBottomPanelTab = useWorkspaceStore((state) => state.openAuditBottomPanelTab);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [isTreeFocused, setIsTreeFocused] = useState(false);
  const anchorKeyRef = useRef<string | null>(null);

  const [draggedNodes, setDraggedNodes] = useState<BatchAuditTreeNodeRef[]>([]);
  const [draggedTemplate, setDraggedTemplate] = useState<AuditTemplate | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | '__root__' | null>(null);

  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState<ContextTarget>({ kind: 'root' });
  const [contextAnchor, setContextAnchor] = useState<Element | null>(null);
  const [contextHighlightKey, setContextHighlightKey] = useState<string | null>(null);

  const [deleteDialogState, setDeleteDialogState] = useState<{
    target: DeleteAuditConfirmTarget;
    execute: () => void;
  } | null>(null);

  const [templatesDrawerOpen, setTemplatesDrawerOpen] = useState(false);
  const [templatesDrawerHeight, setTemplatesDrawerHeight] = useState(TEMPLATES_DEFAULT_HEIGHT);
  const [isResizingTemplates, setIsResizingTemplates] = useState(false);
  const [explorerHeight, setExplorerHeight] = useState(0);

  const explorerBodyRef = useRef<HTMLDivElement>(null);
  const treeContainerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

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

  const visibleRows = useMemo<VisibleAuditRow[]>(() => {
    const foldersByParent = new Map<string | null, AuditFolder[]>();
    for (const folder of folders) {
      const list = foldersByParent.get(folder.parentId) ?? [];
      list.push(folder);
      foldersByParent.set(folder.parentId, list);
    }
    for (const list of foldersByParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }

    const scriptsByFolder = new Map<string | null, AuditScript[]>();
    for (const script of scripts) {
      const list = scriptsByFolder.get(script.folderId) ?? [];
      list.push(script);
      scriptsByFolder.set(script.folderId, list);
    }
    for (const list of scriptsByFolder.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }

    const folderHasChildren = new Set<string>();
    for (const f of folders) {
      if (f.parentId) folderHasChildren.add(f.parentId);
    }
    for (const s of scripts) {
      if (s.folderId) folderHasChildren.add(s.folderId);
    }

    const rows: VisibleAuditRow[] = [];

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
          (inlineAction?.mode === 'create-folder' || inlineAction?.mode === 'create-script') &&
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

      if (inlineAction?.mode === 'create-script' && inlineAction.parentId === parentId) {
        rows.push({
          type: 'inline-create',
          mode: 'script',
          key: `inline-create-script:${parentId ?? 'root'}:${inlineAction.requestId}`,
          parentId,
          depth,
          scenarioMode: inlineAction.scenarioMode,
          initialCode: inlineAction.initialCode,
          suggestedName: inlineAction.suggestedName,
        });
      }

      const childScripts = scriptsByFolder.get(parentId) ?? [];
      for (const script of childScripts) {
        rows.push({
          type: 'script',
          key: makeNodeKey('script', script.id),
          script,
          depth,
          parentKey,
        });
      }
    };

    appendBranch(null, 0, null);
    return rows;
  }, [folders, scripts, expandedFolderIds, inlineAction]);

  const existingNodeKeysSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of folders) set.add(makeNodeKey('folder', f.id));
    for (const s of scripts) set.add(makeNodeKey('script', s.id));
    return set;
  }, [folders, scripts]);

  const effectiveSelectedKeys = useMemo(
    () => selectedKeys.filter((k) => existingNodeKeysSet.has(k)),
    [selectedKeys, existingNodeKeysSet]
  );

  const storeSelectionKey = useMemo(() => {
    if (selection.type === 'folder') return makeNodeKey('folder', selection.folderId);
    if (selection.type === 'script') return makeNodeKey('script', selection.scriptId);
    if (activeTabId) return makeNodeKey('script', activeTabId);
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
          (r): r is Exclude<VisibleAuditRow, { type: 'inline-create' }> =>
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
          } else if (parsed?.kind === 'script') {
            setSelection({ type: 'script', scriptId: parsed.id });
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
    } else {
      setSelection({ type: 'script', scriptId: parsed.id });
      openScriptTab(parsed.id);
    }
  };

  const clearTreeSelection = () => {
    setSelectedKeys([]);
    setFocusedKey(null);
    anchorKeyRef.current = null;
    setSelection({ type: 'none' });
  };

  const handleNodeClick = (
    row: Exclude<VisibleAuditRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    if (consumeSuppressedClick()) return;
    treeContainerRef.current?.focus({ preventScroll: true });

    if (event.shiftKey && anchorKeyRef.current) {
      const anchorIdx = selectableRowOrder.indexOf(anchorKeyRef.current);
      const targetIdx = selectableRowOrder.indexOf(row.key);
      if (anchorIdx >= 0 && targetIdx >= 0) {
        const start = Math.min(anchorIdx, targetIdx);
        const end = Math.max(anchorIdx, targetIdx);
        const range = selectableRowOrder.slice(start, end + 1);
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
        else if (parsed?.kind === 'script') setSelection({ type: 'script', scriptId: parsed.id });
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
      openScriptTab(row.script.id);
    }
  };

  const handleNodeDoubleClick = (
    row: Exclude<VisibleAuditRow, { type: 'inline-create' }>,
    event: MouseEvent<HTMLDivElement>
  ) => {
    event.stopPropagation();
    if (row.type === 'folder') {
      startInlineRenameFolder(row.folder.id);
    } else {
      startInlineRenameScript(row.script.id);
    }
  };

  const requestDeleteForKeys = (keys: string[]) => {
    if (keys.length === 0) return;

    const refs: BatchAuditTreeNodeRef[] = [];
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
        const affectedScriptsCount = scripts.filter(
          (s) => s.folderId !== null && folderTreeIds.has(s.folderId)
        ).length;
        setDeleteDialogState({
          target: { kind: 'folder', name: folder.name, affectedScriptsCount },
          execute: () => void deleteFolder(folder.id),
        });
        return;
      }
      const script = scripts.find((s) => s.id === single.id);
      if (!script) return;
      setDeleteDialogState({
        target: { kind: 'script', name: script.name },
        execute: () => void deleteScript(script.id),
      });
      return;
    }

    const folderCount = refs.filter((p) => p.kind === 'folder').length;
    const scriptsCount = refs.filter((p) => p.kind === 'script').length;
    setDeleteDialogState({
      target: { kind: 'multi', foldersCount: folderCount, scriptsCount },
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
    const script = scripts.find((s) => s.id === parsed.id);
    return script ? { kind: 'script', script } : { kind: 'root' };
  };

  const prepareContextForKey = (nodeKey: string | null, anchorElement: Element | null) => {
    setContextHighlightKey(nodeKey);
    setContextTarget(buildContextTargetForKey(nodeKey));
    setContextAnchor(anchorElement);
  };

  const handleTreeContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    const targetEl = event.target instanceof Element ? event.target : null;
    const nodeEl = targetEl?.closest<HTMLElement>('[data-node-key]');
    prepareContextForKey(nodeEl?.dataset.nodeKey ?? null, null);
  };

  const handleTreeTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const targetEl = event.target instanceof Element ? event.target : null;
    const nodeEl = targetEl?.closest<HTMLElement>('[data-node-key]');
    prepareContextForKey(nodeEl?.dataset.nodeKey ?? null, null);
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
      (r): r is Exclude<VisibleAuditRow, { type: 'inline-create' }> =>
        r.type !== 'inline-create'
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

    if (event.key === 'ArrowRight' && currentRow?.type === 'folder') {
      event.preventDefault();
      if (!currentRow.isExpanded) {
        setFolderExpanded(currentRow.folder.id, true);
      } else if (selectableRows[currentIdx + 1]?.parentKey === currentRow.key) {
        const childKey = selectableRows[currentIdx + 1]!.key;
        setFocusedKey(childKey);
        rowElementsRef.current.get(childKey)?.scrollIntoView({ block: 'nearest' });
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
        startInlineRenameScript(currentRow.script.id);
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
        else if (parsed?.kind === 'script') setSelection({ type: 'script', scriptId: parsed.id });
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
      return scripts.find((s) => s.id === node.id)?.folderId !== targetFolderId;
    });
  };

  const createFromTemplate = (tpl: AuditTemplate, targetFolderId: string | null) => {
    startInlineCreateScript(targetFolderId, {
      scenarioMode: tpl.mode,
      initialCode: adaptAuditTemplateToProjectSchema(tpl.code, schema),
      suggestedName: tpl.name,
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

    if (draggedTemplate) {
      const tpl = draggedTemplate;
      setDraggedTemplate(null);
      createFromTemplate(tpl, targetFolderId);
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
    let nodesToDrag: BatchAuditTreeNodeRef[];
    if (activeSelectionKeys.length > 1 && activeSelectionKeys.includes(key)) {
      nodesToDrag = activeSelectionKeys
        .map((k) => parseNodeKey(k))
        .filter((parsed): parsed is BatchAuditTreeNodeRef => parsed !== null);
    } else {
      nodesToDrag = [{ kind, id }];
    }

    const scriptIds: string[] = [];
    const seenIds = new Set<string>();
    const pushScriptId = (sid: string) => {
      if (!seenIds.has(sid)) {
        seenIds.add(sid);
        scriptIds.push(sid);
      }
    };
    for (const node of nodesToDrag) {
      if (node.kind === 'script') {
        pushScriptId(node.id);
      } else {
        const subtreeIds = collectFolderDescendantIds(node.id, folders);
        for (const s of scripts) {
          if (s.folderId && subtreeIds.has(s.folderId)) {
            pushScriptId(s.id);
          }
        }
      }
    }

    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', key);
    if (scriptIds.length > 0) {
      writeWorkspaceDragData(event, {
        section: 'audit',
        kind: 'scripts',
        scriptIds,
      });
    }
    setDraggedTemplate(null);
    setDraggedNodes(nodesToDrag);
  };

  const startScenarioCreate = (scenarioMode: AuditScenarioMode, folderId: string | null) => {
    const starter = BUILT_IN_AUDIT_TEMPLATES.find((t) => t.mode === scenarioMode);
    startInlineCreateScript(folderId, {
      scenarioMode,
      initialCode: starter
        ? adaptAuditTemplateToProjectSchema(starter.code, schema)
        : undefined,
      suggestedName: DEFAULT_SCRIPT_NAMES[scenarioMode],
    });
  };

  const handleRunFromExplorer = async (scriptId: string) => {
    openScriptTab(scriptId);
    const run = await runScript(scriptId);
    if (run) {
      openAuditBottomPanelTab(run.status === 'failed' ? 'problems' : 'results');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-xs text-text-muted">
        Загрузка правил и сверок…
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

  const hasAnyAuditNodes =
    folders.length > 0 || scripts.length > 0 || Boolean(inlineAction);

  const buildOrderedFolderTargets = (excludedFolderIds: Set<string>) => {
    const byParent = new Map<string | null, AuditFolder[]>();
    for (const f of folders) {
      if (excludedFolderIds.has(f.id)) continue;
      const list = byParent.get(f.parentId) ?? [];
      list.push(f);
      byParent.set(f.parentId, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }
    const ordered: Array<{ folder: AuditFolder; depth: number }> = [];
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
      .filter((parsed): parsed is BatchAuditTreeNodeRef => parsed !== null);

    const excludedFolderIds = new Set<string>();
    const selectedScripts: AuditScript[] = [];
    for (const ref of parsedRefs) {
      if (ref.kind === 'folder') {
        for (const id of collectFolderDescendantIds(ref.id, folders)) {
          excludedFolderIds.add(id);
        }
      } else {
        const s = scripts.find((item) => item.id === ref.id);
        if (s) selectedScripts.push(s);
      }
    }

    const folderTargets = buildOrderedFolderTargets(excludedFolderIds);
    const hasMovableToRoot = parsedRefs.some((ref) => {
      if (ref.kind === 'folder') {
        return folders.find((f) => f.id === ref.id)?.parentId !== null;
      }
      return scripts.find((s) => s.id === ref.id)?.folderId !== null;
    });

    return (
      <>
        <ContextMenuLabel>Выбрано: {keys.length}</ContextMenuLabel>
        {selectedScripts.length > 0 && (
          <ContextMenuItem
            icon={<ShieldCheck />}
            onClick={() => openScriptTabs(selectedScripts.map((s) => s.id))}
          >
            Открыть во вкладках ({selectedScripts.length})
          </ContextMenuItem>
        )}
        {parsedRefs.length > 0 && (
          <ContextMenuSubmenu label="Переместить в…" icon={<FolderInput />}>
            <ContextMenuItem
              disabled={!hasMovableToRoot}
              icon={<Folder />}
              onClick={() => void batchMoveNodes(parsedRefs, null)}
            >
              Корень аудита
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
          <ContextMenuSubmenu label="Новый скрипт" icon={<FilePlus2 />}>
            <ContextMenuItem
              icon={<ShieldCheck />}
              onClick={() => startScenarioCreate('rule', folder.id)}
            >
              Аудит правил
            </ContextMenuItem>
            <ContextMenuItem
              icon={<GitCompareArrows />}
              onClick={() => startScenarioCreate('reconciliation', folder.id)}
            >
              Сверка источников
            </ContextMenuItem>
            <ContextMenuItem
              icon={<Calculator />}
              onClick={() => startScenarioCreate('formula', folder.id)}
            >
              Вычисление (Формула)
            </ContextMenuItem>
          </ContextMenuSubmenu>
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

    if (contextTarget.kind === 'script') {
      const { script } = contextTarget;
      return (
        <>
          <ContextMenuItem
            icon={<Play />}
            disabled={!script.enabled}
            onClick={() => void handleRunFromExplorer(script.id)}
          >
            Запустить
          </ContextMenuItem>
          <ContextMenuItem
            icon={<ScenarioIcon mode={script.mode} />}
            shortcut="Enter"
            onClick={() => openScriptTab(script.id)}
          >
            Открыть
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Power />}
            onClick={() => void toggleScriptEnabled(script.id)}
          >
            {script.enabled ? 'Отключить правило' : 'Включить правило'}
          </ContextMenuItem>
          <ContextMenuItem
            icon={<Pencil />}
            shortcut="F2"
            onClick={() => startInlineRenameScript(script.id)}
          >
            Переименовать
          </ContextMenuItem>
          <ContextMenuItem icon={<Copy />} onClick={() => void duplicateScript(script.id)}>
            Создать копию
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            destructive
            icon={<Trash2 />}
            shortcut="Del"
            onClick={() => requestDeleteForKeys([makeNodeKey('script', script.id)])}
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
          icon={<ShieldCheck />}
          onClick={() => startScenarioCreate('rule', null)}
        >
          Новое правило
        </ContextMenuItem>
        <ContextMenuItem
          icon={<GitCompareArrows />}
          onClick={() => startScenarioCreate('reconciliation', null)}
        >
          Новая сверка
        </ContextMenuItem>
        <ContextMenuItem
          icon={<Calculator />}
          onClick={() => startScenarioCreate('formula', null)}
        >
          Новая формула
        </ContextMenuItem>
        <ContextMenuSeparator />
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
            aria-label="Дерево скриптов аудита"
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
              if (canDropInternalToFolder(null) || draggedTemplate !== null) {
                event.preventDefault();
                event.dataTransfer.dropEffect = draggedTemplate ? 'copy' : 'move';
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
            {!hasAnyAuditNodes ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                  <ShieldCheck className="h-[1.125rem] w-[1.125rem]" />
                </div>
                <div className="mt-3 text-xs text-text-primary">Нет скриптов аудита</div>
                <p className="mt-1 text-[0.6875rem] leading-relaxed text-text-secondary">
                  Создайте правило, сверку или формулу либо выберите готовый шаблон ниже.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => startScenarioCreate('rule', null)}
                  >
                    Создать правило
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
                          <ScenarioIcon mode={row.scenarioMode ?? 'rule'} />
                        )}
                        <InlineNameInput
                          initialValue={
                            row.mode === 'folder'
                              ? ''
                              : (row.suggestedName ?? 'Новый скрипт')
                          }
                          placeholder={
                            row.mode === 'folder' ? 'Название папки' : 'Название скрипта'
                          }
                          ariaLabel={
                            row.mode === 'folder' ? 'Название новой папки' : 'Имя нового скрипта'
                          }
                          validate={
                            row.mode === 'folder'
                              ? validateAuditFolderName
                              : validateAuditScriptName
                          }
                          onCommit={(val) => {
                            clearInlineAction();
                            if (row.mode === 'folder') {
                              void createFolder(val, row.parentId);
                            } else {
                              void createScript(val, row.parentId, {
                                mode: row.scenarioMode ?? 'rule',
                                code: row.initialCode,
                              });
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
                          if (canDropInternalToFolder(folder.id) || draggedTemplate !== null) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = draggedTemplate ? 'copy' : 'move';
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
                              validate={validateAuditFolderName}
                              onCommit={(nextName) => {
                                clearInlineAction();
                                if (nextName !== folder.name) {
                                  void renameFolder(folder.id, nextName);
                                }
                              }}
                              onCancel={() => clearInlineAction()}
                            />
                          ) : (
                            <span className="min-w-0 truncate text-xs">{folder.name}</span>
                          )}
                        </div>

                        {!isRenaming && (
                          <div className="min-w-3 flex-1 self-stretch" aria-hidden="true" />
                        )}
                      </div>
                    );
                  }

                  const { script } = row;
                  const isRenaming =
                    inlineAction?.mode === 'rename-script' &&
                    inlineAction.scriptId === script.id;
                  const isDirty = Boolean(dirtyScriptIds[script.id]);
                  const isActiveTab = activeTabId === script.id;
                  const isHighlighted = isSelected || isActiveTab;
                  const isMultiSelected = activeSelectionKeys.length > 1 && isSelected;
                  const scenarioShort = AUDIT_SCENARIO_META[script.mode].shortLabel;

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
                      onDragStart={(e) => startInternalDrag(e, 'script', script.id)}
                      onDragEnd={() => {
                        clearWorkspaceDragData();
                        setDraggedNodes([]);
                        setDropTargetId(null);
                      }}
                      onDragOver={(e) => {
                        if (
                          canDropInternalToFolder(script.folderId) ||
                          draggedTemplate !== null
                        ) {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = draggedTemplate ? 'copy' : 'move';
                          setDropTargetId(script.folderId ?? '__root__');
                        }
                      }}
                      onDrop={(e) => handleDropToTarget(e, script.folderId)}
                      onClick={(e) => handleNodeClick(row, e)}
                      onDoubleClick={(e) => {
                        if (!isRenaming) handleNodeDoubleClick(row, e);
                      }}
                      style={{ paddingLeft: `${(6 + row.depth * 14) / 16}rem` }}
                      title={`${script.name} · ${AUDIT_SCENARIO_META[script.mode].label}${
                        !script.enabled ? ' (отключён)' : ''
                      }${isDirty ? ' · есть несохранённые изменения' : ''}`}
                      className={cn(
                        'relative flex h-7 cursor-pointer items-center gap-1.5 pr-2',
                        !script.enabled && 'opacity-55',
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
                            isDirty
                              ? 'bg-accent'
                              : script.enabled
                                ? 'bg-text-muted/65'
                                : 'bg-border-strong'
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
                          startInternalDrag(e, 'script', script.id);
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
                        <ScenarioIcon mode={script.mode} />

                        {isRenaming ? (
                          <InlineNameInput
                            initialValue={script.name}
                            placeholder="Название скрипта"
                            ariaLabel={`Переименовать скрипт ${script.name}`}
                            validate={validateAuditScriptName}
                            onCommit={(nextName) => {
                              clearInlineAction();
                              if (nextName !== script.name) {
                                void renameScript(script.id, nextName);
                              }
                            }}
                            onCancel={() => clearInlineAction()}
                          />
                        ) : (
                          <span className="min-w-0 truncate text-xs">{script.name}</span>
                        )}
                      </div>

                      {!isRenaming && (
                        <>
                          <div className="min-w-2 flex-1 self-stretch" aria-hidden="true" />
                          <span className="shrink-0 text-[0.625rem] text-text-muted">
                            {script.enabled ? scenarioShort : 'откл.'}
                          </span>
                        </>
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
          label="Изменить высоту панели шаблонов аудита"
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
        aria-label="Шаблоны аудита"
        style={{
          height: templatesDrawerOpen
            ? `${effectiveTemplatesHeight / 16}rem`
            : 'calc(2.25rem + 1px)',
        }}
        className={cn(
          'relative flex shrink-0 flex-col border-t border-border-subtle bg-panel-subtle select-none',
          !isResizingTemplates && 'transition-[height] duration-200 ease-[var(--ease-standard)]'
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
              Шаблоны аудита
            </span>
            <span className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-text-muted">
              {BUILT_IN_AUDIT_TEMPLATES.length}
            </span>
          </button>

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

        <div
          aria-hidden={!templatesDrawerOpen}
          className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-border-subtle bg-panel"
        >
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {BUILT_IN_AUDIT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                tabIndex={templatesDrawerOpen ? 0 : -1}
                draggable
                title={`${tpl.name} — ${tpl.description}`}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'copy';
                  e.dataTransfer.setData('text/plain', tpl.id);
                  setDraggedTemplate(tpl);
                }}
                onDragEnd={() => {
                  setDraggedTemplate(null);
                  setDropTargetId(null);
                }}
                onClick={() => createFromTemplate(tpl, null)}
                className="flex h-7 w-full cursor-pointer items-center gap-1.5 pl-3 pr-2 text-left text-text-secondary hover:bg-surface/50 hover:text-text-primary"
              >
                <ScenarioIcon mode={tpl.mode} />
                <span className="min-w-0 flex-1 truncate text-xs">{tpl.name}</span>
                <span className="shrink-0 text-[0.625rem] text-text-muted">
                  {AUDIT_SCENARIO_META[tpl.mode].shortLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <DeleteAuditConfirmDialog
        target={deleteDialogState?.target ?? null}
        onOpenChange={(open) => {
          if (!open) setDeleteDialogState(null);
        }}
        onConfirm={() => {
          deleteDialogState?.execute();
          setDeleteDialogState(null);
        }}
      />
    </div>
  );
}
