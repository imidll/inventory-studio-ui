import type { Project } from '@/entities/project/types';
import { createDemoProjectAuditSeed } from '@/entities/audit/demoSeed';
import type {
  AuditFinding,
  AuditFolder,
  AuditResultRow,
  AuditRunRecord,
  AuditScript,
  StoredProjectAuditUiState,
} from '@/entities/audit/types';

const DB_NAME = 'inventory-studio-audit';
const DB_VERSION = 1;

const STORE_FOLDERS = 'folders';
const STORE_SCRIPTS = 'scripts';
const STORE_RUNS = 'runs';
const STORE_RESULTS = 'results';
const STORE_FINDINGS = 'findings';
const STORE_SEEDED_PROJECTS = 'seededProjects';

const UI_STATE_STORAGE_KEY = 'inventory-studio:audit-ui:v1';

interface StoredSeedFlagRecord {
  projectId: string;
  seededAt: string;
}

export interface AuditProjectSnapshot {
  folders: AuditFolder[];
  scripts: AuditScript[];
  runs: AuditRunRecord[];
  results: AuditResultRow[];
  findings: AuditFinding[];
}

export interface DeleteAuditFolderResult {
  deletedFolderIds: string[];
  deletedScriptIds: string[];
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

function openAuditDb(): Promise<IDBDatabase> {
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

      if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
        const store = db.createObjectStore(STORE_SCRIPTS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_RUNS)) {
        const store = db.createObjectStore(STORE_RUNS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_RESULTS)) {
        const store = db.createObjectStore(STORE_RESULTS, { keyPath: 'id' });
        store.createIndex('byProject', 'projectId', { unique: false });
        store.createIndex('byRun', 'runId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_FINDINGS)) {
        const store = db.createObjectStore(STORE_FINDINGS, { keyPath: 'id' });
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
      reject(request.error ?? new Error('Не удалось открыть базу аудита IndexedDB.'));
    };
  });

  return dbPromise;
}

async function getByProject<T>(storeName: string, projectId: string): Promise<T[]> {
  const db = await openAuditDb();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index('byProject');
  const result = await requestToPromise(index.getAll(projectId));
  await transactionDone(tx);
  return result as T[];
}

function readAllUiStates(): Record<string, StoredProjectAuditUiState> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(UI_STATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, StoredProjectAuditUiState>;
  } catch {
    return {};
  }
}

function writeAllUiStates(states: Record<string, StoredProjectAuditUiState>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(states));
  } catch {
    // Ignore storage quota errors for ephemeral tab state
  }
}

