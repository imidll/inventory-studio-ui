import { create } from 'zustand';
import {
  readStoredProjectsViewMode,
  writeStoredProjectsViewMode,
  type ProjectsViewMode,
} from '@/shared/lib/viewMode';

type AppScreen = 'home' | 'workspace';
export type WorkspaceSection = 'sources' | 'audit' | 'reports';

export const EXPLORER_MIN_WIDTH = 180;
export const EXPLORER_MAX_WIDTH = 420;
export const INSPECTOR_MIN_WIDTH = 220;
export const INSPECTOR_MAX_WIDTH = 460;
export const BOTTOM_PANEL_MIN_HEIGHT = 110;
export const BOTTOM_PANEL_MAX_HEIGHT = 520;

interface WorkspaceState {
  screen: AppScreen;
  activeProjectId: string | null;
  activeSection: WorkspaceSection;
  projectsViewMode: ProjectsViewMode;
  explorerVisible: boolean;
  inspectorVisible: boolean;
  bottomPanelVisible: boolean;
  bottomPanelMaximized: boolean;
  explorerWidth: number;
  inspectorWidth: number;
  bottomPanelHeight: number;
  openProject: (projectId: string) => void;
  closeProject: () => void;
  selectActivitySection: (section: WorkspaceSection) => void;
  setProjectsViewMode: (mode: ProjectsViewMode) => void;
  toggleExplorer: () => void;
  setExplorerVisible: (visible: boolean) => void;
  toggleInspector: () => void;
  toggleBottomPanel: () => void;
  toggleBottomPanelMaximized: () => void;
  setExplorerWidth: (width: number) => void;
  setInspectorWidth: (width: number) => void;
  setBottomPanelHeight: (height: number) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  screen: 'home',
  activeProjectId: null,
  activeSection: 'sources',
  projectsViewMode: readStoredProjectsViewMode(),
  explorerVisible: true,
  inspectorVisible: false,
  bottomPanelVisible: false,
  bottomPanelMaximized: false,
  explorerWidth: 256,
  inspectorWidth: 280,
  bottomPanelHeight: 180,

  openProject: (projectId) =>
    set({
      screen: 'workspace',
      activeProjectId: projectId,
    }),

  closeProject: () =>
    set({
      screen: 'home',
      activeProjectId: null,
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

  setProjectsViewMode: (mode) => {
    writeStoredProjectsViewMode(mode);
    set({ projectsViewMode: mode });
  },

  toggleExplorer: () =>
    set((state) => ({ explorerVisible: !state.explorerVisible })),

  setExplorerVisible: (visible) =>
    set({ explorerVisible: visible }),

  toggleInspector: () =>
    set((state) => ({ inspectorVisible: !state.inspectorVisible })),

  toggleBottomPanel: () =>
    set((state) => ({
      bottomPanelVisible: !state.bottomPanelVisible,
      bottomPanelMaximized: state.bottomPanelVisible ? false : state.bottomPanelMaximized,
    })),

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
}));
