import { create } from 'zustand';
import {
  readStoredProjectsViewMode,
  writeStoredProjectsViewMode,
  type ProjectsViewMode,
} from '@/shared/lib/viewMode';

type AppScreen = 'home' | 'workspace';
export type WorkspaceSection = 'sources' | 'audit' | 'reports';
type BottomPanelTab = 'problems' | 'events';
type AuditBottomPanelTab = 'results' | 'problems' | 'history';

export const EXPLORER_MIN_WIDTH = 180;
export const EXPLORER_MAX_WIDTH = 420;
export const INSPECTOR_MIN_WIDTH = 220;
export const INSPECTOR_MAX_WIDTH = 460;
export const BOTTOM_PANEL_MIN_HEIGHT = 110;
export const BOTTOM_PANEL_MAX_HEIGHT = 520;

export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.3;
const UI_SCALE_STEP = 0.1;

const UI_SCALE_STORAGE_KEY = 'inventory-studio:ui-scale';
const WORD_WRAP_STORAGE_KEY = 'inventory-studio:word-wrap';

function clampUiScale(value: number): number {
  const stepped = Math.round(value / UI_SCALE_STEP) * UI_SCALE_STEP;
  const rounded = Math.round(stepped * 100) / 100;
  return Math.max(UI_SCALE_MIN, Math.min(UI_SCALE_MAX, rounded));
}

function readStoredUiScale(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = window.localStorage.getItem(UI_SCALE_STORAGE_KEY);
    if (!raw) return 1;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clampUiScale(parsed) : 1;
  } catch {
    return 1;
  }
}

function writeStoredUiScale(scale: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_SCALE_STORAGE_KEY, String(scale));
  } catch {
    // ignore storage errors
  }
}

