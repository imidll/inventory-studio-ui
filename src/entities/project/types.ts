export type ProjectStatus =
  | 'not-started'
  | 'in-progress'
  | 'needs-attention'
  | 'in-review'
  | 'completed';

export interface ProjectMetrics {
  sourcesCount: number;
  rowsCount: number;
  remarksCount: number;
  criticalRemarksCount: number;
  lastAuditAt: string | null;
}

export const EMPTY_PROJECT_METRICS: ProjectMetrics = {
  sourcesCount: 0,
  rowsCount: 0,
  remarksCount: 0,
  criticalRemarksCount: 0,
  lastAuditAt: null,
};

export interface Project {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  isFavorite: boolean;
  isArchived: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  metrics: ProjectMetrics;
}

export interface CreateProjectInput {
  name: string;
  description: string;
  status?: ProjectStatus;
  tags?: string[];
}

export interface UpdateProjectInput {
  name: string;
  description: string;
  status: ProjectStatus;
}

export interface ProjectStatusMeta {
  value: ProjectStatus;
  label: string;
  dotVar: string;
  textVar: string;
}

export const PROJECT_STATUSES: ProjectStatus[] = [
  'not-started',
  'in-progress',
  'needs-attention',
  'in-review',
  'completed',
];

export const PROJECT_STATUS_META: Record<ProjectStatus, ProjectStatusMeta> = {
  'not-started': {
    value: 'not-started',
    label: 'Не начат',
    dotVar: 'var(--status-neutral-dot)',
    textVar: 'var(--status-neutral-text)',
  },
  'in-progress': {
    value: 'in-progress',
    label: 'В работе',
    dotVar: 'var(--status-info-dot)',
    textVar: 'var(--status-info-text)',
  },
  'needs-attention': {
    value: 'needs-attention',
    label: 'Требует внимания',
    dotVar: 'var(--status-warning-dot)',
    textVar: 'var(--status-warning-text)',
  },
  'in-review': {
    value: 'in-review',
    label: 'На проверке',
    dotVar: 'var(--status-warning-dot)',
    textVar: 'var(--status-warning-text)',
  },
  completed: {
    value: 'completed',
    label: 'Завершён',
    dotVar: 'var(--status-success-dot)',
    textVar: 'var(--status-success-text)',
  },
};

export function isProjectStatus(value: unknown): value is ProjectStatus {
  return (
    value === 'not-started' ||
    value === 'in-progress' ||
    value === 'needs-attention' ||
    value === 'in-review' ||
    value === 'completed'
  );
}

export function normalizeProjectDescription(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}
