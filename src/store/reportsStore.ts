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
  type ReportFolder,
  type ReportsSelection,
  type ReportsViewMode,
  type ReportTemplate,
} from '@/entities/report/types';

type ReportsInlineAction =
  | { mode: 'create-folder'; parentId: string | null; requestId: number }
  | { mode: 'create-doc'; parentId: string | null; requestId: number }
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

  openDocumentTab: (docId: string) => void;
  selectTab: (docId: string) => void;
  closeTab: (docId: string) => void;
  closeOtherTabs: (docId: string) => void;
  discardDocumentDraft: (docId: string) => void;

  setSelection: (selection: ReportsSelection) => void;
  toggleFolderExpanded: (folderId: string) => void;
  setFolderExpanded: (folderId: string, expanded: boolean) => void;
  setViewMode: (mode: ReportsViewMode) => void;

  startInlineCreateFolder: (parentId: string | null) => void;
  startInlineCreateDocument: (parentId: string | null) => void;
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

  requestJumpToHeading: (docId: string, lineNumber: number, headingId?: string) => void;
  clearPendingJump: (requestId: number) => void;
  requestInsertSnippet: (docId: string, text: string, cursorOffset?: number) => void;
  clearPendingInsert: (requestId: number) => void;
  clearStatusMessage: () => void;
}

function persistUiSnapshot(state: ReportsState): void {
  if (!state.activeProjectId) return;
  const projectId = state.activeProjectId;
  const payload = {
    openTabs: state.openTabs,
    activeTabId: state.activeTabId,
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

      const validTabs = uiState.openTabs
        .filter((t) => docMap.has(t.docId))
        .map((t) => {
          const doc = docMap.get(t.docId)!;
          return {
            docId: doc.id,
            projectId: doc.projectId,
            title: doc.name,
          };
        });

      const resolvedActiveTabId =
        uiState.activeTabId && validTabs.some((t) => t.docId === uiState.activeTabId)
          ? uiState.activeTabId
          : validTabs[0]?.docId ?? null;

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
        openTabs: validTabs,
        activeTabId: resolvedActiveTabId,
        expandedFolderIds,
        viewMode: uiState.viewMode,
        selection: resolvedActiveTabId
          ? { type: 'document', docId: resolvedActiveTabId }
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

  openDocumentTab: (docId) => {
    const state = get();
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return;

    const alreadyOpen = state.openTabs.some((t) => t.docId === docId);
    const nextTabs: OpenReportTab[] = alreadyOpen
      ? state.openTabs.map((t) => (t.docId === docId ? { ...t, title: doc.name } : t))
      : [
          ...state.openTabs,
          {
            docId: doc.id,
            projectId: doc.projectId,
            title: doc.name,
          },
        ];

    set((prev) => ({
      openTabs: nextTabs,
      activeTabId: doc.id,
      selection: { type: 'document', docId: doc.id },
      draftContentByDocId:
        doc.id in prev.draftContentByDocId
          ? prev.draftContentByDocId
          : { ...prev.draftContentByDocId, [doc.id]: doc.content },
    }));
    persistUiSnapshot(get());
  },

  selectTab: (docId) => {
    const exists = get().documents.some((d) => d.id === docId);
    set((prev) => ({
      activeTabId: docId,
      selection: exists ? { type: 'document', docId } : prev.selection,
    }));
    persistUiSnapshot(get());
  },

  closeTab: (docId) => {
    const state = get();
    const idx = state.openTabs.findIndex((t) => t.docId === docId);
    if (idx < 0) return;

    const nextTabs = state.openTabs.filter((t) => t.docId !== docId);
    let nextActiveTabId = state.activeTabId;
    if (state.activeTabId === docId) {
      const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
      nextActiveTabId = fallback ? fallback.docId : null;
    }

    const nextSelection: ReportsSelection =
      nextActiveTabId && state.documents.some((d) => d.id === nextActiveTabId)
        ? { type: 'document', docId: nextActiveTabId }
        : state.selection.type === 'document' && state.selection.docId === docId
          ? { type: 'none' }
          : state.selection;

    set({
      openTabs: nextTabs,
      activeTabId: nextActiveTabId,
      selection: nextSelection,
    });
    persistUiSnapshot(get());
  },

  closeOtherTabs: (docId) => {
    const state = get();
    const keepIds = new Set<string>([docId]);
    for (const tab of state.openTabs) {
      if (state.dirtyDocIds[tab.docId]) {
        keepIds.add(tab.docId);
      }
    }
    const nextTabs = state.openTabs.filter((t) => keepIds.has(t.docId));
    set({
      openTabs: nextTabs,
      activeTabId: docId,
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
    set({ viewMode: mode });
    persistUiSnapshot(get());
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

  startInlineCreateDocument: (parentId) => {
    const requestId = inlineActionSeq++;
    set((prev) => ({
      expandedFolderIds: parentId
        ? { ...prev.expandedFolderIds, [parentId]: true }
        : prev.expandedFolderIds,
      inlineAction: { mode: 'create-doc', parentId, requestId },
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
        const nextTabs = prev.openTabs.filter((t) => !deletedDocSet.has(t.docId));

        let nextActiveTabId = prev.activeTabId;
        if (nextActiveTabId && deletedDocSet.has(nextActiveTabId)) {
          nextActiveTabId = nextTabs[0]?.docId ?? null;
        }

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
          nextSelection = nextActiveTabId
            ? { type: 'document', docId: nextActiveTabId }
            : { type: 'none' };
        }

        return {
          folders: nextFolders,
          documents: nextDocs,
          openTabs: nextTabs,
          activeTabId: nextActiveTabId,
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
      set((prev) => ({
        documents: prev.documents
          .map((d) => (d.id === docId ? updated : d))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        openTabs: prev.openTabs.map((t) =>
          t.docId === docId ? { ...t, title: updated.name } : t
        ),
      }));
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
        const nextTabs = prev.openTabs.filter((t) => t.docId !== docId);
        let nextActiveTabId = prev.activeTabId;
        if (nextActiveTabId === docId) {
          nextActiveTabId = nextTabs[0]?.docId ?? null;
        }
        const nextDrafts = { ...prev.draftContentByDocId };
        const nextDirty = { ...prev.dirtyDocIds };
        delete nextDrafts[docId];
        delete nextDirty[docId];

        const nextSelection: ReportsSelection =
          prev.selection.type === 'document' && prev.selection.docId === docId
            ? nextActiveTabId
              ? { type: 'document', docId: nextActiveTabId }
              : { type: 'none' }
            : prev.selection;

        return {
          documents: nextDocs,
          openTabs: nextTabs,
          activeTabId: nextActiveTabId,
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
          ...BUILT_IN_REPORT_TEMPLATES,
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
    const target = get().templates.find((t) => t.id === templateId);
    if (!target || target.isBuiltIn) return;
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
