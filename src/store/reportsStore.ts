import { create } from 'zustand';
import type { Project } from '@/entities/project/types';
import { reportRepository } from '@/entities/report/repository';
import {
  BUILT_IN_REPORT_TEMPLATES,
  createReportId,
  normalizeReportMetadataText,
  validateAndNormalizeReportFileName,
  type OpenReportTab,
  type ReportDocument,
  type ReportEditorGroup,
  type ReportFolder,
  type ReportsSelection,
  type ReportsViewMode,
  type ReportTemplate,
} from '@/entities/report/types';
import type { DropPlacement } from '@/features/workspace/workspaceDrag';

type ReportsInlineAction =
  | { mode: 'create-folder'; parentId: string | null; requestId: number }
  | {
      mode: 'create-doc';
      parentId: string | null;
      requestId: number;
      initialContent?: string;
      suggestedName?: string;
    }
  | { mode: 'rename-folder'; folderId: string; requestId: number }
  | { mode: 'rename-doc'; docId: string; requestId: number };

export type BatchReportTreeNodeRef =
  | { kind: 'folder'; id: string }
  | { kind: 'document'; id: string };

export interface PendingOutlineJump {
  docId: string;
  lineNumber: number;
  headingId?: string;
  requestId: number;
}

export interface PendingEditorInsert {
  docId: string;
  text: string;
  cursorOffset?: number;
  requestId: number;
}

const DEFAULT_REPORT_GROUP_ID = 'rgrp-main';
const MAX_EDITOR_GROUPS = 2;

let inlineActionSeq = 1;
let jumpSeq = 1;
let insertSeq = 1;
let persistUiTimer: ReturnType<typeof setTimeout> | null = null;

interface ReportsState {
  activeProjectId: string | null;
  loading: boolean;
  loadError: string | null;
  folders: ReportFolder[];
  documents: ReportDocument[];
  templates: ReportTemplate[];
  editorGroups: ReportEditorGroup[];
  activeGroupId: string;
  openTabs: OpenReportTab[];
  activeTabId: string | null;
  expandedFolderIds: Record<string, boolean>;
  selection: ReportsSelection;
  viewMode: ReportsViewMode;
  draftContentByDocId: Record<string, string>;
  dirtyDocIds: Record<string, boolean>;
  inlineAction: ReportsInlineAction | null;
  pendingJump: PendingOutlineJump | null;
  pendingInsert: PendingEditorInsert | null;
  statusMessage: string | null;

  loadForProject: (project: Project) => Promise<void>;
  clearProjectContext: () => void;

  setActiveGroup: (groupId: string) => void;
  setGroupViewMode: (groupId: string, mode: ReportsViewMode) => void;
  openDocumentTab: (docId: string, groupId?: string) => void;
  openDocumentTabs: (docIds: string[], groupId?: string) => void;
  dropDocumentsToGroup: (
    docIds: string[],
    targetGroupId: string,
    placement: DropPlacement,
    sourceGroupId?: string
  ) => void;
  selectTab: (docId: string) => void;
  selectTabInGroup: (groupId: string, docId: string) => void;
  closeTab: (docId: string) => void;
  closeTabInGroup: (groupId: string, docId: string) => void;
  closeOtherTabs: (docId: string) => void;
  closeOtherTabsInGroup: (groupId: string, docId: string) => void;
  discardDocumentDraft: (docId: string) => void;

  setSelection: (selection: ReportsSelection) => void;
  toggleFolderExpanded: (folderId: string) => void;
  setFolderExpanded: (folderId: string, expanded: boolean) => void;
  setViewMode: (mode: ReportsViewMode) => void;

  startInlineCreateFolder: (parentId: string | null) => void;
  startInlineCreateDocument: (
    parentId: string | null,
    options?: { initialContent?: string; suggestedName?: string }
  ) => void;
  startInlineRenameFolder: (folderId: string) => void;
  startInlineRenameDocument: (docId: string) => void;
  clearInlineAction: () => void;

  createFolder: (name: string, parentId: string | null) => Promise<ReportFolder | null>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  moveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  createDocument: (
    rawName: string,
    folderId: string | null,
    initialContent?: string
  ) => Promise<ReportDocument | null>;
  duplicateDocument: (docId: string) => Promise<ReportDocument | null>;
  renameDocument: (docId: string, rawName: string) => Promise<void>;
  moveDocument: (docId: string, targetFolderId: string | null) => Promise<void>;
  deleteDocument: (docId: string) => Promise<void>;
  updateDraftContent: (docId: string, nextContent: string) => void;
  updateDocumentMetadata: (
    docId: string,
    patch: { sender?: string; recipient?: string }
  ) => Promise<void>;
  saveDocument: (docId: string) => Promise<boolean>;

  batchMoveNodes: (nodes: BatchReportTreeNodeRef[], targetFolderId: string | null) => Promise<void>;
  batchDeleteNodes: (nodes: BatchReportTreeNodeRef[]) => Promise<void>;

  saveAsTemplate: (docId: string, name: string, description: string) => Promise<ReportTemplate | null>;
  deleteTemplate: (templateId: string) => Promise<void>;
  deleteTemplates: (templateIds: string[]) => Promise<void>;
  importDocumentFiles: (files: File[], folderId: string | null) => Promise<number>;
  importTemplateFiles: (files: File[]) => Promise<number>;

  requestJumpToHeading: (docId: string, lineNumber: number, headingId?: string) => void;
  clearPendingJump: (requestId: number) => void;
  requestInsertSnippet: (docId: string, text: string, cursorOffset?: number) => void;
  clearPendingInsert: (requestId: number) => void;
  clearStatusMessage: () => void;
}

function createEmptyReportGroup(viewMode: ReportsViewMode = 'split'): ReportEditorGroup {
  return {
    id: DEFAULT_REPORT_GROUP_ID,
    tabs: [],
    activeTabId: null,
    viewMode,
  };
}

