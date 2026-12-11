export type ProjectsViewMode = 'rows' | 'cards';

const VIEW_MODE_STORAGE_KEY = 'inventory-studio:projects-view';

export function readStoredProjectsViewMode(): ProjectsViewMode {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'rows';
  }
  try {
    const stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return stored === 'cards' ? 'cards' : 'rows';
  } catch {
    return 'rows';
  }
}

export function writeStoredProjectsViewMode(mode: ProjectsViewMode): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage unavailability
  }
}
