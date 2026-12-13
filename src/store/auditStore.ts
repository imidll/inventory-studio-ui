import { create } from 'zustand';
import { auditRepository } from '@/entities/audit/repository';
import {
  BUILT_IN_AUDIT_TEMPLATES,
  createAuditId,
  detectScenarioModeFromCode,
  normalizeAuditDescription,
  validateAuditScriptName,
  type AuditEditorGroup,
  type AuditFinding,
  type AuditFindingStatus,
  type AuditFolder,
  type AuditResultRow,
  type AuditRunRecord,
  type AuditScenarioMode,
  type AuditScript,
  type AuditSelection,
  type OpenAuditTab,
} from '@/entities/audit/types';
import type { Project } from '@/entities/project/types';
import {
  assignFindingOwner,
  createFindingsFromAuditResults,
  transitionFindingStatus,
} from '@/features/audit/adapters/findingsAdapter';
import { runAuditScriptService } from '@/features/audit/services/auditRunService';
import type { DropPlacement } from '@/features/workspace/workspaceDrag';
import { useProjectsStore } from '@/store/projectsStore';
import { useSourcesStore } from '@/store/sourcesStore';

type AuditInlineAction =
  | { mode: 'create-folder'; parentId: string | null; requestId: number }
  | {
      mode: 'create-script';
      parentId: string | null;
      requestId: number;
      scenarioMode?: AuditScenarioMode;
      initialCode?: string;
      suggestedName?: string;
    }
  | { mode: 'rename-folder'; folderId: string; requestId: number }
  | { mode: 'rename-script'; scriptId: string; requestId: number };

export type BatchAuditTreeNodeRef =
  | { kind: 'folder'; id: string }
  | { kind: 'script'; id: string };

export interface PendingAuditJump {
  scriptId: string;
  line: number;
  column?: number;
  requestId: number;
}

export interface PendingAuditInsert {
  scriptId: string;
  text: string;
  cursorOffset?: number;
  requestId: number;
}

const DEFAULT_AUDIT_GROUP_ID = 'agrp-main';
const MAX_EDITOR_GROUPS = 2;

let inlineActionSeq = 1;
let jumpSeq = 1;
let insertSeq = 1;
let persistUiTimer: ReturnType<typeof setTimeout> | null = null;
let activeRunAbortController: AbortController | null = null;

