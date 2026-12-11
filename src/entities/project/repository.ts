import { createSeedProjects } from '@/entities/project/seed';
import {
  EMPTY_PROJECT_METRICS,
  isProjectStatus,
  type Project,
  type ProjectMetrics,
} from '@/entities/project/types';

interface RepositoryLoadResult {
  projects: Project[];
  corrupted: boolean;
  errorMessage: string | null;
}

interface RepositorySaveResult {
  ok: boolean;
  errorMessage: string | null;
}

export interface ProjectRepository {
  load(): RepositoryLoadResult;
  save(projects: Project[]): RepositorySaveResult;
  resetWithSeeds(): RepositoryLoadResult;
}

const PROJECTS_STORAGE_KEY = 'inventory-studio:projects:v1';

function isValidIsoString(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  return !Number.isNaN(Date.parse(value));
}

function isValidMetrics(value: unknown): value is ProjectMetrics {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.sourcesCount === 'number' &&
    Number.isFinite(record.sourcesCount) &&
    typeof record.rowsCount === 'number' &&
    Number.isFinite(record.rowsCount) &&
    typeof record.remarksCount === 'number' &&
    Number.isFinite(record.remarksCount) &&
    typeof record.criticalRemarksCount === 'number' &&
    Number.isFinite(record.criticalRemarksCount) &&
    (record.lastAuditAt === null || isValidIsoString(record.lastAuditAt))
  );
}

function isValidProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.trim().length > 0 &&
    typeof record.name === 'string' &&
    record.name.trim().length > 0 &&
    typeof record.description === 'string' &&
    isProjectStatus(record.status) &&
    typeof record.isFavorite === 'boolean' &&
    (record.isArchived === undefined || typeof record.isArchived === 'boolean') &&
    Array.isArray(record.tags) &&
    record.tags.every((tag) => typeof tag === 'string') &&
    isValidIsoString(record.createdAt) &&
    isValidIsoString(record.updatedAt) &&
    typeof record.isDemo === 'boolean' &&
    (record.metrics === undefined || isValidMetrics(record.metrics))
  );
}

class LocalStorageProjectRepository implements ProjectRepository {
  private readonly storageKey: string;

  constructor(storageKey: string = PROJECTS_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  load(): RepositoryLoadResult {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {
        projects: createSeedProjects(),
        corrupted: false,
        errorMessage: null,
      };
    }

    let raw: string | null;
    try {
      raw = window.localStorage.getItem(this.storageKey);
    } catch {
      return {
        projects: createSeedProjects(),
        corrupted: false,
        errorMessage:
          'Локальное хранилище браузера недоступно. Изменения действуют только в текущей сессии.',
      };
    }

    // Seed only when storage key does not exist yet
    if (raw === null) {
      const seeds = createSeedProjects();
      this.save(seeds);
      return {
        projects: seeds,
        corrupted: false,
        errorMessage: null,
      };
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.every(isValidProject)) {
        return {
          projects: [],
          corrupted: true,
          errorMessage:
            'Данные локального хранилища не соответствуют формату проектов. Исходные данные сохранены для диагностики и не перезаписаны автоматически.',
        };
      }

      return {
        projects: parsed.map((project) => ({
          ...project,
          isArchived: Boolean(project.isArchived),
          metrics: project.metrics ? { ...project.metrics } : { ...EMPTY_PROJECT_METRICS },
        })),
        corrupted: false,
        errorMessage: null,
      };
    } catch {
      return {
        projects: [],
        corrupted: true,
        errorMessage:
          'Обнаружен повреждённый JSON в локальном хранилище. Данные не перезаписаны автоматически.',
      };
    }
  }

  save(projects: Project[]): RepositorySaveResult {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, errorMessage: 'Локальное хранилище недоступно.' };
    }
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(projects));
      return { ok: true, errorMessage: null };
    } catch {
      return {
        ok: false,
        errorMessage: 'Не удалось сохранить изменения в локальном хранилище браузера.',
      };
    }
  }

  resetWithSeeds(): RepositoryLoadResult {
    const seeds = createSeedProjects();
    const saveResult = this.save(seeds);
    return {
      projects: seeds,
      corrupted: false,
      errorMessage: saveResult.ok ? null : saveResult.errorMessage,
    };
  }
}

export const projectRepository: ProjectRepository = new LocalStorageProjectRepository();