function normalizeReportGroups(
  groups: ReportEditorGroup[],
  preferredActiveGroupId: string | null,
  fallbackViewMode: ReportsViewMode
): {
  editorGroups: ReportEditorGroup[];
  activeGroupId: string;
  openTabs: OpenReportTab[];
  activeTabId: string | null;
  viewMode: ReportsViewMode;
} {
  const nonEmpty = groups.filter((g) => g.tabs.length > 0);
  const cappedGroups: ReportEditorGroup[] = [];
  for (const group of nonEmpty) {
    if (cappedGroups.length < MAX_EDITOR_GROUPS) {
      cappedGroups.push({
        ...group,
        tabs: [...group.tabs],
      });
    } else {
      const lastGroup = cappedGroups[cappedGroups.length - 1]!;
      const existingIds = new Set(lastGroup.tabs.map((t) => t.docId));
      for (const tab of group.tabs) {
        if (!existingIds.has(tab.docId)) {
          lastGroup.tabs.push({ ...tab, pinned: true });
          existingIds.add(tab.docId);
        }
      }
    }
  }

  const normalized =
    cappedGroups.length > 0
      ? cappedGroups.map((g) => ({
          ...g,
          viewMode: g.viewMode ?? fallbackViewMode,
          activeTabId:
            g.activeTabId && g.tabs.some((t) => t.docId === g.activeTabId)
              ? g.activeTabId
              : g.tabs[0]?.docId ?? null,
        }))
      : [createEmptyReportGroup(fallbackViewMode)];

  const activeGroup =
    normalized.find((g) => g.id === preferredActiveGroupId) ?? normalized[0]!;

  return {
    editorGroups: normalized,
    activeGroupId: activeGroup.id,
    openTabs: activeGroup.tabs,
    activeTabId: activeGroup.activeTabId,
    viewMode: activeGroup.viewMode ?? fallbackViewMode,
  };
}

function persistUiSnapshot(state: ReportsState): void {
  if (!state.activeProjectId) return;
  const projectId = state.activeProjectId;
  const payload = {
    openTabs: state.openTabs,
    activeTabId: state.activeTabId,
    editorGroups: state.editorGroups,
    activeGroupId: state.activeGroupId,
    expandedFolderIds: state.expandedFolderIds,
    viewMode: state.viewMode,
  };
  if (typeof window === 'undefined') {
    reportRepository.saveProjectUiState(projectId, payload);
    return;
  }
  if (persistUiTimer !== null) {
    window.clearTimeout(persistUiTimer);
  }
  persistUiTimer = window.setTimeout(() => {
    persistUiTimer = null;
    reportRepository.saveProjectUiState(projectId, payload);
  }, 120);
}

function makeUniqueReportName(
  desiredName: string,
  existingNames: Set<string>
): string {
  const normalized = validateAndNormalizeReportFileName(desiredName);
  const baseName = normalized.ok ? normalized.value : 'Новый_документ.md';
  if (!existingNames.has(baseName.toLowerCase())) {
    return baseName;
  }
  const stem = baseName.replace(/\.md$/i, '');
  let counter = 2;
  while (counter < 1000) {
    const candidate = `${stem}_${counter}.md`;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }
  return `${stem}_${Date.now()}.md`;
}

