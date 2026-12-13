import type { Project } from '@/entities/project/types';
import {
  BUILT_IN_REPORT_TEMPLATES,
  createReportId,
  type ReportDocument,
  type ReportFolder,
  type ReportTemplate,
  type StoredProjectReportsUiState,
} from '@/entities/report/types';

const DB_NAME = 'inventory-studio-reports';
const DB_VERSION = 1;

const STORE_FOLDERS = 'folders';
const STORE_DOCUMENTS = 'documents';
const STORE_TEMPLATES = 'templates';
const STORE_SEEDED_PROJECTS = 'seededProjects';

const UI_STATE_STORAGE_KEY = 'inventory-studio:reports-ui:v1';
const DISMISSED_TEMPLATES_STORAGE_KEY = 'inventory-studio:reports-dismissed-templates:v1';

interface StoredSeedFlagRecord {
  projectId: string;
  seededAt: string;
}

export interface ReportProjectSnapshot {
  folders: ReportFolder[];
  documents: ReportDocument[];
  templates: ReportTemplate[];
}

export interface DeleteReportFolderResult {
  deletedFolderIds: string[];
  deletedDocIds: string[];
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ошибка IndexedDB'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка транзакции IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция IndexedDB прервана'));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openReportsDb(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB недоступен в текущей среде.'));
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        const store = db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
        const store = db.createObjectStore(STORE_DOCUMENTS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
        const store = db.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SEEDED_PROJECTS)) {
        db.createObjectStore(STORE_SEEDED_PROJECTS, { keyPath: 'projectId' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Не удалось открыть базу отчётов IndexedDB.'));
    };
  });

  return dbPromise;
}

async function getByProject<T>(storeName: string, projectId: string): Promise<T[]> {
  const db = await openReportsDb();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index('byProject');
  const result = await requestToPromise(index.getAll(projectId));
  await transactionDone(tx);
  return result as T[];
}

function readAllUiStates(): Record<string, StoredProjectReportsUiState> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, StoredProjectReportsUiState>;
  } catch {
    return {};
  }
}

function writeAllUiStates(states: Record<string, StoredProjectReportsUiState>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(states));
  } catch {
    // Ignore storage quota errors for ephemeral tab state
  }
}

function readAllDismissedBuiltInTemplates(): Record<string, string[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(DISMISSED_TEMPLATES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, string[]>;
  } catch {
    return {};
  }
}

