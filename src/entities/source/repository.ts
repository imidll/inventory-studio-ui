import type { Project } from '@/entities/project/types';
import { createDemoProjectSourcesSeed } from '@/entities/source/demoSeed';
import type {
  SourceDataset,
  SourceDatasetRow,
  SourceFile,
  SourceFolder,
  SourceProjectSnapshot,
  StoredProjectSourcesUiState,
} from '@/entities/source/types';

const DB_NAME = 'inventory-studio-sources';
const DB_VERSION = 1;

const STORE_FOLDERS = 'folders';
const STORE_FILES = 'files';
const STORE_DATASETS = 'datasets';
const STORE_DATASET_ROWS = 'datasetRows';
const STORE_SEEDED_PROJECTS = 'seededProjects';

const UI_STATE_STORAGE_KEY = 'inventory-studio:sources-ui:v1';

interface StoredDatasetRowsRecord {
  datasetId: string;
  projectId: string;
  rows: SourceDatasetRow[];
}

interface StoredSeedFlagRecord {
  projectId: string;
  seededAt: string;
}

export interface SaveImportedSourcesInput {
  projectId: string;
  files: SourceFile[];
  datasets: SourceDataset[];
  rowsByDatasetId: Record<string, SourceDatasetRow[]>;
}

export interface DeleteFolderResult {
  deletedFolderIds: string[];
  deletedFileIds: string[];
  deletedDatasetIds: string[];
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

function openSourcesDb(): Promise<IDBDatabase> {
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

      if (!db.objectStoreNames.contains(STORE_FILES)) {
        const store = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_DATASETS)) {
        const store = db.createObjectStore(STORE_DATASETS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_DATASET_ROWS)) {
        db.createObjectStore(STORE_DATASET_ROWS, { keyPath: 'datasetId' });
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
      reject(request.error ?? new Error('Не удалось открыть базу источников IndexedDB.'));
    };
  });

  return dbPromise;
}

async function getByProject<T>(storeName: string, projectId: string): Promise<T[]> {
  const db = await openSourcesDb();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const index = store.index('byProject');
  const result = await requestToPromise(index.getAll(projectId));
  await transactionDone(tx);
  return result as T[];
}

function readAllUiStates(): Record<string, StoredProjectSourcesUiState> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, StoredProjectSourcesUiState>;
  } catch {
    return {};
  }
}

function writeAllUiStates(states: Record<string, StoredProjectSourcesUiState>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(states));
  } catch {
    // Ignore storage quota errors for ephemeral tab state
  }
}