export const useReportsStore = create<ReportsState>((set, get) => ({
  activeProjectId: null,
  loading: false,
  loadError: null,
  folders: [],
  documents: [],
  templates: BUILT_IN_REPORT_TEMPLATES,
  editorGroups: [createEmptyReportGroup('split')],
  activeGroupId: DEFAULT_REPORT_GROUP_ID,
  openTabs: [],
  activeTabId: null,
  expandedFolderIds: {},
  selection: { type: 'none' },
  viewMode: 'split',
  draftContentByDocId: {},
  dirtyDocIds: {},
  inlineAction: null,
  pendingJump: null,
  pendingInsert: null,
  statusMessage: null,

  loadForProject: async (project) => {
    set({
      activeProjectId: project.id,
      loading: true,
      loadError: null,
      folders: [],
      documents: [],
      templates: BUILT_IN_REPORT_TEMPLATES,
      editorGroups: [createEmptyReportGroup('split')],
      activeGroupId: DEFAULT_REPORT_GROUP_ID,
      openTabs: [],
      activeTabId: null,
      expandedFolderIds: {},
      selection: { type: 'none' },
      viewMode: 'split',
      draftContentByDocId: {},
      dirtyDocIds: {},
      inlineAction: null,
      pendingJump: null,
      pendingInsert: null,
      statusMessage: null,
    });

    try {
      const snapshot = await reportRepository.loadProjectReports(project);
      if (get().activeProjectId !== project.id) return;

      const uiState = reportRepository.loadProjectUiState(project.id);
      const docMap = new Map(snapshot.documents.map((d) => [d.id, d]));

      const sanitizeTab = (t: OpenReportTab): OpenReportTab | null => {
        const doc = docMap.get(t.docId);
        if (!doc) return null;
        return {
          docId: doc.id,
          projectId: doc.projectId,
          title: doc.name,
          pinned: t.pinned,
        };
      };

      const rawGroups: ReportEditorGroup[] =
        uiState.editorGroups && uiState.editorGroups.length > 0
          ? uiState.editorGroups.map((g, idx) => {
              const validGroupTabs = (g.tabs ?? [])
                .map(sanitizeTab)
                .filter((t): t is OpenReportTab => t !== null);
              return {
                id: g.id || (idx === 0 ? DEFAULT_REPORT_GROUP_ID : createReportId('rgrp')),
                tabs: validGroupTabs,
                activeTabId: g.activeTabId,
                viewMode: g.viewMode ?? uiState.viewMode,
              };
            })
          : [
              {
                id: DEFAULT_REPORT_GROUP_ID,
                tabs: uiState.openTabs
                  .map(sanitizeTab)
                  .filter((t): t is OpenReportTab => t !== null),
                activeTabId: uiState.activeTabId,
                viewMode: uiState.viewMode,
              },
            ];

      const synced = normalizeReportGroups(
        rawGroups,
        uiState.activeGroupId ?? DEFAULT_REPORT_GROUP_ID,
        uiState.viewMode
      );

      let expandedFolderIds = uiState.expandedFolderIds;
      if (Object.keys(expandedFolderIds).length === 0 && snapshot.folders.length > 0) {
        expandedFolderIds = Object.fromEntries(snapshot.folders.map((f) => [f.id, true]));
      }

      const initialDrafts: Record<string, string> = {};
      for (const doc of snapshot.documents) {
        initialDrafts[doc.id] = doc.content;
      }

      set({
        loading: false,
        folders: snapshot.folders,
        documents: snapshot.documents,
        templates: snapshot.templates,
        editorGroups: synced.editorGroups,
        activeGroupId: synced.activeGroupId,
        openTabs: synced.openTabs,
        activeTabId: synced.activeTabId,
        expandedFolderIds,
        viewMode: synced.viewMode,
        selection: synced.activeTabId
          ? { type: 'document', docId: synced.activeTabId }
          : { type: 'none' },
        draftContentByDocId: initialDrafts,
      });
    } catch (err) {
      if (get().activeProjectId !== project.id) return;
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Не удалось загрузить документы проекта.';
      set({ loading: false, loadError: msg });
    }
  },

  clearProjectContext: () => {
    set({
      activeProjectId: null,
      loading: false,
      loadError: null,
      folders: [],
      documents: [],
      templates: BUILT_IN_REPORT_TEMPLATES,
      editorGroups: [createEmptyReportGroup('split')],
      activeGroupId: DEFAULT_REPORT_GROUP_ID,
      openTabs: [],
      activeTabId: null,
      expandedFolderIds: {},
      selection: { type: 'none' },
      viewMode: 'split',
      draftContentByDocId: {},
      dirtyDocIds: {},
      inlineAction: null,
      pendingJump: null,
      pendingInsert: null,
      statusMessage: null,
    });
  },

  setActiveGroup: (groupId) => {
    const state = get();
    const target = state.editorGroups.find((g) => g.id === groupId);
    if (!target) return;
    if (state.activeGroupId === groupId) return;

    const synced = normalizeReportGroups(state.editorGroups, groupId, state.viewMode);
    const exists =
      synced.activeTabId !== null &&
      state.documents.some((d) => d.id === synced.activeTabId);

    set((prev) => ({
      editorGroups: synced.editorGroups,
      activeGroupId: synced.activeGroupId,
      openTabs: synced.openTabs,
      activeTabId: synced.activeTabId,
      viewMode: synced.viewMode,
      selection:
        exists && synced.activeTabId
          ? { type: 'document', docId: synced.activeTabId }
          : prev.selection,
    }));
    persistUiSnapshot(get());
  },

  setGroupViewMode: (groupId, mode) => {
    const state = get();
    const nextGroups = state.editorGroups.map((g) =>
      g.id === groupId ? { ...g, viewMode: mode } : g
    );
    const synced = normalizeReportGroups(nextGroups, state.activeGroupId, mode);
    set({
      editorGroups: synced.editorGroups,
      viewMode: synced.activeGroupId === groupId ? mode : state.viewMode,
    });
    persistUiSnapshot(get());
  },

  openDocumentTab: (docId, groupId) => {
    const state = get();
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return;

    const targetGroupId =
      (groupId && state.editorGroups.some((g) => g.id === groupId) ? groupId : null) ??
      state.activeGroupId;

    const nextGroups = state.editorGroups.map((group) => {
      if (group.id !== targetGroupId) return group;
      const alreadyOpen = group.tabs.some((t) => t.docId === docId);
      const preservedTabs = group.tabs
        .filter((t) => Boolean(t.pinned) || Boolean(state.dirtyDocIds[t.docId]) || t.docId === docId)
        .map((t) => (t.docId === docId ? { ...t, title: doc.name } : t));
      const nextGroupTabs: OpenReportTab[] = alreadyOpen
        ? preservedTabs
        : [
            ...preservedTabs,
            {
              docId: doc.id,
              projectId: doc.projectId,
              title: doc.name,
              pinned: false,
            },
          ];
      return {
        ...group,
        tabs: nextGroupTabs,
        activeTabId: doc.id,
      };
    });

    const synced = normalizeReportGroups(nextGroups, targetGroupId, state.viewMode);

    set((prev) => ({
      editorGroups: synced.editorGroups,
      activeGroupId: synced.activeGroupId,
      openTabs: synced.openTabs,
      activeTabId: synced.activeTabId,
      viewMode: synced.viewMode,
      selection: { type: 'document', docId: doc.id },
      draftContentByDocId:
        doc.id in prev.draftContentByDocId
          ? prev.draftContentByDocId
          : { ...prev.draftContentByDocId, [doc.id]: doc.content },
    }));
    persistUiSnapshot(get());
  },

  openDocumentTabs: (docIds, groupId) => {
    const state = get();
    const docMap = new Map(state.documents.map((d) => [d.id, d]));
    const uniqueDocs = docIds
      .map((id) => docMap.get(id))
      .filter((d): d is ReportDocument => Boolean(d));
    if (uniqueDocs.length === 0) return;

    const targetGroupId =
      (groupId && state.editorGroups.some((g) => g.id === groupId) ? groupId : null) ??
      state.activeGroupId;
    const lastDoc = uniqueDocs[uniqueDocs.length - 1]!;

    const nextGroups = state.editorGroups.map((group) => {
      if (group.id !== targetGroupId) return group;
      const preservedTabs = group.tabs.map((t) => {
        const doc = docMap.get(t.docId);
        return {
          ...t,
          title: doc ? doc.name : t.title,
          pinned: true,
        };
      });
      const existingIds = new Set(preservedTabs.map((t) => t.docId));
      const appendedTabs: OpenReportTab[] = uniqueDocs
        .filter((doc) => !existingIds.has(doc.id))
        .map((doc) => ({
          docId: doc.id,
          projectId: doc.projectId,
          title: doc.name,
          pinned: true,
        }));
      return {
        ...group,
        tabs: [...preservedTabs, ...appendedTabs],
        activeTabId: lastDoc.id,
      };
    });

    const synced = normalizeReportGroups(nextGroups, targetGroupId, state.viewMode);

    set((prev) => {
      const nextDrafts = { ...prev.draftContentByDocId };
      for (const doc of uniqueDocs) {
        if (!(doc.id in nextDrafts)) {
          nextDrafts[doc.id] = doc.content;
        }
      }
      return {
        editorGroups: synced.editorGroups,
        activeGroupId: synced.activeGroupId,
        openTabs: synced.openTabs,
        activeTabId: synced.activeTabId,
        viewMode: synced.viewMode,
        selection: { type: 'document', docId: lastDoc.id },
        draftContentByDocId: nextDrafts,
      };
    });
    persistUiSnapshot(get());
  },

  dropDocumentsToGroup: (docIds, targetGroupId, placement, sourceGroupId) => {
    const state = get();
    const docMap = new Map(state.documents.map((d) => [d.id, d]));
    const uniqueDocs = docIds
      .map((id) => docMap.get(id))
      .filter((d): d is ReportDocument => Boolean(d));
    if (uniqueDocs.length === 0) return;

    const targetGroupIdx = state.editorGroups.findIndex((g) => g.id === targetGroupId);
    const resolvedTargetIdx = targetGroupIdx >= 0 ? targetGroupIdx : 0;
    const targetGroup = state.editorGroups[resolvedTargetIdx] ?? createEmptyReportGroup(state.viewMode);
    const lastDoc = uniqueDocs[uniqueDocs.length - 1]!;
    const docIdSet = new Set(uniqueDocs.map((d) => d.id));

    let workingGroups = state.editorGroups.map((g) => ({
      ...g,
      tabs: [...g.tabs],
    }));

    const activeNonEmptyCount = workingGroups.filter((g) => g.tabs.length > 0).length;
    const effectivePlacement: DropPlacement =
      activeNonEmptyCount >= MAX_EDITOR_GROUPS ? 'center' : placement;

    if (effectivePlacement === 'center') {
      if (sourceGroupId && sourceGroupId === targetGroup.id) {
        return;
      }

      if (sourceGroupId) {
        workingGroups = workingGroups.map((g) =>
          g.id === sourceGroupId
            ? { ...g, tabs: g.tabs.filter((t) => !docIdSet.has(t.docId)) }
            : g
        );
      }

      workingGroups = workingGroups.map((g) => {
        if (g.id !== targetGroup.id) return g;
        const promotedTabs = g.tabs.map((t) => {
          const doc = docMap.get(t.docId);
          return {
            ...t,
            title: doc ? doc.name : t.title,
            pinned: true,
          };
        });
        const existingIds = new Set(promotedTabs.map((t) => t.docId));
        const appended: OpenReportTab[] = uniqueDocs
          .filter((d) => !existingIds.has(d.id))
          .map((d) => ({
            docId: d.id,
            projectId: d.projectId,
            title: d.name,
            pinned: true,
          }));
        return {
          ...g,
          tabs: [...promotedTabs, ...appended],
          activeTabId: lastDoc.id,
        };
      });

      const synced = normalizeReportGroups(workingGroups, targetGroup.id, state.viewMode);
      set((prev) => {
        const nextDrafts = { ...prev.draftContentByDocId };
        for (const doc of uniqueDocs) {
          if (!(doc.id in nextDrafts)) nextDrafts[doc.id] = doc.content;
        }
        return {
          editorGroups: synced.editorGroups,
          activeGroupId: synced.activeGroupId,
          openTabs: synced.openTabs,
          activeTabId: synced.activeTabId,
          viewMode: synced.viewMode,
          selection: { type: 'document', docId: lastDoc.id },
          draftContentByDocId: nextDrafts,
        };
      });
      persistUiSnapshot(get());
      return;
    }

    // Side split ('left' | 'right') — only allowed when < MAX_EDITOR_GROUPS (2)
    if (
      sourceGroupId === targetGroup.id &&
      targetGroup.tabs.every((t) => docIdSet.has(t.docId))
    ) {
      return;
    }

    if (activeNonEmptyCount === 0) {
      get().openDocumentTabs(
        uniqueDocs.map((d) => d.id),
        targetGroup.id
      );
      return;
    }

    if (sourceGroupId) {
      workingGroups = workingGroups.map((g) =>
        g.id === sourceGroupId
          ? { ...g, tabs: g.tabs.filter((t) => !docIdSet.has(t.docId)) }
          : g
      );
    }

    const newGroupId = createReportId('rgrp');
    const newGroup: ReportEditorGroup = {
      id: newGroupId,
      tabs: uniqueDocs.map((d) => ({
        docId: d.id,
        projectId: d.projectId,
        title: d.name,
        pinned: true,
      })),
      activeTabId: lastDoc.id,
      viewMode: targetGroup.viewMode ?? state.viewMode,
    };
    const insertIdx = effectivePlacement === 'left' ? resolvedTargetIdx : resolvedTargetIdx + 1;
    workingGroups.splice(insertIdx, 0, newGroup);
    const nextFocusGroupId = newGroupId;

    const synced = normalizeReportGroups(workingGroups, nextFocusGroupId, state.viewMode);
    set((prev) => {
      const nextDrafts = { ...prev.draftContentByDocId };
      for (const doc of uniqueDocs) {
        if (!(doc.id in nextDrafts)) nextDrafts[doc.id] = doc.content;
      }
      return {
        editorGroups: synced.editorGroups,
        activeGroupId: synced.activeGroupId,
        openTabs: synced.openTabs,
        activeTabId: synced.activeTabId,
        viewMode: synced.viewMode,
        selection: { type: 'document', docId: lastDoc.id },
        draftContentByDocId: nextDrafts,
      };
    });
    persistUiSnapshot(get());
  },

  selectTab: (docId) => {
    get().selectTabInGroup(get().activeGroupId, docId);
  },

  selectTabInGroup: (groupId, docId) => {
    const state = get();
    const exists = state.documents.some((d) => d.id === docId);
    const nextGroups = state.editorGroups.map((g) => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        tabs: g.tabs.filter(
          (t) => Boolean(t.pinned) || Boolean(state.dirtyDocIds[t.docId]) || t.docId === docId
        ),
        activeTabId: docId,
      };
    });
    const synced = normalizeReportGroups(nextGroups, groupId, state.viewMode);
    set((prev) => ({
      editorGroups: synced.editorGroups,
      activeGroupId: synced.activeGroupId,
      openTabs: synced.openTabs,
      activeTabId: synced.activeTabId,
      viewMode: synced.viewMode,
      selection: exists ? { type: 'document', docId } : prev.selection,
    }));
    persistUiSnapshot(get());
  },

  closeTab: (docId) => {
    get().closeTabInGroup(get().activeGroupId, docId);
  },

  closeTabInGroup: (groupId, docId) => {
    const state = get();
    const group = state.editorGroups.find((g) => g.id === groupId);
    if (!group) return;
    const idx = group.tabs.findIndex((t) => t.docId === docId);
    if (idx < 0) return;

    const nextGroupTabs = group.tabs.filter((t) => t.docId !== docId);
    let nextGroupActiveTabId = group.activeTabId;
    if (group.activeTabId === docId) {
      const fallback = nextGroupTabs[Math.min(idx, nextGroupTabs.length - 1)] ?? null;
      nextGroupActiveTabId = fallback ? fallback.docId : null;
    }

    const nextGroups = state.editorGroups.map((g) =>
      g.id === groupId
        ? { ...g, tabs: nextGroupTabs, activeTabId: nextGroupActiveTabId }
        : g
    );

    const groupIdx = state.editorGroups.findIndex((g) => g.id === groupId);
    let preferredGroupId = groupId;
    if (nextGroupTabs.length === 0 && state.editorGroups.length > 1) {
      const neighbor =
        state.editorGroups[groupIdx - 1] ?? state.editorGroups[groupIdx + 1] ?? null;
      if (neighbor) preferredGroupId = neighbor.id;
    }

    const synced = normalizeReportGroups(nextGroups, preferredGroupId, state.viewMode);
    const nextSelection: ReportsSelection =
      synced.activeTabId && state.documents.some((d) => d.id === synced.activeTabId)
        ? { type: 'document', docId: synced.activeTabId }
        : state.selection.type === 'document' && state.selection.docId === docId
          ? { type: 'none' }
          : state.selection;

    set({
      editorGroups: synced.editorGroups,
      activeGroupId: synced.activeGroupId,
      openTabs: synced.openTabs,
      activeTabId: synced.activeTabId,
      viewMode: synced.viewMode,
      selection: nextSelection,
    });
    persistUiSnapshot(get());
  },

  closeOtherTabs: (docId) => {
    get().closeOtherTabsInGroup(get().activeGroupId, docId);
  },

  closeOtherTabsInGroup: (groupId, docId) => {
    const state = get();
    const nextGroups = state.editorGroups.map((g) => {
      if (g.id !== groupId) return g;
      const keepIds = new Set<string>([docId]);
      for (const tab of g.tabs) {
        if (state.dirtyDocIds[tab.docId]) {
          keepIds.add(tab.docId);
        }
      }
      return {
        ...g,
        tabs: g.tabs.filter((t) => keepIds.has(t.docId)),
        activeTabId: docId,
      };
    });
    const synced = normalizeReportGroups(nextGroups, groupId, state.viewMode);
    set({
      editorGroups: synced.editorGroups,
      activeGroupId: synced.activeGroupId,
      openTabs: synced.openTabs,
      activeTabId: synced.activeTabId,
      viewMode: synced.viewMode,
      selection: state.documents.some((d) => d.id === docId)
        ? { type: 'document', docId }
        : state.selection,
    });
    persistUiSnapshot(get());
  },

  discardDocumentDraft: (docId) => {
    const doc = get().documents.find((d) => d.id === docId);
    if (!doc) return;
    set((prev) => {
      const nextDirty = { ...prev.dirtyDocIds };
      delete nextDirty[docId];
      return {
        draftContentByDocId: { ...prev.draftContentByDocId, [docId]: doc.content },
        dirtyDocIds: nextDirty,
      };
    });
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

  setViewMode: (mode) => {
    get().setGroupViewMode(get().activeGroupId, mode);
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

  startInlineCreateDocument: (parentId, options) => {
    const requestId = inlineActionSeq++;
    set((prev) => ({
      expandedFolderIds: parentId
        ? { ...prev.expandedFolderIds, [parentId]: true }
        : prev.expandedFolderIds,
      inlineAction: {
        mode: 'create-doc',
        parentId,
        requestId,
        initialContent: options?.initialContent,
        suggestedName: options?.suggestedName,
      },
    }));
  },

  startInlineRenameFolder: (folderId) => {
    const requestId = inlineActionSeq++;
    set({
      inlineAction: { mode: 'rename-folder', folderId, requestId },
    });
  },

  startInlineRenameDocument: (docId) => {
    const requestId = inlineActionSeq++;
    set({
      inlineAction: { mode: 'rename-doc', docId, requestId },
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
    const folder: ReportFolder = {
      id: createReportId('rfld'),
      projectId,
      parentId,
      name: trimmed,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await reportRepository.createFolder(folder);
      set((prev) => ({
        folders: [...prev.folders, folder].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        expandedFolderIds: {
          ...prev.expandedFolderIds,
          ...(parentId ? { [parentId]: true } : {}),
          [folder.id]: true,
        },
        selection: { type: 'folder', folderId: folder.id },
        statusMessage: null,
      }));
      persistUiSnapshot(get());
      return folder;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось создать папку.';
      set({ statusMessage: msg });
      return null;
    }
  },

  renameFolder: async (folderId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await reportRepository.renameFolder(folderId, trimmed);
      set((prev) => ({
        folders: prev.folders
          .map((f) =>
            f.id === folderId ? { ...f, name: trimmed, updatedAt: new Date().toISOString() } : f
          )
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось переименовать папку.';
      set({ statusMessage: msg });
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
      await reportRepository.moveFolder(folderId, targetParentId);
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
      const msg = err instanceof Error ? err.message : 'Не удалось переместить папку.';
      set({ statusMessage: msg });
    }
  },

  deleteFolder: async (folderId) => {
    const target = get().folders.find((f) => f.id === folderId);
    if (!target) return;

    try {
      const result = await reportRepository.deleteFolder(folderId);
      const deletedFolderSet = new Set(result.deletedFolderIds);
      const deletedDocSet = new Set(result.deletedDocIds);

      set((prev) => {
        const nextFolders = prev.folders.filter((f) => !deletedFolderSet.has(f.id));
        const nextDocs = prev.documents.filter((d) => !deletedDocSet.has(d.id));
        const nextGroups = prev.editorGroups.map((g) => ({
          ...g,
          tabs: g.tabs.filter((t) => !deletedDocSet.has(t.docId)),
          activeTabId:
            g.activeTabId && deletedDocSet.has(g.activeTabId) ? null : g.activeTabId,
        }));
        const synced = normalizeReportGroups(nextGroups, prev.activeGroupId, prev.viewMode);

        const nextDrafts = { ...prev.draftContentByDocId };
        const nextDirty = { ...prev.dirtyDocIds };
        for (const id of deletedDocSet) {
          delete nextDrafts[id];
          delete nextDirty[id];
        }

        let nextSelection = prev.selection;
        if (
          (nextSelection.type === 'folder' && deletedFolderSet.has(nextSelection.folderId)) ||
          (nextSelection.type === 'document' && deletedDocSet.has(nextSelection.docId))
        ) {
          nextSelection = synced.activeTabId
            ? { type: 'document', docId: synced.activeTabId }
            : { type: 'none' };
        }

        return {
          folders: nextFolders,
          documents: nextDocs,
          editorGroups: synced.editorGroups,
          activeGroupId: synced.activeGroupId,
          openTabs: synced.openTabs,
          activeTabId: synced.activeTabId,
          viewMode: synced.viewMode,
          draftContentByDocId: nextDrafts,
          dirtyDocIds: nextDirty,
          selection: nextSelection,
        };
      });
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось удалить папку.';
      set({ statusMessage: msg });
    }
  },

  createDocument: async (rawName, folderId, initialContent) => {
    const projectId = get().activeProjectId;
    if (!projectId) return null;

    const existingNamesInFolder = new Set(
      get()
        .documents.filter((d) => d.folderId === folderId)
        .map((d) => d.name.toLowerCase())
    );
    const finalName = makeUniqueReportName(rawName, existingNamesInFolder);
    const stemTitle = finalName.replace(/\.md$/i, '');
    const defaultContent =
      initialContent ??
      `# ${stemTitle}\n\nДата формирования: {{report.date}}\n\n`;

    const now = new Date().toISOString();
    const doc: ReportDocument = {
      id: createReportId('rep'),
      projectId,
      folderId,
      name: finalName,
      content: defaultContent,
      sender: '',
      recipient: '',
      createdAt: now,
      updatedAt: now,
    };

    try {
      await reportRepository.createDocument(doc);
      set((prev) => ({
        documents: [...prev.documents, doc].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        draftContentByDocId: { ...prev.draftContentByDocId, [doc.id]: doc.content },
        expandedFolderIds: folderId
          ? { ...prev.expandedFolderIds, [folderId]: true }
          : prev.expandedFolderIds,
        statusMessage: null,
      }));
      get().openDocumentTab(doc.id);
      return doc;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось создать документ.';
      set({ statusMessage: msg });
      return null;
    }
  },

  duplicateDocument: async (docId) => {
    const state = get();
    const sourceDoc = state.documents.find((d) => d.id === docId);
    if (!sourceDoc) return null;

    const existingNamesInFolder = new Set(
      state.documents
        .filter((d) => d.folderId === sourceDoc.folderId)
        .map((d) => d.name.toLowerCase())
    );
    const stem = sourceDoc.name.replace(/\.md$/i, '');
    const copyName = makeUniqueReportName(`${stem}_копия.md`, existingNamesInFolder);
    const currentContent = state.draftContentByDocId[sourceDoc.id] ?? sourceDoc.content;

    const now = new Date().toISOString();
    const copyDoc: ReportDocument = {
      id: createReportId('rep'),
      projectId: sourceDoc.projectId,
      folderId: sourceDoc.folderId,
      name: copyName,
      content: currentContent,
      sender: sourceDoc.sender,
      recipient: sourceDoc.recipient,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await reportRepository.createDocument(copyDoc);
      set((prev) => ({
        documents: [...prev.documents, copyDoc].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        draftContentByDocId: { ...prev.draftContentByDocId, [copyDoc.id]: copyDoc.content },
      }));
      get().openDocumentTab(copyDoc.id);
      return copyDoc;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось создать копию документа.';
      set({ statusMessage: msg });
      return null;
    }
  },

  renameDocument: async (docId, rawName) => {
    const validated = validateAndNormalizeReportFileName(rawName);
    if (!validated.ok) return;
    const doc = get().documents.find((d) => d.id === docId);
    if (!doc) return;

    const updated: ReportDocument = {
      ...doc,
      name: validated.value,
      updatedAt: new Date().toISOString(),
    };

    try {
      await reportRepository.saveDocument(updated);
      set((prev) => {
        const nextGroups = prev.editorGroups.map((g) => ({
          ...g,
          tabs: g.tabs.map((t) =>
            t.docId === docId ? { ...t, title: updated.name } : t
          ),
        }));
        const synced = normalizeReportGroups(nextGroups, prev.activeGroupId, prev.viewMode);
        return {
          documents: prev.documents
            .map((d) => (d.id === docId ? updated : d))
            .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
          editorGroups: synced.editorGroups,
          openTabs: synced.openTabs,
        };
      });
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось переименовать документ.';
      set({ statusMessage: msg });
    }
  },

  moveDocument: async (docId, targetFolderId) => {
    try {
      await reportRepository.moveDocument(docId, targetFolderId);
      set((prev) => ({
        documents: prev.documents.map((d) =>
          d.id === docId
            ? { ...d, folderId: targetFolderId, updatedAt: new Date().toISOString() }
            : d
        ),
        expandedFolderIds: targetFolderId
          ? { ...prev.expandedFolderIds, [targetFolderId]: true }
          : prev.expandedFolderIds,
      }));
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось переместить документ.';
      set({ statusMessage: msg });
    }
  },

  deleteDocument: async (docId) => {
    const doc = get().documents.find((d) => d.id === docId);
    if (!doc) return;

    try {
      await reportRepository.deleteDocument(docId);
      set((prev) => {
        const nextDocs = prev.documents.filter((d) => d.id !== docId);
        const nextGroups = prev.editorGroups.map((g) => ({
          ...g,
          tabs: g.tabs.filter((t) => t.docId !== docId),
          activeTabId: g.activeTabId === docId ? null : g.activeTabId,
        }));
        const synced = normalizeReportGroups(nextGroups, prev.activeGroupId, prev.viewMode);

        const nextDrafts = { ...prev.draftContentByDocId };
        const nextDirty = { ...prev.dirtyDocIds };
        delete nextDrafts[docId];
        delete nextDirty[docId];

        const nextSelection: ReportsSelection =
          prev.selection.type === 'document' && prev.selection.docId === docId
            ? synced.activeTabId
              ? { type: 'document', docId: synced.activeTabId }
              : { type: 'none' }
            : prev.selection;

        return {
          documents: nextDocs,
          editorGroups: synced.editorGroups,
          activeGroupId: synced.activeGroupId,
          openTabs: synced.openTabs,
          activeTabId: synced.activeTabId,
          viewMode: synced.viewMode,
          draftContentByDocId: nextDrafts,
          dirtyDocIds: nextDirty,
          selection: nextSelection,
        };
      });
      persistUiSnapshot(get());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось удалить документ.';
      set({ statusMessage: msg });
    }
  },

  updateDraftContent: (docId, nextContent) => {
    const doc = get().documents.find((d) => d.id === docId);
    if (!doc) return;
    const isDirty = nextContent !== doc.content;

    set((prev) => {
      const nextDirty = { ...prev.dirtyDocIds };
      if (isDirty) nextDirty[docId] = true;
      else delete nextDirty[docId];
      return {
        draftContentByDocId: {
          ...prev.draftContentByDocId,
          [docId]: nextContent,
        },
        dirtyDocIds: nextDirty,
      };
    });
  },

  updateDocumentMetadata: async (docId, patch) => {
    const doc = get().documents.find((d) => d.id === docId);
    if (!doc) return;

    const updated: ReportDocument = {
      ...doc,
      sender:
        patch.sender !== undefined
          ? normalizeReportMetadataText(patch.sender, 160)
          : doc.sender,
      recipient:
        patch.recipient !== undefined
          ? normalizeReportMetadataText(patch.recipient, 160)
          : doc.recipient,
      updatedAt: new Date().toISOString(),
    };

    try {
      await reportRepository.saveDocument(updated);
      set((prev) => ({
        documents: prev.documents.map((d) => (d.id === docId ? updated : d)),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось обновить свойства документа.';
      set({ statusMessage: msg });
    }
  },

  saveDocument: async (docId) => {
    const state = get();
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return false;
    const draft = state.draftContentByDocId[docId] ?? doc.content;
    if (!state.dirtyDocIds[docId] && draft === doc.content) {
      return true;
    }

    const updated: ReportDocument = {
      ...doc,
      content: draft,
      updatedAt: new Date().toISOString(),
    };

    try {
      await reportRepository.saveDocument(updated);
      set((prev) => {
        const nextDirty = { ...prev.dirtyDocIds };
        delete nextDirty[docId];
        return {
          documents: prev.documents.map((d) => (d.id === docId ? updated : d)),
          dirtyDocIds: nextDirty,
          statusMessage: null,
        };
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось сохранить документ.';
      set({ statusMessage: msg });
      return false;
    }
  },

  batchMoveNodes: async (nodes, targetFolderId) => {
    const state = get();
    const folderIdsToMove = new Set(
      nodes.filter((n) => n.kind === 'folder').map((n) => n.id)
    );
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
        const parent = parentById.get(node.id);
        if (parent && folderIdsToMove.has(parent)) continue;
        await get().moveFolder(node.id, targetFolderId);
      } else {
        const doc = state.documents.find((d) => d.id === node.id);
        if (!doc) continue;
        if (
          doc.folderId &&
          Array.from(folderIdsToMove).some((fid) => isDescendantOrSelf(doc.folderId!, fid))
        ) {
          continue;
        }
        if (doc.folderId === targetFolderId) continue;
        await get().moveDocument(node.id, targetFolderId);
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
    const docIds = nodes.filter((n) => n.kind === 'document').map((n) => n.id);
    for (const docId of docIds) {
      if (get().documents.some((d) => d.id === docId)) {
        await get().deleteDocument(docId);
      }
    }
  },

  saveAsTemplate: async (docId, name, description) => {
    const state = get();
    const doc = state.documents.find((d) => d.id === docId);
    const projectId = state.activeProjectId;
    if (!doc || !projectId) return null;

    const trimmedName = name.trim();
    if (!trimmedName) return null;

    const now = new Date().toISOString();
    const content = state.draftContentByDocId[doc.id] ?? doc.content;
    const template: ReportTemplate = {
      id: createReportId('rtpl'),
      projectId,
      name: trimmedName.slice(0, 64),
      description: normalizeReportMetadataText(description, 160),
      content,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await reportRepository.createTemplate(template);
      set((prev) => ({
        templates: [
          ...prev.templates.filter((t) => t.isBuiltIn),
          template,
          ...prev.templates.filter((t) => !t.isBuiltIn),
        ],
        statusMessage: null,
      }));
      return template;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось сохранить шаблон.';
      set({ statusMessage: msg });
      return null;
    }
  },

  deleteTemplate: async (templateId) => {
    const state = get();
    const target = state.templates.find((t) => t.id === templateId);
    if (!target) return;
    if (target.isBuiltIn) {
      if (state.activeProjectId) {
        reportRepository.dismissBuiltInTemplate(state.activeProjectId, templateId);
      }
      set((prev) => ({
        templates: prev.templates.filter((t) => t.id !== templateId),
      }));
      return;
    }
    try {
      await reportRepository.deleteTemplate(templateId);
      set((prev) => ({
        templates: prev.templates.filter((t) => t.id !== templateId),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось удалить шаблон.';
      set({ statusMessage: msg });
    }
  },

  deleteTemplates: async (templateIds) => {
    for (const id of templateIds) {
      await get().deleteTemplate(id);
    }
  },

  importDocumentFiles: async (files, folderId) => {
    const projectId = get().activeProjectId;
    if (!projectId || files.length === 0) return 0;

    const supportedFiles = files.filter(
      (file) =>
        /\.(md|markdown|txt)$/i.test(file.name) ||
        file.type.startsWith('text/')
    );
    if (supportedFiles.length === 0) {
      set({
        statusMessage: 'Поддерживаются только текстовые файлы отчётов (.md, .markdown, .txt).',
      });
      return 0;
    }

    let importedCount = 0;
    for (const file of supportedFiles) {
      try {
        const content = await file.text();
        const rawStem = file.name.replace(/\.(md|markdown|txt)$/i, '').trim() || 'Импорт_отчёта';
        const created = await get().createDocument(`${rawStem}.md`, folderId, content);
        if (created) importedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не удалось прочитать файл отчёта.';
        set({ statusMessage: msg });
      }
    }
    return importedCount;
  },

  importTemplateFiles: async (files) => {
    const projectId = get().activeProjectId;
    if (!projectId || files.length === 0) return 0;

    const supportedFiles = files.filter(
      (file) =>
        /\.(md|markdown|txt)$/i.test(file.name) ||
        file.type.startsWith('text/')
    );
    if (supportedFiles.length === 0) {
      set({
        statusMessage: 'Поддерживаются только текстовые файлы шаблонов (.md, .markdown, .txt).',
      });
      return 0;
    }

    const createdTemplates: ReportTemplate[] = [];
    for (const file of supportedFiles) {
      try {
        const content = await file.text();
        const baseName =
          file.name.replace(/\.(md|markdown|txt)$/i, '').trim().slice(0, 64) ||
          'Импортированный шаблон';
        const now = new Date().toISOString();
        const template: ReportTemplate = {
          id: createReportId('rtpl'),
          projectId,
          name: baseName,
          description: `Импортирован из файла ${file.name}`,
          content,
          isBuiltIn: false,
          createdAt: now,
          updatedAt: now,
        };
        await reportRepository.createTemplate(template);
        createdTemplates.push(template);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не удалось импортировать шаблон.';
        set({ statusMessage: msg });
      }
    }

    if (createdTemplates.length > 0) {
      set((prev) => ({
        templates: [
          ...prev.templates.filter((t) => t.isBuiltIn),
          ...createdTemplates.reverse(),
          ...prev.templates.filter((t) => !t.isBuiltIn),
        ],
        statusMessage: null,
      }));
    }
    return createdTemplates.length;
  },

  requestJumpToHeading: (docId, lineNumber, headingId) => {
    const requestId = jumpSeq++;
    set({
      pendingJump: { docId, lineNumber, headingId, requestId },
    });
  },

  clearPendingJump: (requestId) => {
    set((prev) =>
      prev.pendingJump?.requestId === requestId ? { pendingJump: null } : prev
    );
  },

  requestInsertSnippet: (docId, text, cursorOffset) => {
    const requestId = insertSeq++;
    set({
      pendingInsert: { docId, text, cursorOffset, requestId },
    });
  },

  clearPendingInsert: (requestId) => {
    set((prev) =>
      prev.pendingInsert?.requestId === requestId ? { pendingInsert: null } : prev
    );
  },

  clearStatusMessage: () => {
    set({ statusMessage: null });
  },
}));