function writeAllDismissedBuiltInTemplates(data: Record<string, string[]>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DISMISSED_TEMPLATES_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function createDemoStarterDocument(project: Project): ReportDocument {
  const now = new Date().toISOString();
  return {
    id: createReportId('rep'),
    projectId: project.id,
    folderId: null,
    name: 'Обзор_источников.md',
    content: `# Справка по проекту «{{project.name}}»

Дата формирования: {{report.date}}  
Время формирования: {{report.datetime}}

## 1. Состав загруженных источников

| Показатель | Значение |
| --- | --- |
| Импортированных файлов | {{sources.files_count}} |
| Наборов данных / листов | {{sources.datasets_count}} |
| Всего строк данных | {{sources.rows_count}} |

## 2. Назначение документа

Этот документ создан как рабочая заметка в разделе «Отчёты». Вы можете редактировать текст в формате **Markdown**, вставлять переменные через \`{{\` и просматривать итоговый документ в реальном времени.

> Совет: нажмите \`Ctrl+Space\` в редакторе, чтобы открыть список переменных и заготовок блоков.
`,
    sender: '',
    recipient: '',
    createdAt: now,
    updatedAt: now,
  };
}

export const reportRepository = {
  async ensureDemoProjectSeeded(project: Project): Promise<void> {
    if (!project.isDemo) return;

    const db = await openReportsDb();
    const checkTx = db.transaction([STORE_SEEDED_PROJECTS, STORE_DOCUMENTS], 'readonly');
    const flag = (await requestToPromise(
      checkTx.objectStore(STORE_SEEDED_PROJECTS).get(project.id)
    )) as StoredSeedFlagRecord | undefined;
    const existingDocs = (await requestToPromise(
      checkTx.objectStore(STORE_DOCUMENTS).index('byProject').getAll(project.id)
    )) as ReportDocument[];
    await transactionDone(checkTx);

    if (flag || existingDocs.length > 0) return;

    const starterDoc = createDemoStarterDocument(project);
    const writeTx = db.transaction([STORE_DOCUMENTS, STORE_SEEDED_PROJECTS], 'readwrite');
    writeTx.objectStore(STORE_DOCUMENTS).put(starterDoc);
    writeTx.objectStore(STORE_SEEDED_PROJECTS).put({
      projectId: project.id,
      seededAt: new Date().toISOString(),
    });
    await transactionDone(writeTx);

    const currentUi = this.loadProjectUiState(project.id);
    if (currentUi.openTabs.length === 0) {
      this.saveProjectUiState(project.id, {
        ...currentUi,
        openTabs: [{ docId: starterDoc.id, projectId: project.id, title: starterDoc.name }],
        activeTabId: starterDoc.id,
      });
    }
  },

  async loadProjectReports(project: Project): Promise<ReportProjectSnapshot> {
    await this.ensureDemoProjectSeeded(project);

    const [folders, documents, customTemplates] = await Promise.all([
      getByProject<ReportFolder>(STORE_FOLDERS, project.id),
      getByProject<ReportDocument>(STORE_DOCUMENTS, project.id),
      getByProject<ReportTemplate>(STORE_TEMPLATES, project.id),
    ]);

    const dismissedSet = new Set(readAllDismissedBuiltInTemplates()[project.id] ?? []);

    return {
      folders: folders.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      documents: documents.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      templates: [
        ...BUILT_IN_REPORT_TEMPLATES.filter((t) => !dismissedSet.has(t.id)),
        ...customTemplates.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      ],
    };
  },

  loadProjectUiState(projectId: string): StoredProjectReportsUiState {
    const all = readAllUiStates();
    const raw = all[projectId];
    if (!raw) {
      return {
        openTabs: [],
        activeTabId: null,
        editorGroups: undefined,
        activeGroupId: null,
        expandedFolderIds: {},
        viewMode: 'split',
      };
    }
    return {
      openTabs: Array.isArray(raw.openTabs) ? raw.openTabs : [],
      activeTabId: typeof raw.activeTabId === 'string' ? raw.activeTabId : null,
      editorGroups: Array.isArray(raw.editorGroups) ? raw.editorGroups : undefined,
      activeGroupId: typeof raw.activeGroupId === 'string' ? raw.activeGroupId : null,
      expandedFolderIds:
        raw.expandedFolderIds && typeof raw.expandedFolderIds === 'object'
          ? raw.expandedFolderIds
          : {},
      viewMode:
        raw.viewMode === 'split' || raw.viewMode === 'editor' || raw.viewMode === 'preview'
          ? raw.viewMode
          : 'split',
    };
  },

  saveProjectUiState(projectId: string, state: StoredProjectReportsUiState): void {
    const all = readAllUiStates();
    all[projectId] = state;
    writeAllUiStates(all);
  },

  async createFolder(folder: ReportFolder): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    tx.objectStore(STORE_FOLDERS).put(folder);
    await transactionDone(tx);
  },

  async renameFolder(folderId: string, name: string): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    const existing = (await requestToPromise(store.get(folderId))) as ReportFolder | undefined;
    if (existing) {
      store.put({
        ...existing,
        name,
        updatedAt: new Date().toISOString(),
      });
    }
    await transactionDone(tx);
  },

  async moveFolder(folderId: string, targetParentId: string | null): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    const existing = (await requestToPromise(store.get(folderId))) as ReportFolder | undefined;
    if (existing) {
      store.put({
        ...existing,
        parentId: targetParentId,
        updatedAt: new Date().toISOString(),
      });
    }
    await transactionDone(tx);
  },

  async deleteFolder(folderId: string): Promise<DeleteReportFolderResult> {
    const db = await openReportsDb();
    const readTx = db.transaction([STORE_FOLDERS, STORE_DOCUMENTS], 'readonly');
    const target = (await requestToPromise(
      readTx.objectStore(STORE_FOLDERS).get(folderId)
    )) as ReportFolder | undefined;

    if (!target) {
      await transactionDone(readTx);
      return { deletedFolderIds: [], deletedDocIds: [] };
    }

    const projectFolders = (await requestToPromise(
      readTx.objectStore(STORE_FOLDERS).index('byProject').getAll(target.projectId)
    )) as ReportFolder[];
    const projectDocs = (await requestToPromise(
      readTx.objectStore(STORE_DOCUMENTS).index('byProject').getAll(target.projectId)
    )) as ReportDocument[];
    await transactionDone(readTx);

    const folderSet = new Set<string>([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const f of projectFolders) {
        if (f.parentId && folderSet.has(f.parentId) && !folderSet.has(f.id)) {
          folderSet.add(f.id);
          added = true;
        }
      }
    }

    const docIds = projectDocs
      .filter((d) => d.folderId !== null && folderSet.has(d.folderId))
      .map((d) => d.id);
    const folderIds = Array.from(folderSet);

    const delTx = db.transaction([STORE_FOLDERS, STORE_DOCUMENTS], 'readwrite');
    const fStore = delTx.objectStore(STORE_FOLDERS);
    const dStore = delTx.objectStore(STORE_DOCUMENTS);
    for (const id of folderIds) fStore.delete(id);
    for (const id of docIds) dStore.delete(id);
    await transactionDone(delTx);

    return {
      deletedFolderIds: folderIds,
      deletedDocIds: docIds,
    };
  },

  async createDocument(doc: ReportDocument): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
    tx.objectStore(STORE_DOCUMENTS).put(doc);
    await transactionDone(tx);
  },

  async saveDocument(doc: ReportDocument): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
    tx.objectStore(STORE_DOCUMENTS).put(doc);
    await transactionDone(tx);
  },

  async moveDocument(docId: string, targetFolderId: string | null): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
    const store = tx.objectStore(STORE_DOCUMENTS);
    const existing = (await requestToPromise(store.get(docId))) as ReportDocument | undefined;
    if (existing) {
      store.put({
        ...existing,
        folderId: targetFolderId,
        updatedAt: new Date().toISOString(),
      });
    }
    await transactionDone(tx);
  },

  async deleteDocument(docId: string): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
    tx.objectStore(STORE_DOCUMENTS).delete(docId);
    await transactionDone(tx);
  },

  async createTemplate(template: ReportTemplate): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
    tx.objectStore(STORE_TEMPLATES).put(template);
    await transactionDone(tx);
  },

  async deleteTemplate(templateId: string): Promise<void> {
    const db = await openReportsDb();
    const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
    tx.objectStore(STORE_TEMPLATES).delete(templateId);
    await transactionDone(tx);
  },

  dismissBuiltInTemplate(projectId: string, templateId: string): void {
    const all = readAllDismissedBuiltInTemplates();
    const current = new Set(all[projectId] ?? []);
    current.add(templateId);
    all[projectId] = Array.from(current);
    writeAllDismissedBuiltInTemplates(all);
  },

  async deleteProjectData(projectId: string): Promise<void> {
    const allUi = readAllUiStates();
    if (projectId in allUi) {
      delete allUi[projectId];
      writeAllUiStates(allUi);
    }

    const allDismissed = readAllDismissedBuiltInTemplates();
    if (projectId in allDismissed) {
      delete allDismissed[projectId];
      writeAllDismissedBuiltInTemplates(allDismissed);
    }

    const db = await openReportsDb();
    const readTx = db.transaction([STORE_FOLDERS, STORE_DOCUMENTS, STORE_TEMPLATES], 'readonly');
    const folders = (await requestToPromise(
      readTx.objectStore(STORE_FOLDERS).index('byProject').getAll(projectId)
    )) as ReportFolder[];
    const docs = (await requestToPromise(
      readTx.objectStore(STORE_DOCUMENTS).index('byProject').getAll(projectId)
    )) as ReportDocument[];
    const templates = (await requestToPromise(
      readTx.objectStore(STORE_TEMPLATES).index('byProject').getAll(projectId)
    )) as ReportTemplate[];
    await transactionDone(readTx);

    const delTx = db.transaction(
      [STORE_FOLDERS, STORE_DOCUMENTS, STORE_TEMPLATES, STORE_SEEDED_PROJECTS],
      'readwrite'
    );
    const fStore = delTx.objectStore(STORE_FOLDERS);
    const dStore = delTx.objectStore(STORE_DOCUMENTS);
    const tStore = delTx.objectStore(STORE_TEMPLATES);
    for (const f of folders) fStore.delete(f.id);
    for (const d of docs) dStore.delete(d.id);
    for (const t of templates) tStore.delete(t.id);
    delTx.objectStore(STORE_SEEDED_PROJECTS).delete(projectId);
    await transactionDone(delTx);
  },
};