function createGroupId(): string {
  return `agrp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getDefaultCodeForMode(mode: AuditScenarioMode): string {
  const tpl = BUILT_IN_AUDIT_TEMPLATES.find((t) => t.mode === mode);
  return tpl?.code ?? BUILT_IN_AUDIT_TEMPLATES[0]!.code;
}

function normalizeEditorGroups(
  rawGroups: AuditEditorGroup[] | undefined,
  legacyTabs: OpenAuditTab[],
  legacyActiveTabId: string | null,
  rawActiveGroupId: string | null | undefined,
  scriptsById: Map<string, AuditScript>
): {
  editorGroups: AuditEditorGroup[];
  activeGroupId: string;
  openTabs: OpenAuditTab[];
  activeTabId: string | null;
} {
  const cleanTabs = (tabs: OpenAuditTab[]) => {
    const seen = new Set<string>();
    const out: OpenAuditTab[] = [];
    for (const t of tabs) {
      const script = scriptsById.get(t.scriptId);
      if (!script || seen.has(t.scriptId)) continue;
      seen.add(t.scriptId);
      out.push({ scriptId: script.id, projectId: script.projectId, title: script.name });
    }
    return out;
  };

  let groups: AuditEditorGroup[] = [];
  if (rawGroups && rawGroups.length > 0) {
    for (const g of rawGroups) {
      const cleaned = cleanTabs(g.tabs ?? []);
      if (cleaned.length === 0) continue;
      const validActive =
        g.activeTabId && cleaned.some((t) => t.scriptId === g.activeTabId)
          ? g.activeTabId
          : cleaned[0]!.scriptId;
      groups.push({ id: g.id || createGroupId(), tabs: cleaned, activeTabId: validActive });
    }
  }

  if (groups.length === 0) {
    const cleaned = cleanTabs(legacyTabs);
    const validActive =
      legacyActiveTabId && cleaned.some((t) => t.scriptId === legacyActiveTabId)
        ? legacyActiveTabId
        : cleaned[0]?.scriptId ?? null;
    groups = [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: cleaned, activeTabId: validActive }];
  }

  if (groups.length > MAX_EDITOR_GROUPS) {
    const kept = groups.slice(0, MAX_EDITOR_GROUPS);
    const lastKept = kept[kept.length - 1]!;
    const mergedTabs = [...lastKept.tabs];
    const seen = new Set(mergedTabs.map((t) => t.scriptId));
    for (const extra of groups.slice(MAX_EDITOR_GROUPS)) {
      for (const t of extra.tabs) {
        if (!seen.has(t.scriptId)) {
          seen.add(t.scriptId);
          mergedTabs.push(t);
        }
      }
    }
    kept[kept.length - 1] = {
      ...lastKept,
      tabs: mergedTabs,
      activeTabId: lastKept.activeTabId ?? mergedTabs[0]?.scriptId ?? null,
    };
    groups = kept;
  }

  const activeGroup =
    groups.find((g) => g.id === rawActiveGroupId) ?? groups[0]!;

  return {
    editorGroups: groups,
    activeGroupId: activeGroup.id,
    openTabs: activeGroup.tabs,
    activeTabId: activeGroup.activeTabId,
  };
}

function deriveProjectAuditMetrics(findings: AuditFinding[], runs: AuditRunRecord[]) {
  const activeFindings = findings.filter(
    (f) => f.status !== 'resolved' && f.status !== 'dismissed'
  );
  const criticalCount = activeFindings.filter((f) => f.severity === 'critical').length;
  const lastRunAt = runs[0]?.finishedAt ?? runs[0]?.startedAt ?? null;
  return {
    remarksCount: activeFindings.length,
    criticalRemarksCount: criticalCount,
    lastAuditAt: lastRunAt,
  };
}

function uniqueScriptName(
  baseRaw: string,
  folderId: string | null,
  scripts: AuditScript[],
  excludeScriptId?: string
): string {
  const parsed = validateAuditScriptName(baseRaw);
  const base = parsed.ok ? parsed.value : 'Новая проверка';
  const siblingNames = new Set(
    scripts
      .filter((s) => s.folderId === folderId && s.id !== excludeScriptId)
      .map((s) => s.name.toLowerCase())
  );
  if (!siblingNames.has(base.toLowerCase())) return base;
  let n = 2;
  while (siblingNames.has(`${base} (${n})`.toLowerCase())) {
    n += 1;
  }
  return `${base} (${n})`;
}

interface AuditState {
  activeProjectId: string | null;
  loading: boolean;
  loadError: string | null;
  folders: AuditFolder[];
  scripts: AuditScript[];
  runs: AuditRunRecord[];
  results: AuditResultRow[];
  findings: AuditFinding[];

  editorGroups: AuditEditorGroup[];
  activeGroupId: string;
  openTabs: OpenAuditTab[];
  activeTabId: string | null;
  expandedFolderIds: Record<string, boolean>;
  selection: AuditSelection;

  draftCodeByScriptId: Record<string, string>;
  dirtyScriptIds: Record<string, boolean>;
  inlineAction: AuditInlineAction | null;
  pendingJump: PendingAuditJump | null;
  pendingInsert: PendingAuditInsert | null;

  isRunning: boolean;
  runningScriptId: string | null;
  runProgressText: string | null;
  selectedRunId: string | null;
  selectedResultId: string | null;
  selectedFindingId: string | null;
  statusMessage: string | null;

  loadForProject: (project: Project) => Promise<void>;
  clearProjectContext: () => void;

  setActiveGroup: (groupId: string) => void;
  openScriptTab: (scriptId: string, groupId?: string) => void;
  openScriptTabs: (scriptIds: string[], groupId?: string) => void;
  dropScriptsToGroup: (
    scriptIds: string[],
    targetGroupId: string,
    placement: DropPlacement,
    sourceGroupId?: string
  ) => void;
  selectTabInGroup: (groupId: string, scriptId: string) => void;
  closeTabInGroup: (groupId: string, scriptId: string) => void;
  closeOtherTabsInGroup: (groupId: string, scriptId: string) => void;
  discardScriptDraft: (scriptId: string) => void;

  setSelection: (selection: AuditSelection) => void;
  setSelectedRunId: (runId: string | null) => void;
  setSelectedResultId: (resultId: string | null) => void;
  setSelectedFindingId: (findingId: string | null) => void;
  toggleFolderExpanded: (folderId: string) => void;
  setFolderExpanded: (folderId: string, expanded: boolean) => void;

  startInlineCreateFolder: (parentId: string | null) => void;
  startInlineCreateScript: (
    parentId: string | null,
    options?: {
      scenarioMode?: AuditScenarioMode;
      initialCode?: string;
      suggestedName?: string;
    }
  ) => void;
  startInlineRenameFolder: (folderId: string) => void;
  startInlineRenameScript: (scriptId: string) => void;
  clearInlineAction: () => void;

  createFolder: (name: string, parentId: string | null) => Promise<AuditFolder | null>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  moveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  createScript: (
    rawName: string,
    folderId: string | null,
    options?: { mode?: AuditScenarioMode; code?: string; description?: string }
  ) => Promise<AuditScript | null>;
  duplicateScript: (scriptId: string) => Promise<AuditScript | null>;
  renameScript: (scriptId: string, rawName: string) => Promise<void>;
  moveScript: (scriptId: string, targetFolderId: string | null) => Promise<void>;
  deleteScript: (scriptId: string) => Promise<void>;
  toggleScriptEnabled: (scriptId: string) => Promise<void>;
  updateScriptDescription: (scriptId: string, description: string) => Promise<void>;

  batchMoveNodes: (nodes: BatchAuditTreeNodeRef[], targetFolderId: string | null) => Promise<void>;
  batchDeleteNodes: (nodes: BatchAuditTreeNodeRef[]) => Promise<void>;

  updateDraftCode: (scriptId: string, nextCode: string) => void;
  saveScript: (scriptId: string) => Promise<boolean>;

  requestJumpToLocation: (scriptId: string, line: number, column?: number) => void;
  clearPendingJump: (requestId: number) => void;
  requestInsertSnippet: (scriptId: string, text: string, cursorOffset?: number) => void;
  clearPendingInsert: (requestId: number) => void;

  runScript: (scriptId: string) => Promise<AuditRunRecord | null>;
  cancelActiveRun: () => void;
  createFindingsFromResults: (
    resultIds: string[],
    assignee?: string
  ) => Promise<{ createdCount: number; skippedDuplicates: number }>;
  changeFindingStatus: (
    findingId: string,
    status: AuditFindingStatus,
    note?: string
  ) => Promise<void>;
  changeFindingAssignee: (findingId: string, assignee: string) => Promise<void>;
  removeFinding: (findingId: string) => Promise<void>;
  clearStatusMessage: () => void;
}

function schedulePersistUi(state: AuditState): void {
  const projectId = state.activeProjectId;
  if (!projectId) return;
  if (persistUiTimer !== null) {
    clearTimeout(persistUiTimer);
  }
  persistUiTimer = setTimeout(() => {
    persistUiTimer = null;
    auditRepository.saveProjectUiState(projectId, {
      openTabs: state.openTabs,
      activeTabId: state.activeTabId,
      editorGroups: state.editorGroups,
      activeGroupId: state.activeGroupId,
      expandedFolderIds: state.expandedFolderIds,
    });
  }, 100);
}

function syncProjectMetrics(projectId: string, findings: AuditFinding[], runs: AuditRunRecord[]): void {
  const metrics = deriveProjectAuditMetrics(findings, runs);
  useProjectsStore
    .getState()
    .updateAuditMetrics(
      projectId,
      metrics.remarksCount,
      metrics.criticalRemarksCount,
      metrics.lastAuditAt
    );
}

export const useAuditStore = create<AuditState>((set, get) => ({
  activeProjectId: null,
  loading: false,
  loadError: null,
  folders: [],
  scripts: [],
  runs: [],
  results: [],
  findings: [],

  editorGroups: [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }],
  activeGroupId: DEFAULT_AUDIT_GROUP_ID,
  openTabs: [],
  activeTabId: null,
  expandedFolderIds: {},
  selection: { type: 'none' },

  draftCodeByScriptId: {},
  dirtyScriptIds: {},
  inlineAction: null,
  pendingJump: null,
  pendingInsert: null,

  isRunning: false,
  runningScriptId: null,
  runProgressText: null,
  selectedRunId: null,
  selectedResultId: null,
  selectedFindingId: null,
  statusMessage: null,

  loadForProject: async (project) => {
    activeRunAbortController?.abort();
    activeRunAbortController = null;

    set({
      activeProjectId: project.id,
      loading: true,
      loadError: null,
      folders: [],
      scripts: [],
      runs: [],
      results: [],
      findings: [],
      editorGroups: [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }],
      activeGroupId: DEFAULT_AUDIT_GROUP_ID,
      openTabs: [],
      activeTabId: null,
      expandedFolderIds: {},
      selection: { type: 'none' },
      draftCodeByScriptId: {},
      dirtyScriptIds: {},
      inlineAction: null,
      isRunning: false,
      runningScriptId: null,
      runProgressText: null,
      selectedRunId: null,
      selectedResultId: null,
      selectedFindingId: null,
      statusMessage: null,
    });

    try {
      await auditRepository.ensureDemoProjectSeeded(project);
      const snapshot = await auditRepository.loadProjectSnapshot(project.id);
      if (get().activeProjectId !== project.id) return;

      const uiState = auditRepository.loadProjectUiState(project.id);
      const scriptsById = new Map(snapshot.scripts.map((s) => [s.id, s]));

      const expandedFolderIds: Record<string, boolean> = {};
      for (const folder of snapshot.folders) {
        expandedFolderIds[folder.id] = uiState.expandedFolderIds[folder.id] ?? true;
      }

      const normalized = normalizeEditorGroups(
        uiState.editorGroups,
        uiState.openTabs,
        uiState.activeTabId,
        uiState.activeGroupId,
        scriptsById
      );

      // Default open first script if no tabs stored and scripts exist
      if (normalized.openTabs.length === 0 && snapshot.scripts.length > 0) {
        const first = snapshot.scripts[0]!;
        const initialTab: OpenAuditTab = {
          scriptId: first.id,
          projectId: first.projectId,
          title: first.name,
        };
        normalized.editorGroups[0] = {
          ...normalized.editorGroups[0]!,
          tabs: [initialTab],
          activeTabId: first.id,
        };
        normalized.openTabs = [initialTab];
        normalized.activeTabId = first.id;
      }

      const latestRun = snapshot.runs[0] ?? null;

      set({
        loading: false,
        folders: snapshot.folders,
        scripts: snapshot.scripts,
        runs: snapshot.runs,
        results: snapshot.results,
        findings: snapshot.findings,
        editorGroups: normalized.editorGroups,
        activeGroupId: normalized.activeGroupId,
        openTabs: normalized.openTabs,
        activeTabId: normalized.activeTabId,
        expandedFolderIds,
        selectedRunId: latestRun?.id ?? null,
      });
    } catch (error) {
      if (get().activeProjectId !== project.id) return;
      set({
        loading: false,
        loadError:
          error instanceof Error ? error.message : 'Не удалось загрузить данные аудита.',
      });
    }
  },

  clearProjectContext: () => {
    activeRunAbortController?.abort();
    activeRunAbortController = null;
    if (persistUiTimer !== null) {
      clearTimeout(persistUiTimer);
      persistUiTimer = null;
    }
    set({
      activeProjectId: null,
      loading: false,
      folders: [],
      scripts: [],
      runs: [],
      results: [],
      findings: [],
      editorGroups: [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }],
      activeGroupId: DEFAULT_AUDIT_GROUP_ID,
      openTabs: [],
      activeTabId: null,
      draftCodeByScriptId: {},
      dirtyScriptIds: {},
      isRunning: false,
      runningScriptId: null,
      runProgressText: null,
      selectedRunId: null,
      selectedResultId: null,
      selectedFindingId: null,
    });
  },

  setActiveGroup: (groupId) => {
    const target = get().editorGroups.find((g) => g.id === groupId);
    if (!target) return;
    set({
      activeGroupId: groupId,
      openTabs: target.tabs,
      activeTabId: target.activeTabId,
    });
    schedulePersistUi(get());
  },

  openScriptTab: (scriptId, groupId) => {
    const state = get();
    const script = state.scripts.find((s) => s.id === scriptId);
    if (!script) return;

    const targetGroupId = groupId ?? state.activeGroupId;
    const nextGroups = state.editorGroups.map((group) => {
      if (group.id !== targetGroupId) return group;
      const already = group.tabs.some((t) => t.scriptId === scriptId);
      const nextTabs = already
        ? group.tabs
        : [...group.tabs, { scriptId: script.id, projectId: script.projectId, title: script.name }];
      return { ...group, tabs: nextTabs, activeTabId: scriptId };
    });

    const activeGrp = nextGroups.find((g) => g.id === targetGroupId) ?? nextGroups[0]!;
    set({
      editorGroups: nextGroups,
      activeGroupId: activeGrp.id,
      openTabs: activeGrp.tabs,
      activeTabId: activeGrp.activeTabId,
      selection: { type: 'script', scriptId },
    });
    schedulePersistUi(get());
  },

  openScriptTabs: (scriptIds, groupId) => {
    for (const id of scriptIds) {
      get().openScriptTab(id, groupId);
    }
  },

  dropScriptsToGroup: (scriptIds, targetGroupId, placement, sourceGroupId) => {
    const state = get();
    const validScripts = scriptIds
      .map((id) => state.scripts.find((s) => s.id === id))
      .filter((s): s is AuditScript => Boolean(s));
    if (validScripts.length === 0) return;

    const makeTab = (s: AuditScript): OpenAuditTab => ({
      scriptId: s.id,
      projectId: s.projectId,
      title: s.name,
    });

    if (placement === 'center' || state.editorGroups.length >= MAX_EDITOR_GROUPS) {
      let groups = state.editorGroups.map((g) => {
        if (sourceGroupId && g.id === sourceGroupId && g.id !== targetGroupId) {
          const movedSet = new Set(validScripts.map((s) => s.id));
          const remaining = g.tabs.filter((t) => !movedSet.has(t.scriptId));
          const nextActive =
            g.activeTabId && remaining.some((t) => t.scriptId === g.activeTabId)
              ? g.activeTabId
              : remaining[0]?.scriptId ?? null;
          return { ...g, tabs: remaining, activeTabId: nextActive };
        }
        return g;
      });

      groups = groups
        .map((g) => {
          if (g.id !== targetGroupId) return g;
          const existingIds = new Set(g.tabs.map((t) => t.scriptId));
          const added = validScripts.filter((s) => !existingIds.has(s.id)).map(makeTab);
          const nextTabs = [...g.tabs, ...added];
          const nextActive = validScripts[validScripts.length - 1]!.id;
          return { ...g, tabs: nextTabs, activeTabId: nextActive };
        })
        .filter((g) => g.tabs.length > 0);

      if (groups.length === 0) {
        groups = [
          {
            id: DEFAULT_AUDIT_GROUP_ID,
            tabs: validScripts.map(makeTab),
            activeTabId: validScripts[0]!.id,
          },
        ];
      }

      const activeGrp = groups.find((g) => g.id === targetGroupId) ?? groups[0]!;
      set({
        editorGroups: groups,
        activeGroupId: activeGrp.id,
        openTabs: activeGrp.tabs,
        activeTabId: activeGrp.activeTabId,
      });
      schedulePersistUi(get());
      return;
    }

    // Split left or right (max 2 groups)
    const targetIdx = state.editorGroups.findIndex((g) => g.id === targetGroupId);
    if (targetIdx === -1) return;

    const newGroupId = createGroupId();
    const newGroup: AuditEditorGroup = {
      id: newGroupId,
      tabs: validScripts.map(makeTab),
      activeTabId: validScripts[validScripts.length - 1]!.id,
    };

    const updated = state.editorGroups
      .map((g) => {
        if (sourceGroupId && g.id === sourceGroupId) {
          const movedSet = new Set(validScripts.map((s) => s.id));
          const remaining = g.tabs.filter((t) => !movedSet.has(t.scriptId));
          return {
            ...g,
            tabs: remaining,
            activeTabId:
              g.activeTabId && remaining.some((t) => t.scriptId === g.activeTabId)
                ? g.activeTabId
                : remaining[0]?.scriptId ?? null,
          };
        }
        return g;
      })
      .filter((g) => g.tabs.length > 0);

    const insertIdx = placement === 'left' ? Math.max(0, targetIdx) : targetIdx + 1;
    updated.splice(Math.min(insertIdx, updated.length), 0, newGroup);

    set({
      editorGroups: updated.slice(0, MAX_EDITOR_GROUPS),
      activeGroupId: newGroupId,
      openTabs: newGroup.tabs,
      activeTabId: newGroup.activeTabId,
    });
    schedulePersistUi(get());
  },

  selectTabInGroup: (groupId, scriptId) => {
    const nextGroups = get().editorGroups.map((g) =>
      g.id === groupId ? { ...g, activeTabId: scriptId } : g
    );
    const activeGrp = nextGroups.find((g) => g.id === groupId) ?? nextGroups[0]!;
    set({
      editorGroups: nextGroups,
      activeGroupId: activeGrp.id,
      openTabs: activeGrp.tabs,
      activeTabId: activeGrp.activeTabId,
      selection: { type: 'script', scriptId },
    });
    schedulePersistUi(get());
  },

  closeTabInGroup: (groupId, scriptId) => {
    const state = get();
    let nextGroups = state.editorGroups
      .map((g) => {
        if (g.id !== groupId) return g;
        const idx = g.tabs.findIndex((t) => t.scriptId === scriptId);
        if (idx === -1) return g;
        const remaining = g.tabs.filter((t) => t.scriptId !== scriptId);
        const nextActive =
          g.activeTabId === scriptId
            ? remaining[idx]?.scriptId ?? remaining[idx - 1]?.scriptId ?? null
            : g.activeTabId;
        return { ...g, tabs: remaining, activeTabId: nextActive };
      })
      .filter((g) => g.tabs.length > 0);

    if (nextGroups.length === 0) {
      nextGroups = [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }];
    }

    const activeGrp =
      nextGroups.find((g) => g.id === state.activeGroupId) ?? nextGroups[0]!;

    set({
      editorGroups: nextGroups,
      activeGroupId: activeGrp.id,
      openTabs: activeGrp.tabs,
      activeTabId: activeGrp.activeTabId,
    });
    schedulePersistUi(get());
  },

  closeOtherTabsInGroup: (groupId, scriptId) => {
    const nextGroups = get().editorGroups.map((g) => {
      if (g.id !== groupId) return g;
      const kept = g.tabs.filter((t) => t.scriptId === scriptId);
      return { ...g, tabs: kept, activeTabId: kept[0]?.scriptId ?? null };
    });
    const activeGrp = nextGroups.find((g) => g.id === groupId) ?? nextGroups[0]!;
    set({
      editorGroups: nextGroups,
      activeGroupId: activeGrp.id,
      openTabs: activeGrp.tabs,
      activeTabId: activeGrp.activeTabId,
    });
    schedulePersistUi(get());
  },

  discardScriptDraft: (scriptId) => {
    set((state) => {
      const nextDrafts = { ...state.draftCodeByScriptId };
      const nextDirty = { ...state.dirtyScriptIds };
      delete nextDrafts[scriptId];
      delete nextDirty[scriptId];
      return { draftCodeByScriptId: nextDrafts, dirtyScriptIds: nextDirty };
    });
  },

  setSelection: (selection) => set({ selection }),
  setSelectedRunId: (selectedRunId) => set({ selectedRunId, selectedResultId: null }),
  setSelectedResultId: (selectedResultId) => set({ selectedResultId }),
  setSelectedFindingId: (selectedFindingId) => set({ selectedFindingId }),

  toggleFolderExpanded: (folderId) => {
    set((state) => ({
      expandedFolderIds: {
        ...state.expandedFolderIds,
        [folderId]: !(state.expandedFolderIds[folderId] ?? true),
      },
    }));
    schedulePersistUi(get());
  },

  setFolderExpanded: (folderId, expanded) => {
    set((state) => ({
      expandedFolderIds: {
        ...state.expandedFolderIds,
        [folderId]: expanded,
      },
    }));
    schedulePersistUi(get());
  },

  startInlineCreateFolder: (parentId) => {
    inlineActionSeq += 1;
    set((state) => ({
      inlineAction: { mode: 'create-folder', parentId, requestId: inlineActionSeq },
      expandedFolderIds: parentId
        ? { ...state.expandedFolderIds, [parentId]: true }
        : state.expandedFolderIds,
    }));
  },

  startInlineCreateScript: (parentId, options) => {
    inlineActionSeq += 1;
    set((state) => ({
      inlineAction: {
        mode: 'create-script',
        parentId,
        requestId: inlineActionSeq,
        scenarioMode: options?.scenarioMode,
        initialCode: options?.initialCode,
        suggestedName: options?.suggestedName,
      },
      expandedFolderIds: parentId
        ? { ...state.expandedFolderIds, [parentId]: true }
        : state.expandedFolderIds,
    }));
  },

  startInlineRenameFolder: (folderId) => {
    inlineActionSeq += 1;
    set({ inlineAction: { mode: 'rename-folder', folderId, requestId: inlineActionSeq } });
  },

  startInlineRenameScript: (scriptId) => {
    inlineActionSeq += 1;
    set({ inlineAction: { mode: 'rename-script', scriptId, requestId: inlineActionSeq } });
  },

  clearInlineAction: () => set({ inlineAction: null }),

  createFolder: async (name, parentId) => {
    const projectId = get().activeProjectId;
    if (!projectId) return null;
    const now = new Date().toISOString();
    const folder: AuditFolder = {
      id: createAuditId('afld'),
      projectId,
      parentId,
      name: name.trim(),
      createdAt: now,
      updatedAt: now,
    };
    await auditRepository.saveFolder(folder);
    set((state) => ({
      folders: [...state.folders, folder].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      expandedFolderIds: { ...state.expandedFolderIds, [folder.id]: true },
      selection: { type: 'folder', folderId: folder.id },
      inlineAction: null,
    }));
    return folder;
  },

  renameFolder: async (folderId, name) => {
    const folder = get().folders.find((f) => f.id === folderId);
    if (!folder) return;
    const updated: AuditFolder = {
      ...folder,
      name: name.trim(),
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveFolder(updated);
    set((state) => ({
      folders: state.folders
        .map((f) => (f.id === folderId ? updated : f))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      inlineAction: null,
    }));
  },

  moveFolder: async (folderId, targetParentId) => {
    const folder = get().folders.find((f) => f.id === folderId);
    if (!folder || folder.parentId === targetParentId) return;
    const updated: AuditFolder = {
      ...folder,
      parentId: targetParentId,
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveFolder(updated);
    set((state) => ({
      folders: state.folders.map((f) => (f.id === folderId ? updated : f)),
      expandedFolderIds: targetParentId
        ? { ...state.expandedFolderIds, [targetParentId]: true }
        : state.expandedFolderIds,
    }));
  },

  deleteFolder: async (folderId) => {
    const projectId = get().activeProjectId;
    if (!projectId) return;
    const res = await auditRepository.deleteFolderCascade(projectId, folderId);
    const delFolders = new Set(res.deletedFolderIds);
    const delScripts = new Set(res.deletedScriptIds);

    set((state) => {
      const nextGroups = state.editorGroups
        .map((g) => {
          const remaining = g.tabs.filter((t) => !delScripts.has(t.scriptId));
          return {
            ...g,
            tabs: remaining,
            activeTabId:
              g.activeTabId && remaining.some((t) => t.scriptId === g.activeTabId)
                ? g.activeTabId
                : remaining[0]?.scriptId ?? null,
          };
        })
        .filter((g) => g.tabs.length > 0);
      const ensured =
        nextGroups.length > 0
          ? nextGroups
          : [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }];
      const activeGrp =
        ensured.find((g) => g.id === state.activeGroupId) ?? ensured[0]!;

      return {
        folders: state.folders.filter((f) => !delFolders.has(f.id)),
        scripts: state.scripts.filter((s) => !delScripts.has(s.id)),
        editorGroups: ensured,
        activeGroupId: activeGrp.id,
        openTabs: activeGrp.tabs,
        activeTabId: activeGrp.activeTabId,
        selection: { type: 'none' },
      };
    });
    schedulePersistUi(get());
  },

  createScript: async (rawName, folderId, options) => {
    const state = get();
    const projectId = state.activeProjectId;
    if (!projectId) return null;

    const mode: AuditScenarioMode = options?.mode ?? 'rule';
    const code = options?.code ?? getDefaultCodeForMode(mode);
    const detectedMode = detectScenarioModeFromCode(code, mode);
    const name = uniqueScriptName(rawName, folderId, state.scripts);
    const now = new Date().toISOString();

    const script: AuditScript = {
      id: createAuditId('aud'),
      projectId,
      folderId,
      name,
      mode: detectedMode,
      code,
      enabled: true,
      description: normalizeAuditDescription(options?.description ?? ''),
      createdAt: now,
      updatedAt: now,
    };

    await auditRepository.saveScript(script);
    set((prev) => ({
      scripts: [...prev.scripts, script].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      inlineAction: null,
      selection: { type: 'script', scriptId: script.id },
    }));
    get().openScriptTab(script.id);
    return script;
  },

  duplicateScript: async (scriptId) => {
    const state = get();
    const orig = state.scripts.find((s) => s.id === scriptId);
    if (!orig) return null;
    const code = state.draftCodeByScriptId[scriptId] ?? orig.code;
    return get().createScript(`${orig.name} — копия`, orig.folderId, {
      mode: orig.mode,
      code,
      description: orig.description,
    });
  },

  renameScript: async (scriptId, rawName) => {
    const state = get();
    const script = state.scripts.find((s) => s.id === scriptId);
    if (!script) return;
    const nextName = uniqueScriptName(rawName, script.folderId, state.scripts, scriptId);
    const updated: AuditScript = {
      ...script,
      name: nextName,
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveScript(updated);
    set((prev) => {
      const nextGroups = prev.editorGroups.map((g) => ({
        ...g,
        tabs: g.tabs.map((t) => (t.scriptId === scriptId ? { ...t, title: nextName } : t)),
      }));
      const activeGrp =
        nextGroups.find((g) => g.id === prev.activeGroupId) ?? nextGroups[0]!;
      return {
        scripts: prev.scripts
          .map((s) => (s.id === scriptId ? updated : s))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        editorGroups: nextGroups,
        openTabs: activeGrp.tabs,
        inlineAction: null,
      };
    });
    schedulePersistUi(get());
  },

  moveScript: async (scriptId, targetFolderId) => {
    const script = get().scripts.find((s) => s.id === scriptId);
    if (!script || script.folderId === targetFolderId) return;
    const updated: AuditScript = {
      ...script,
      folderId: targetFolderId,
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveScript(updated);
    set((prev) => ({
      scripts: prev.scripts.map((s) => (s.id === scriptId ? updated : s)),
      expandedFolderIds: targetFolderId
        ? { ...prev.expandedFolderIds, [targetFolderId]: true }
        : prev.expandedFolderIds,
    }));
  },

  deleteScript: async (scriptId) => {
    await auditRepository.deleteScript(scriptId);
    set((state) => {
      const nextDrafts = { ...state.draftCodeByScriptId };
      const nextDirty = { ...state.dirtyScriptIds };
      delete nextDrafts[scriptId];
      delete nextDirty[scriptId];

      let nextGroups = state.editorGroups
        .map((g) => {
          const remaining = g.tabs.filter((t) => t.scriptId !== scriptId);
          return {
            ...g,
            tabs: remaining,
            activeTabId:
              g.activeTabId === scriptId
                ? remaining[0]?.scriptId ?? null
                : g.activeTabId,
          };
        })
        .filter((g) => g.tabs.length > 0);
      if (nextGroups.length === 0) {
        nextGroups = [{ id: DEFAULT_AUDIT_GROUP_ID, tabs: [], activeTabId: null }];
      }
      const activeGrp =
        nextGroups.find((g) => g.id === state.activeGroupId) ?? nextGroups[0]!;

      return {
        scripts: state.scripts.filter((s) => s.id !== scriptId),
        draftCodeByScriptId: nextDrafts,
        dirtyScriptIds: nextDirty,
        editorGroups: nextGroups,
        activeGroupId: activeGrp.id,
        openTabs: activeGrp.tabs,
        activeTabId: activeGrp.activeTabId,
        selection:
          state.selection.type === 'script' && state.selection.scriptId === scriptId
            ? { type: 'none' }
            : state.selection,
      };
    });
    schedulePersistUi(get());
  },

  toggleScriptEnabled: async (scriptId) => {
    const script = get().scripts.find((s) => s.id === scriptId);
    if (!script) return;
    const updated: AuditScript = {
      ...script,
      enabled: !script.enabled,
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveScript(updated);
    set((state) => ({
      scripts: state.scripts.map((s) => (s.id === scriptId ? updated : s)),
    }));
  },

  updateScriptDescription: async (scriptId, description) => {
    const script = get().scripts.find((s) => s.id === scriptId);
    if (!script) return;
    const updated: AuditScript = {
      ...script,
      description: normalizeAuditDescription(description),
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveScript(updated);
    set((state) => ({
      scripts: state.scripts.map((s) => (s.id === scriptId ? updated : s)),
    }));
  },

  batchMoveNodes: async (nodes, targetFolderId) => {
    for (const node of nodes) {
      if (node.kind === 'folder') {
        await get().moveFolder(node.id, targetFolderId);
      } else {
        await get().moveScript(node.id, targetFolderId);
      }
    }
  },

  batchDeleteNodes: async (nodes) => {
    for (const node of nodes) {
      if (node.kind === 'folder') {
        await get().deleteFolder(node.id);
      } else {
        await get().deleteScript(node.id);
      }
    }
  },

  updateDraftCode: (scriptId, nextCode) => {
    const script = get().scripts.find((s) => s.id === scriptId);
    if (!script) return;
    const isDirty = nextCode !== script.code;
    set((state) => {
      const nextDrafts = { ...state.draftCodeByScriptId };
      const nextDirty = { ...state.dirtyScriptIds };
      if (isDirty) {
        nextDrafts[scriptId] = nextCode;
        nextDirty[scriptId] = true;
      } else {
        delete nextDrafts[scriptId];
        delete nextDirty[scriptId];
      }
      return {
        draftCodeByScriptId: nextDrafts,
        dirtyScriptIds: nextDirty,
      };
    });
  },

  saveScript: async (scriptId) => {
    const state = get();
    const script = state.scripts.find((s) => s.id === scriptId);
    if (!script) return false;
    const code = state.draftCodeByScriptId[scriptId] ?? script.code;
    const updated: AuditScript = {
      ...script,
      mode: detectScenarioModeFromCode(code, script.mode),
      code,
      updatedAt: new Date().toISOString(),
    };
    await auditRepository.saveScript(updated);
    set((prev) => {
      const nextDrafts = { ...prev.draftCodeByScriptId };
      const nextDirty = { ...prev.dirtyScriptIds };
      delete nextDrafts[scriptId];
      delete nextDirty[scriptId];
      return {
        scripts: prev.scripts.map((s) => (s.id === scriptId ? updated : s)),
        draftCodeByScriptId: nextDrafts,
        dirtyScriptIds: nextDirty,
        statusMessage: 'Скрипт сохранён',
      };
    });
    return true;
  },

  requestJumpToLocation: (scriptId, line, column) => {
    jumpSeq += 1;
    set({ pendingJump: { scriptId, line, column, requestId: jumpSeq } });
  },

  clearPendingJump: (requestId) => {
    set((state) =>
      state.pendingJump?.requestId === requestId ? { pendingJump: null } : state
    );
  },

  requestInsertSnippet: (scriptId, text, cursorOffset) => {
    insertSeq += 1;
    set({ pendingInsert: { scriptId, text, cursorOffset, requestId: insertSeq } });
  },

  clearPendingInsert: (requestId) => {
    set((state) =>
      state.pendingInsert?.requestId === requestId ? { pendingInsert: null } : state
    );
  },

  runScript: async (scriptId) => {
    const state = get();
    const projectId = state.activeProjectId;
    const script = state.scripts.find((s) => s.id === scriptId);
    if (!projectId || !script) return null;

    if (!script.enabled) {
      set({ statusMessage: 'Скрипт отключён. Включите его в проводнике или инспекторе.' });
      return null;
    }

    if (state.dirtyScriptIds[scriptId]) {
      await get().saveScript(scriptId);
    }

    const latestScript = get().scripts.find((s) => s.id === scriptId) ?? script;
    const sourceState = useSourcesStore.getState();

    activeRunAbortController?.abort();
    const controller = new AbortController();
    activeRunAbortController = controller;

    set({
      isRunning: true,
      runningScriptId: scriptId,
      runProgressText: 'Подготовка и проверка запроса…',
      statusMessage: null,
    });

    try {
      const outcome = await runAuditScriptService({
        projectId,
        script: latestScript,
        files: sourceState.files,
        datasets: sourceState.datasets,
        existingFindings: get().findings,
        signal: controller.signal,
        onProgress: (_scanned, message) => {
          set({ runProgressText: message });
        },
      });

      const { prunedRunIds } = await auditRepository.saveRunAndResults(
        projectId,
        outcome.run,
        outcome.results
      );
      const prunedSet = new Set(prunedRunIds);

      set((prev) => {
        const nextRuns = [
          outcome.run,
          ...prev.runs.filter((r) => r.id !== outcome.run.id && !prunedSet.has(r.id)),
        ];
        const nextResults = [
          ...prev.results.filter((r) => !prunedSet.has(r.runId)),
          ...outcome.results,
        ];
        syncProjectMetrics(projectId, prev.findings, nextRuns);
        return {
          isRunning: false,
          runningScriptId: null,
          runProgressText: null,
          runs: nextRuns,
          results: nextResults,
          selectedRunId: outcome.run.id,
          selectedResultId: outcome.results[0]?.id ?? null,
          statusMessage:
            outcome.run.status === 'completed'
              ? outcome.run.mode === 'formula'
                ? `Вычислено строк: ${outcome.run.matchedCount.toLocaleString('ru-RU')}`
                : `Проверка завершена: найдено ${outcome.run.matchedCount.toLocaleString('ru-RU')}`
              : outcome.run.errorMessage ?? 'Выполнение остановлено',
        };
      });

      return outcome.run;
    } catch (error) {
      set({
        isRunning: false,
        runningScriptId: null,
        runProgressText: null,
        statusMessage: error instanceof Error ? error.message : 'Не удалось выполнить запрос.',
      });
      return null;
    } finally {
      if (activeRunAbortController === controller) {
        activeRunAbortController = null;
      }
    }
  },

  cancelActiveRun: () => {
    activeRunAbortController?.abort();
    set({
      runProgressText: 'Отмена выполнения…',
    });
  },

  createFindingsFromResults: async (resultIds, assignee = 'Штаб № 2') => {
    const state = get();
    const projectId = state.activeProjectId;
    if (!projectId) return { createdCount: 0, skippedDuplicates: 0 };

    const idSet = new Set(resultIds);
    const targetRows = state.results.filter((r) => idSet.has(r.id) && r.mode !== 'formula');
    if (targetRows.length === 0) return { createdCount: 0, skippedDuplicates: 0 };

    const columnLabelsByRunId = new Map<string, Record<string, string>>();
    for (const run of state.runs) {
      const labels: Record<string, string> = {};
      for (const col of run.columns) {
        labels[col.key] = col.label;
      }
      columnLabelsByRunId.set(run.id, labels);
    }

    const batch = createFindingsFromAuditResults({
      projectId,
      results: targetRows,
      existingFindings: state.findings,
      assignee,
      columnLabelsByRunId,
    });

    if (batch.created.length > 0) {
      await auditRepository.saveFindings(batch.created);
    }

    const linkMap = new Map(batch.linkedUpdates.map((u) => [u.resultId, u.findingId]));
    const updatedResults = state.results.map((r) => {
      const fid = linkMap.get(r.id);
      return fid ? { ...r, linkedFindingId: fid } : r;
    });
    const changedResults = updatedResults.filter((r) => linkMap.has(r.id));
    if (changedResults.length > 0) {
      await auditRepository.saveResults(changedResults);
    }

    const nextFindings = [...batch.created, ...state.findings];
    syncProjectMetrics(projectId, nextFindings, state.runs);

    set({
      findings: nextFindings,
      results: updatedResults,
      selectedFindingId: batch.created[0]?.id ?? state.selectedFindingId,
      statusMessage:
        batch.created.length > 0
          ? `Создано замечаний: ${batch.created.length}${
              batch.skippedDuplicates > 0 ? ` (дублей пропущено: ${batch.skippedDuplicates})` : ''
            }`
          : `Дубликаты пропущены (${batch.skippedDuplicates}) — замечания уже существуют.`,
    });

    return {
      createdCount: batch.created.length,
      skippedDuplicates: batch.skippedDuplicates,
    };
  },

  changeFindingStatus: async (findingId, status, note) => {
    const state = get();
    const target = state.findings.find((f) => f.id === findingId);
    if (!target) return;
    const updated = transitionFindingStatus(target, status, note);
    await auditRepository.saveFinding(updated);
    const nextFindings = state.findings.map((f) => (f.id === findingId ? updated : f));
    if (state.activeProjectId) {
      syncProjectMetrics(state.activeProjectId, nextFindings, state.runs);
    }
    set({ findings: nextFindings });
  },

  changeFindingAssignee: async (findingId, assignee) => {
    const state = get();
    const target = state.findings.find((f) => f.id === findingId);
    if (!target) return;
    const updated = assignFindingOwner(target, assignee);
    await auditRepository.saveFinding(updated);
    set({
      findings: state.findings.map((f) => (f.id === findingId ? updated : f)),
    });
  },

  removeFinding: async (findingId) => {
    const state = get();
    await auditRepository.deleteFinding(findingId);
    const nextFindings = state.findings.filter((f) => f.id !== findingId);
    const clearedResults = state.results.map((r) =>
      r.linkedFindingId === findingId ? { ...r, linkedFindingId: undefined } : r
    );
    const changed = clearedResults.filter(
      (r, idx) => r.linkedFindingId !== state.results[idx]?.linkedFindingId
    );
    if (changed.length > 0) {
      await auditRepository.saveResults(changed);
    }
    if (state.activeProjectId) {
      syncProjectMetrics(state.activeProjectId, nextFindings, state.runs);
    }
    set({
      findings: nextFindings,
      results: clearedResults,
      selectedFindingId: state.selectedFindingId === findingId ? null : state.selectedFindingId,
    });
  },

  clearStatusMessage: () => set({ statusMessage: null }),
}));