function readStoredWordWrap(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(WORD_WRAP_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredWordWrap(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORD_WRAP_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

interface WorkspaceState {
  screen: AppScreen;
  activeProjectId: string | null;
  activeSection: WorkspaceSection;
  projectsViewMode: ProjectsViewMode;
  explorerVisible: boolean;
  inspectorVisible: boolean;
  inspectorDismissedByUser: boolean;
  bottomPanelVisible: boolean;
  bottomPanelMaximized: boolean;
  bottomPanelTab: BottomPanelTab;
  auditBottomPanelTab: AuditBottomPanelTab;
  explorerWidth: number;
  inspectorWidth: number;
  bottomPanelHeight: number;
  uiScale: number;
  wordWrap: boolean;
  openProject: (projectId: string) => void;
  closeProject: () => void;
  selectActivitySection: (section: WorkspaceSection) => void;
  setActiveSection: (section: WorkspaceSection) => void;
  setProjectsViewMode: (mode: ProjectsViewMode) => void;
  toggleExplorer: () => void;
  setExplorerVisible: (visible: boolean) => void;
  toggleInspector: () => void;
  setInspectorVisible: (visible: boolean, byUser?: boolean) => void;
  toggleBottomPanel: () => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  toggleBottomPanelTab: (tab: BottomPanelTab) => void;
  setAuditBottomPanelTab: (tab: AuditBottomPanelTab) => void;
  toggleAuditBottomPanelTab: (tab: AuditBottomPanelTab) => void;
  openAuditBottomPanelTab: (tab: AuditBottomPanelTab) => void;
  toggleBottomPanelMaximized: () => void;
  setExplorerWidth: (width: number) => void;
  setInspectorWidth: (width: number) => void;
  setBottomPanelHeight: (height: number) => void;
  setUiScale: (scale: number) => void;
  stepUiScale: (direction: 'in' | 'out') => void;
  resetUiScale: () => void;
  toggleWordWrap: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  screen: 'home',
  activeProjectId: null,
  activeSection: 'sources',
  projectsViewMode: readStoredProjectsViewMode(),
  explorerVisible: true,
  inspectorVisible: false,
  inspectorDismissedByUser: false,
  bottomPanelVisible: false,
  bottomPanelMaximized: false,
  bottomPanelTab: 'problems',
  auditBottomPanelTab: 'results',
  explorerWidth: 256,
  inspectorWidth: 280,
  bottomPanelHeight: 180,
  uiScale: readStoredUiScale(),
  wordWrap: readStoredWordWrap(),

  openProject: (projectId) =>
    set({
      screen: 'workspace',
      activeProjectId: projectId,
      inspectorVisible: false,
      inspectorDismissedByUser: false,
    }),

  closeProject: () =>
    set({
      screen: 'home',
      activeProjectId: null,
      inspectorVisible: false,
      inspectorDismissedByUser: false,
    }),

  selectActivitySection: (section) =>
    set((state) => {
      if (state.activeSection === section) {
        return { explorerVisible: !state.explorerVisible };
      }
      return {
        activeSection: section,
        explorerVisible: true,
      };
    }),

  setActiveSection: (section) =>
    set({
      activeSection: section,
    }),

  setProjectsViewMode: (mode) => {
    writeStoredProjectsViewMode(mode);
    set({ projectsViewMode: mode });
  },

  toggleExplorer: () =>
    set((state) => ({ explorerVisible: !state.explorerVisible })),

  setExplorerVisible: (visible) =>
    set({ explorerVisible: visible }),

  toggleInspector: () =>
    set((state) => {
      const next = !state.inspectorVisible;
      return {
        inspectorVisible: next,
        inspectorDismissedByUser: !next,
      };
    }),

  setInspectorVisible: (visible, byUser = false) =>
    set(() => ({
      inspectorVisible: visible,
      inspectorDismissedByUser: byUser ? !visible : false,
    })),

  toggleBottomPanel: () =>
    set((state) => ({
      bottomPanelVisible: !state.bottomPanelVisible,
      bottomPanelMaximized: state.bottomPanelVisible ? false : state.bottomPanelMaximized,
    })),

  setBottomPanelTab: (tab) =>
    set({
      bottomPanelTab: tab,
    }),

  toggleBottomPanelTab: (tab) =>
    set((state) => {
      if (!state.bottomPanelVisible) {
        return {
          bottomPanelVisible: true,
          bottomPanelTab: tab,
        };
      }
      if (state.bottomPanelTab !== tab) {
        return {
          bottomPanelTab: tab,
        };
      }
      return {
        bottomPanelVisible: false,
        bottomPanelMaximized: false,
      };
    }),

  setAuditBottomPanelTab: (tab) =>
    set({
      auditBottomPanelTab: tab,
    }),

  toggleAuditBottomPanelTab: (tab) =>
    set((state) => {
      if (!state.bottomPanelVisible) {
        return {
          bottomPanelVisible: true,
          auditBottomPanelTab: tab,
        };
      }
      if (state.auditBottomPanelTab !== tab) {
        return {
          auditBottomPanelTab: tab,
        };
      }
      return {
        bottomPanelVisible: false,
        bottomPanelMaximized: false,
      };
    }),

  openAuditBottomPanelTab: (tab) =>
    set({
      bottomPanelVisible: true,
      auditBottomPanelTab: tab,
    }),

  toggleBottomPanelMaximized: () =>
    set((state) => ({
      bottomPanelMaximized: !state.bottomPanelMaximized,
    })),

  setExplorerWidth: (width) =>
    set({
      explorerWidth: Math.max(EXPLORER_MIN_WIDTH, Math.min(EXPLORER_MAX_WIDTH, Math.round(width))),
    }),

  setInspectorWidth: (width) =>
    set({
      inspectorWidth: Math.max(INSPECTOR_MIN_WIDTH, Math.min(INSPECTOR_MAX_WIDTH, Math.round(width))),
    }),

  setBottomPanelHeight: (height) =>
    set({
      bottomPanelHeight: Math.max(
        BOTTOM_PANEL_MIN_HEIGHT,
        Math.min(BOTTOM_PANEL_MAX_HEIGHT, Math.round(height))
      ),
    }),

  setUiScale: (scale) => {
    const next = clampUiScale(scale);
    writeStoredUiScale(next);
    set({ uiScale: next });
  },

  stepUiScale: (direction) =>
    set((state) => {
      const next = clampUiScale(
        state.uiScale + (direction === 'in' ? UI_SCALE_STEP : -UI_SCALE_STEP)
      );
      if (next === state.uiScale) return state;
      writeStoredUiScale(next);
      return { uiScale: next };
    }),

  resetUiScale: () => {
    writeStoredUiScale(1);
    set({ uiScale: 1 });
  },

  toggleWordWrap: () =>
    set((state) => {
      const next = !state.wordWrap;
      writeStoredWordWrap(next);
      return { wordWrap: next };
    }),
}));