export const auditRepository = {
  async ensureDemoProjectSeeded(project: Project): Promise<void> {
    if (!project.isDemo) return;

    const db = await openAuditDb();
    const checkTx = db.transaction([STORE_SEEDED_PROJECTS, STORE_SCRIPTS], 'readonly');
    const flag = (await requestToPromise(
      checkTx.objectStore(STORE_SEEDED_PROJECTS).get(project.id)
    )) as StoredSeedFlagRecord | undefined;
    const existingScripts = (await requestToPromise(
      checkTx.objectStore(STORE_SCRIPTS).index('byProject').getAll(project.id)
    )) as AuditScript[];
    await transactionDone(checkTx);

    if (flag || existingScripts.length > 0) return;

    const payload = createDemoProjectAuditSeed(
      project.id,
      project.updatedAt || project.createdAt
    );
    if (!payload) return;

    const writeTx = db.transaction(
      [STORE_FOLDERS, STORE_SCRIPTS, STORE_SEEDED_PROJECTS],
      'readwrite'
    );
    const foldersStore = writeTx.objectStore(STORE_FOLDERS);
    const scriptsStore = writeTx.objectStore(STORE_SCRIPTS);
    const seededStore = writeTx.objectStore(STORE_SEEDED_PROJECTS);

    for (const folder of payload.folders) {
      foldersStore.put(folder);
    }
    for (const script of payload.scripts) {
      scriptsStore.put(script);
    }
    seededStore.put({
      projectId: project.id,
      seededAt: new Date().toISOString(),
    } satisfies StoredSeedFlagRecord);

    await transactionDone(writeTx);
  },

  async loadProjectSnapshot(projectId: string): Promise<AuditProjectSnapshot> {
    const [folders, scripts, runs, results, findings] = await Promise.all([
      getByProject<AuditFolder>(STORE_FOLDERS, projectId),
      getByProject<AuditScript>(STORE_SCRIPTS, projectId),
      getByProject<AuditRunRecord>(STORE_RUNS, projectId),
      getByProject<AuditResultRow>(STORE_RESULTS, projectId),
      getByProject<AuditFinding>(STORE_FINDINGS, projectId),
    ]);

    return {
      folders: folders.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      scripts: scripts.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      runs: runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      results,
      findings: findings.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  },

  async saveFolder(folder: AuditFolder): Promise<void> {
    const db = await openAuditDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    tx.objectStore(STORE_FOLDERS).put(folder);
    await transactionDone(tx);
  },

  async saveFolders(folders: AuditFolder[]): Promise<void> {
    if (folders.length === 0) return;
    const db = await openAuditDb();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    for (const folder of folders) {
      store.put(folder);
    }
    await transactionDone(tx);
  },

  async saveScript(script: AuditScript): Promise<void> {
    const db = await openAuditDb();
    const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
    tx.objectStore(STORE_SCRIPTS).put(script);
    await transactionDone(tx);
  },

  async saveScripts(scripts: AuditScript[]): Promise<void> {
    if (scripts.length === 0) return;
    const db = await openAuditDb();
    const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
    const store = tx.objectStore(STORE_SCRIPTS);
    for (const script of scripts) {
      store.put(script);
    }
    await transactionDone(tx);
  },

  async deleteScript(scriptId: string): Promise<void> {
    const db = await openAuditDb();
    const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
    tx.objectStore(STORE_SCRIPTS).delete(scriptId);
    await transactionDone(tx);
  },

  async deleteFolderCascade(
    projectId: string,
    folderId: string
  ): Promise<DeleteAuditFolderResult> {
    const [folders, scripts] = await Promise.all([
      getByProject<AuditFolder>(STORE_FOLDERS, projectId),
      getByProject<AuditScript>(STORE_SCRIPTS, projectId),
    ]);

    const folderSet = new Set<string>([folderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of folders) {
        if (folder.parentId && folderSet.has(folder.parentId) && !folderSet.has(folder.id)) {
          folderSet.add(folder.id);
          changed = true;
        }
      }
    }

    const deletedFolderIds = Array.from(folderSet);
    const deletedScriptIds = scripts
      .filter((s) => s.folderId && folderSet.has(s.folderId))
      .map((s) => s.id);

    const db = await openAuditDb();
    const tx = db.transaction([STORE_FOLDERS, STORE_SCRIPTS], 'readwrite');
    const foldersStore = tx.objectStore(STORE_FOLDERS);
    const scriptsStore = tx.objectStore(STORE_SCRIPTS);

    for (const id of deletedFolderIds) {
      foldersStore.delete(id);
    }
    for (const id of deletedScriptIds) {
      scriptsStore.delete(id);
    }

    await transactionDone(tx);
    return { deletedFolderIds, deletedScriptIds };
  },

  async saveRunAndResults(
    projectId: string,
    run: AuditRunRecord,
    results: AuditResultRow[],
    maxRunsToKeep = 30
  ): Promise<{ prunedRunIds: string[] }> {
    const existingRuns = (await getByProject<AuditRunRecord>(STORE_RUNS, projectId)).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
    const allRuns = [run, ...existingRuns.filter((r) => r.id !== run.id)];
    const runsToPrune = allRuns.slice(maxRunsToKeep);
    const prunedRunIds = runsToPrune.map((r) => r.id);

    const existingResults =
      prunedRunIds.length > 0
        ? await getByProject<AuditResultRow>(STORE_RESULTS, projectId)
        : [];
    const prunedSet = new Set(prunedRunIds);

    const db = await openAuditDb();
    const tx = db.transaction([STORE_RUNS, STORE_RESULTS], 'readwrite');
    const runsStore = tx.objectStore(STORE_RUNS);
    const resultsStore = tx.objectStore(STORE_RESULTS);

    runsStore.put(run);
    for (const row of results) {
      resultsStore.put(row);
    }
    for (const oldRunId of prunedRunIds) {
      runsStore.delete(oldRunId);
    }
    for (const row of existingResults) {
      if (prunedSet.has(row.runId)) {
        resultsStore.delete(row.id);
      }
    }

    await transactionDone(tx);
    return { prunedRunIds };
  },

  async saveResults(results: AuditResultRow[]): Promise<void> {
    if (results.length === 0) return;
    const db = await openAuditDb();
    const tx = db.transaction(STORE_RESULTS, 'readwrite');
    const store = tx.objectStore(STORE_RESULTS);
    for (const row of results) {
      store.put(row);
    }
    await transactionDone(tx);
  },

  async saveFinding(finding: AuditFinding): Promise<void> {
    const db = await openAuditDb();
    const tx = db.transaction(STORE_FINDINGS, 'readwrite');
    tx.objectStore(STORE_FINDINGS).put(finding);
    await transactionDone(tx);
  },

  async saveFindings(findings: AuditFinding[]): Promise<void> {
    if (findings.length === 0) return;
    const db = await openAuditDb();
    const tx = db.transaction(STORE_FINDINGS, 'readwrite');
    const store = tx.objectStore(STORE_FINDINGS);
    for (const finding of findings) {
      store.put(finding);
    }
    await transactionDone(tx);
  },

  async deleteFinding(findingId: string): Promise<void> {
    const db = await openAuditDb();
    const tx = db.transaction(STORE_FINDINGS, 'readwrite');
    tx.objectStore(STORE_FINDINGS).delete(findingId);
    await transactionDone(tx);
  },

  async deleteProjectData(projectId: string): Promise<void> {
    const states = readAllUiStates();
    if (projectId in states) {
      delete states[projectId];
      writeAllUiStates(states);
    }

    const db = await openAuditDb();
    const [folders, scripts, runs, results, findings] = await Promise.all([
      getByProject<AuditFolder>(STORE_FOLDERS, projectId),
      getByProject<AuditScript>(STORE_SCRIPTS, projectId),
      getByProject<AuditRunRecord>(STORE_RUNS, projectId),
      getByProject<AuditResultRow>(STORE_RESULTS, projectId),
      getByProject<AuditFinding>(STORE_FINDINGS, projectId),
    ]);

    const tx = db.transaction(
      [
        STORE_FOLDERS,
        STORE_SCRIPTS,
        STORE_RUNS,
        STORE_RESULTS,
        STORE_FINDINGS,
        STORE_SEEDED_PROJECTS,
      ],
      'readwrite'
    );

    for (const item of folders) tx.objectStore(STORE_FOLDERS).delete(item.id);
    for (const item of scripts) tx.objectStore(STORE_SCRIPTS).delete(item.id);
    for (const item of runs) tx.objectStore(STORE_RUNS).delete(item.id);
    for (const item of results) tx.objectStore(STORE_RESULTS).delete(item.id);
    for (const item of findings) tx.objectStore(STORE_FINDINGS).delete(item.id);
    tx.objectStore(STORE_SEEDED_PROJECTS).delete(projectId);

    await transactionDone(tx);
  },

  loadProjectUiState(projectId: string): StoredProjectAuditUiState {
    const all = readAllUiStates();
    const stored = all[projectId];
    if (!stored) {
      return {
        openTabs: [],
        activeTabId: null,
        expandedFolderIds: {},
      };
    }
    return {
      openTabs: Array.isArray(stored.openTabs) ? stored.openTabs : [],
      activeTabId: typeof stored.activeTabId === 'string' ? stored.activeTabId : null,
      editorGroups: Array.isArray(stored.editorGroups) ? stored.editorGroups : undefined,
      activeGroupId: typeof stored.activeGroupId === 'string' ? stored.activeGroupId : undefined,
      expandedFolderIds:
        stored.expandedFolderIds && typeof stored.expandedFolderIds === 'object'
          ? stored.expandedFolderIds
          : {},
    };
  },

  saveProjectUiState(projectId: string, uiState: StoredProjectAuditUiState): void {
    const all = readAllUiStates();
    all[projectId] = uiState;
    writeAllUiStates(all);
  },
};
