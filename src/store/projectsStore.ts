import { create } from 'zustand';
import { projectRepository } from '@/entities/project/repository';
import {
  EMPTY_PROJECT_METRICS,
  normalizeProjectDescription,
  type CreateProjectInput,
  type Project,
  type UpdateProjectInput,
} from '@/entities/project/types';
import { auditRepository } from '@/entities/audit/repository';
import { reportRepository } from '@/entities/report/repository';
import { sourceRepository } from '@/entities/source/repository';

interface ProjectsState {
  projects: Project[];
  storageCorrupted: boolean;
  storageMessage: string | null;
  createProject: (input: CreateProjectInput) => Project;
  updateProject: (id: string, input: UpdateProjectInput) => void;
  updateSourceMetrics: (id: string, sourcesCount: number, rowsCount: number) => void;
  updateAuditMetrics: (
    id: string,
    remarksCount: number,
    criticalRemarksCount: number,
    lastAuditAt: string | null
  ) => void;
  toggleFavorite: (id: string) => void;
  toggleArchived: (id: string) => void;
  deleteProject: (id: string) => void;
  resetCorruptedStorage: () => void;
}

const initialLoad = projectRepository.load();

function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `prj-${crypto.randomUUID()}`;
  }
  return `prj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const useProjectsStore = create<ProjectsState>((set, get) => ({
  projects: initialLoad.projects,
  storageCorrupted: initialLoad.corrupted,
  storageMessage: initialLoad.errorMessage,

  createProject: (input) => {
    const now = new Date().toISOString();
    const newProject: Project = {
      id: generateProjectId(),
      name: input.name.trim(),
      description: normalizeProjectDescription(input.description),
      status: input.status ?? 'not-started',
      isFavorite: false,
      isArchived: false,
      tags: input.tags ?? [],
      createdAt: now,
      updatedAt: now,
      isDemo: false,
      metrics: { ...EMPTY_PROJECT_METRICS },
    };

    const nextProjects = [newProject, ...get().projects];
    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageCorrupted: false,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
    return newProject;
  },

  updateProject: (id, input) => {
    const now = new Date().toISOString();
    const nextProjects = get().projects.map((project) =>
      project.id === id
        ? {
            ...project,
            name: input.name.trim(),
            description: normalizeProjectDescription(input.description),
            status: input.status,
            updatedAt: now,
          }
        : project
    );

    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
  },

  updateSourceMetrics: (id, sourcesCount, rowsCount) => {
    const current = get().projects.find((p) => p.id === id);
    if (
      !current ||
      (current.metrics.sourcesCount === sourcesCount && current.metrics.rowsCount === rowsCount)
    ) {
      return;
    }

    const now = new Date().toISOString();
    const nextProjects = get().projects.map((project) =>
      project.id === id
        ? {
            ...project,
            updatedAt: now,
            metrics: {
              ...project.metrics,
              sourcesCount,
              rowsCount,
            },
          }
        : project
    );

    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
  },

  updateAuditMetrics: (id, remarksCount, criticalRemarksCount, lastAuditAt) => {
    const current = get().projects.find((p) => p.id === id);
    if (
      !current ||
      (current.metrics.remarksCount === remarksCount &&
        current.metrics.criticalRemarksCount === criticalRemarksCount &&
        current.metrics.lastAuditAt === lastAuditAt)
    ) {
      return;
    }

    const now = new Date().toISOString();
    const nextProjects = get().projects.map((project) =>
      project.id === id
        ? {
            ...project,
            updatedAt: now,
            metrics: {
              ...project.metrics,
              remarksCount,
              criticalRemarksCount,
              lastAuditAt,
            },
          }
        : project
    );

    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
  },

  toggleFavorite: (id) => {
    const nextProjects = get().projects.map((project) =>
      project.id === id
        ? {
            ...project,
            isFavorite: !project.isFavorite,
          }
        : project
    );

    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
  },

  toggleArchived: (id) => {
    const nextProjects = get().projects.map((project) =>
      project.id === id
        ? {
            ...project,
            isArchived: !project.isArchived,
          }
        : project
    );

    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
  },

  deleteProject: (id) => {
    const target = get().projects.find((project) => project.id === id);
    if (!target || target.isFavorite) {
      return;
    }
    const nextProjects = get().projects.filter((project) => project.id !== id);
    const saveResult = projectRepository.save(nextProjects);
    set({
      projects: nextProjects,
      storageMessage: saveResult.ok ? null : saveResult.errorMessage,
    });
    void sourceRepository.deleteProjectData(id);
    void reportRepository.deleteProjectData(id);
    void auditRepository.deleteProjectData(id);
  },

  resetCorruptedStorage: () => {
    const result = projectRepository.resetWithSeeds();
    set({
      projects: result.projects,
      storageCorrupted: result.corrupted,
      storageMessage: result.errorMessage,
    });
  },
}));