export const sourceRepository = {
  async ensureDemoProjectSeeded(project: Project): Promise<void> {
    if (!project.isDemo || project.metrics.sourcesCount <= 0) return;

    const db = await openSourcesDb();
    const checkTx = db.transaction([STORE_SEEDED_PROJECTS, STORE_FILES], 'readonly');
    const flag = (await requestToPromise(
      checkTx.objectStore(STORE_SEEDED_PROJECTS).get(project.id)
    )) as StoredSeedFlagRecord | undefined;
    const existingFiles = (await requestToPromise(
      checkTx.objectStore(STORE_FILES).index('byProject').getAll(project.id)
    )) as SourceFile[];
    await transactionDone(checkTx);

    if (flag || existingFiles.length > 0) {
      return;
    }

    const seed = createDemoProjectSourcesSeed(project.id, project.updatedAt || project.createdAt);
    if (!seed) return;

    const writeTx = db.transaction(
      [STORE_FOLDERS, STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS, STORE_SEEDED_PROJECTS],
      'readwrite'
    );

    const foldersStore = writeTx.objectStore(STORE_FOLDERS);
    const filesStore = writeTx.objectStore(STORE_FILES);
    const datasetsStore = writeTx.objectStore(STORE_DATASETS);
    const rowsStore = writeTx.objectStore(STORE_DATASET_ROWS);
    const seededStore = writeTx.objectStore(STORE_SEEDED_PROJECTS);

    for (const folder of seed.folders) {
      foldersStore.put(folder);
    }
    for (const file of seed.files) {
      filesStore.put(file);
    }
    for (const dataset of seed.datasets) {
      datasetsStore.put(dataset);
      rowsStore.put({
        datasetId: dataset.id,
        projectId: project.id,
        rows: seed.rowsByDatasetId[dataset.id] ?? [],
      } satisfies StoredDatasetRowsRecord);
    }
    seededStore.put({
      projectId: project.id,
      seededAt: new Date().toISOString(),
    } satisfies StoredSeedFlagRecord);

    await transactionDone(writeTx);
  },

  async loadProjectSources(project: Project): Promise<SourceProjectSnapshot> {
    await this.ensureDemoProjectSeeded(project);

    const [folders, files, datasets] = await Promise.all([
      getByProject<SourceFolder>(STORE_FOLDERS, project.id),
      getByProject<SourceFile>(STORE_FILES, project.id),
      getByProject<SourceDataset>(STORE_DATASETS, project.id),
    ]);

    folders.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    files.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    datasets.sort((a, b) => a.sheetIndex - b.sheetIndex);

    return { folders, files, datasets };
  },

  async getDatasetRows(datasetId: string): Promise<SourceDatasetRow[]> {
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_DATASET_ROWS, 'readonly');
    const record = (await requestToPromise(
      tx.objectStore(STORE_DATASET_ROWS).get(datasetId)
    )) as StoredDatasetRowsRecord | undefined;
    await transactionDone(tx);
    return record?.rows ?? [];
  },

  async saveDatasetEdits(dataset: SourceDataset, rows: SourceDatasetRow[]): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction([STORE_DATASETS, STORE_DATASET_ROWS], 'readwrite');
    tx.objectStore(STORE_DATASETS).put(dataset);
    tx.objectStore(STORE_DATASET_ROWS).put({
      datasetId: dataset.id,
      projectId: dataset.projectId,
      rows,
    } satisfies StoredDatasetRowsRecord);
    await transactionDone(tx);
  },

  async saveImportedSources(input: SaveImportedSourcesInput): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction(
      [STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS, STORE_SEEDED_PROJECTS],
      'readwrite'
    );

    const filesStore = tx.objectStore(STORE_FILES);
    const datasetsStore = tx.objectStore(STORE_DATASETS);
    const rowsStore = tx.objectStore(STORE_DATASET_ROWS);

    for (const file of input.files) {
      filesStore.put(file);
    }
    for (const dataset of input.datasets) {
      datasetsStore.put(dataset);
      rowsStore.put({
        datasetId: dataset.id,
        projectId: input.projectId,
        rows: input.rowsByDatasetId[dataset.id] ?? [],
      } satisfies StoredDatasetRowsRecord);
    }

    tx.objectStore(STORE_SEEDED_PROJECTS).put({
      projectId: input.projectId,
      seededAt: new Date().toISOString(),
    } satisfies StoredSeedFlagRecord);

    await transactionDone(tx);
  },

  async createFolder(folder: SourceFolder): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    tx.objectStore(STORE_FOLDERS).put(folder);
    await transactionDone(tx);
  },

  async renameFolder(folderId: string, name: string): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    const current = (await requestToPromise(store.get(folderId))) as SourceFolder | undefined;
    if (current) {
      store.put({
        ...current,
        name: name.trim(),
        updatedAt: new Date().toISOString(),
      });
    }
    await transactionDone(tx);
  },

  async moveFolder(folderId: string, targetParentId: string | null): Promise<void> {
    if (folderId === targetParentId) return;
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    const current = (await requestToPromise(store.get(folderId))) as SourceFolder | undefined;
    if (!current) {
      await transactionDone(tx);
      return;
    }

    const projectFolders = (await requestToPromise(
      store.index('byProject').getAll(current.projectId)
    )) as SourceFolder[];
    const parentById = new Map(projectFolders.map((f) => [f.id, f.parentId]));

    // Guard against moving a folder into its own descendant
    let cursor = targetParentId;
    while (cursor) {
      if (cursor === folderId) {
        await transactionDone(tx);
        return;
      }
      cursor = parentById.get(cursor) ?? null;
    }

    store.put({
      ...current,
      parentId: targetParentId,
      updatedAt: new Date().toISOString(),
    });
    await transactionDone(tx);
  },

  async renameFile(fileId: string, name: string): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    const current = (await requestToPromise(store.get(fileId))) as SourceFile | undefined;
    if (current) {
      store.put({
        ...current,
        name: name.trim(),
      });
    }
    await transactionDone(tx);
  },

  async moveFile(fileId: string, targetFolderId: string | null): Promise<void> {
    const db = await openSourcesDb();
    const tx = db.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    const current = (await requestToPromise(store.get(fileId))) as SourceFile | undefined;
    if (current) {
      store.put({
        ...current,
        folderId: targetFolderId,
      });
    }
    await transactionDone(tx);
  },

  async deleteFile(fileId: string): Promise<string[]> {
    const db = await openSourcesDb();
    const tx = db.transaction([STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS], 'readwrite');
    const filesStore = tx.objectStore(STORE_FILES);
    const datasetsStore = tx.objectStore(STORE_DATASETS);
    const rowsStore = tx.objectStore(STORE_DATASET_ROWS);

    const file = (await requestToPromise(filesStore.get(fileId))) as SourceFile | undefined;
    const deletedDatasetIds: string[] = [];

    if (file) {
      const projectDatasets = (await requestToPromise(
        datasetsStore.index('byProject').getAll(file.projectId)
      )) as SourceDataset[];

      for (const ds of projectDatasets) {
        if (ds.fileId === fileId) {
          deletedDatasetIds.push(ds.id);
          datasetsStore.delete(ds.id);
          rowsStore.delete(ds.id);
        }
      }
      filesStore.delete(fileId);
    }

    await transactionDone(tx);
    return deletedDatasetIds;
  },

  async deleteDataset(datasetId: string): Promise<{ deleted: boolean; fileId: string | null }> {
    const db = await openSourcesDb();
    const tx = db.transaction([STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS], 'readwrite');
    const filesStore = tx.objectStore(STORE_FILES);
    const datasetsStore = tx.objectStore(STORE_DATASETS);
    const rowsStore = tx.objectStore(STORE_DATASET_ROWS);

    const dataset = (await requestToPromise(datasetsStore.get(datasetId))) as
      | SourceDataset
      | undefined;
    if (!dataset) {
      await transactionDone(tx);
      return { deleted: false, fileId: null };
    }

    const parentFile = (await requestToPromise(filesStore.get(dataset.fileId))) as
      | SourceFile
      | undefined;
    if (parentFile) {
      filesStore.put({
        ...parentFile,
        sheetIds: parentFile.sheetIds.filter((id) => id !== datasetId),
      });
    }

    datasetsStore.delete(datasetId);
    rowsStore.delete(datasetId);

    await transactionDone(tx);
    return { deleted: true, fileId: dataset.fileId };
  },

  async deleteFolder(folderId: string): Promise<DeleteFolderResult> {
    const db = await openSourcesDb();
    const tx = db.transaction(
      [STORE_FOLDERS, STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS],
      'readwrite'
    );

    const foldersStore = tx.objectStore(STORE_FOLDERS);
    const filesStore = tx.objectStore(STORE_FILES);
    const datasetsStore = tx.objectStore(STORE_DATASETS);
    const rowsStore = tx.objectStore(STORE_DATASET_ROWS);

    const rootFolder = (await requestToPromise(foldersStore.get(folderId))) as
      | SourceFolder
      | undefined;
    if (!rootFolder) {
      await transactionDone(tx);
      return { deletedFolderIds: [], deletedFileIds: [], deletedDatasetIds: [] };
    }

    const [projectFolders, projectFiles, projectDatasets] = (await Promise.all([
      requestToPromise(foldersStore.index('byProject').getAll(rootFolder.projectId)),
      requestToPromise(filesStore.index('byProject').getAll(rootFolder.projectId)),
      requestToPromise(datasetsStore.index('byProject').getAll(rootFolder.projectId)),
    ])) as [SourceFolder[], SourceFile[], SourceDataset[]];

    const folderIdsToDelete = new Set<string>([folderId]);
    let added = true;
    while (added) {
      added = false;
      for (const folder of projectFolders) {
        if (folder.parentId && folderIdsToDelete.has(folder.parentId) && !folderIdsToDelete.has(folder.id)) {
          folderIdsToDelete.add(folder.id);
          added = true;
        }
      }
    }

    const deletedFileIds: string[] = [];
    const fileIdSet = new Set<string>();
    for (const file of projectFiles) {
      if (file.folderId && folderIdsToDelete.has(file.folderId)) {
        deletedFileIds.push(file.id);
        fileIdSet.add(file.id);
        filesStore.delete(file.id);
      }
    }

    const deletedDatasetIds: string[] = [];
    for (const ds of projectDatasets) {
      if (fileIdSet.has(ds.fileId)) {
        deletedDatasetIds.push(ds.id);
        datasetsStore.delete(ds.id);
        rowsStore.delete(ds.id);
      }
    }

    for (const id of folderIdsToDelete) {
      foldersStore.delete(id);
    }

    await transactionDone(tx);
    return {
      deletedFolderIds: Array.from(folderIdsToDelete),
      deletedFileIds,
      deletedDatasetIds,
    };
  },

  async deleteProjectData(projectId: string): Promise<void> {
    try {
      const db = await openSourcesDb();
      const tx = db.transaction(
        [STORE_FOLDERS, STORE_FILES, STORE_DATASETS, STORE_DATASET_ROWS, STORE_SEEDED_PROJECTS],
        'readwrite'
      );

      const foldersStore = tx.objectStore(STORE_FOLDERS);
      const filesStore = tx.objectStore(STORE_FILES);
      const datasetsStore = tx.objectStore(STORE_DATASETS);
      const rowsStore = tx.objectStore(STORE_DATASET_ROWS);

      const [folders, files, datasets] = (await Promise.all([
        requestToPromise(foldersStore.index('byProject').getAll(projectId)),
        requestToPromise(filesStore.index('byProject').getAll(projectId)),
        requestToPromise(datasetsStore.index('byProject').getAll(projectId)),
      ])) as [SourceFolder[], SourceFile[], SourceDataset[]];

      for (const f of folders) foldersStore.delete(f.id);
      for (const file of files) filesStore.delete(file.id);
      for (const ds of datasets) {
        datasetsStore.delete(ds.id);
        rowsStore.delete(ds.id);
      }
      tx.objectStore(STORE_SEEDED_PROJECTS).delete(projectId);

      await transactionDone(tx);
    } catch {
      // Ignore cleanup failures if IndexedDB is unavailable
    }

    const allUi = readAllUiStates();
    if (allUi[projectId]) {
      delete allUi[projectId];
      writeAllUiStates(allUi);
    }
  },

  loadProjectUiState(projectId: string): StoredProjectSourcesUiState {
    const all = readAllUiStates();
    const raw = all[projectId];
    if (!raw) {
      return {
        openTabs: [],
        activeTabId: null,
        editorGroups: undefined,
        activeGroupId: null,
        expandedFolderIds: {},
        expandedFileIds: {},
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
      expandedFileIds:
        raw.expandedFileIds && typeof raw.expandedFileIds === 'object'
          ? raw.expandedFileIds
          : {},
    };
  },

  saveProjectUiState(projectId: string, state: StoredProjectSourcesUiState): void {
    const all = readAllUiStates();
    all[projectId] = state;
    writeAllUiStates(all);
  },
};
