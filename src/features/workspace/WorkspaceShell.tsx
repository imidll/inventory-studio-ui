import { useRef, useState } from 'react';
import type { Project } from '@/entities/project/types';
import { DeleteProjectDialog } from '@/features/projects/DeleteProjectDialog';
import { ProjectFormDialog } from '@/features/projects/ProjectFormDialog';
import { ActivityBar } from '@/features/workspace/ActivityBar';
import { AppTopBar } from '@/features/workspace/AppTopBar';
import { BottomPanel } from '@/features/workspace/BottomPanel';
import { ExplorerPanel } from '@/features/workspace/ExplorerPanel';
import { InspectorPanel } from '@/features/workspace/InspectorPanel';
import { MainWorkspace } from '@/features/workspace/MainWorkspace';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { useProjectsStore } from '@/store/projectsStore';
import {
  BOTTOM_PANEL_MAX_HEIGHT,
  BOTTOM_PANEL_MIN_HEIGHT,
  EXPLORER_MAX_WIDTH,
  EXPLORER_MIN_WIDTH,
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  useWorkspaceStore,
} from '@/store/workspaceStore';

interface WorkspaceShellProps {
  project: Project;
}

const MIN_MAIN_WIDTH = 320;
const MIN_MAIN_HEIGHT = 160;
const SPLITTER_SIZE = 8;
const OUTER_PADDING = 16;

export function WorkspaceShell({ project }: WorkspaceShellProps) {
  const activeSection = useWorkspaceStore((state) => state.activeSection);
  const explorerVisible = useWorkspaceStore((state) => state.explorerVisible);
  const inspectorVisible = useWorkspaceStore((state) => state.inspectorVisible);
  const bottomPanelVisible = useWorkspaceStore((state) => state.bottomPanelVisible);
  const bottomPanelMaximized = useWorkspaceStore((state) => state.bottomPanelMaximized);
  const explorerWidth = useWorkspaceStore((state) => state.explorerWidth);
  const inspectorWidth = useWorkspaceStore((state) => state.inspectorWidth);
  const bottomPanelHeight = useWorkspaceStore((state) => state.bottomPanelHeight);

  const closeProject = useWorkspaceStore((state) => state.closeProject);
  const selectActivitySection = useWorkspaceStore((state) => state.selectActivitySection);
  const toggleExplorer = useWorkspaceStore((state) => state.toggleExplorer);
  const toggleInspector = useWorkspaceStore((state) => state.toggleInspector);
  const toggleBottomPanel = useWorkspaceStore((state) => state.toggleBottomPanel);
  const toggleBottomPanelMaximized = useWorkspaceStore((state) => state.toggleBottomPanelMaximized);
  const setExplorerWidth = useWorkspaceStore((state) => state.setExplorerWidth);
  const setInspectorWidth = useWorkspaceStore((state) => state.setInspectorWidth);
  const setBottomPanelHeight = useWorkspaceStore((state) => state.setBottomPanelHeight);

  const updateProject = useProjectsStore((state) => state.updateProject);
  const toggleFavorite = useProjectsStore((state) => state.toggleFavorite);
  const toggleArchived = useProjectsStore((state) => state.toggleArchived);
  const deleteProject = useProjectsStore((state) => state.deleteProject);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const workspaceAreaRef = useRef<HTMLDivElement>(null);
  const centerColumnRef = useRef<HTMLDivElement>(null);

  const handleResizeExplorer = (nextWidth: number) => {
    const containerWidth = workspaceAreaRef.current?.clientWidth ?? 1280;
    const reservedRight = inspectorVisible ? inspectorWidth + SPLITTER_SIZE : 0;
    const dynamicMax = Math.min(
      EXPLORER_MAX_WIDTH,
      Math.max(
        EXPLORER_MIN_WIDTH,
        containerWidth - OUTER_PADDING - SPLITTER_SIZE - MIN_MAIN_WIDTH - reservedRight
      )
    );
    setExplorerWidth(Math.min(nextWidth, dynamicMax));
  };

  const handleResizeInspector = (nextWidth: number) => {
    const containerWidth = workspaceAreaRef.current?.clientWidth ?? 1280;
    const reservedLeft = explorerVisible ? explorerWidth + SPLITTER_SIZE : 0;
    const dynamicMax = Math.min(
      INSPECTOR_MAX_WIDTH,
      Math.max(
        INSPECTOR_MIN_WIDTH,
        containerWidth - OUTER_PADDING - SPLITTER_SIZE - MIN_MAIN_WIDTH - reservedLeft
      )
    );
    setInspectorWidth(Math.min(nextWidth, dynamicMax));
  };

  const handleResizeBottomPanel = (nextHeight: number) => {
    const columnHeight = centerColumnRef.current?.clientHeight ?? 720;
    const dynamicMax = Math.min(
      BOTTOM_PANEL_MAX_HEIGHT,
      Math.max(BOTTOM_PANEL_MIN_HEIGHT, columnHeight - SPLITTER_SIZE - MIN_MAIN_HEIGHT)
    );
    setBottomPanelHeight(Math.min(nextHeight, dynamicMax));
  };

  const isBottomOnlyMode = bottomPanelVisible && bottomPanelMaximized;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-app text-text-primary">
      <AppTopBar
        project={project}
        explorerVisible={explorerVisible}
        inspectorVisible={inspectorVisible}
        bottomPanelVisible={bottomPanelVisible}
        onGoHome={closeProject}
        onEditProject={() => setEditDialogOpen(true)}
        onToggleFavorite={() => toggleFavorite(project.id)}
        onToggleArchived={() => toggleArchived(project.id)}
        onDeleteProject={() => setDeleteDialogOpen(true)}
        onToggleExplorer={toggleExplorer}
        onToggleInspector={toggleInspector}
        onToggleBottomPanel={toggleBottomPanel}
      />

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-app">
        <ActivityBar
          activeSection={activeSection}
          explorerVisible={explorerVisible}
          onSelectSection={selectActivitySection}
        />

        <div ref={workspaceAreaRef} className="flex min-h-0 min-w-0 flex-1 overflow-hidden p-2">
          {explorerVisible && (
            <>
              <ExplorerPanel activeSection={activeSection} width={explorerWidth} />
              <PanelSplitter
                orientation="vertical"
                label="Изменить ширину левой панели"
                value={explorerWidth}
                min={EXPLORER_MIN_WIDTH}
                max={EXPLORER_MAX_WIDTH}
                onResize={handleResizeExplorer}
              />
            </>
          )}

          <div
            ref={centerColumnRef}
            className="flex min-h-0 min-w-[320px] flex-1 flex-col overflow-hidden"
          >
            {!isBottomOnlyMode && <MainWorkspace activeSection={activeSection} />}

            {bottomPanelVisible && !bottomPanelMaximized && (
              <PanelSplitter
                orientation="horizontal"
                label="Изменить высоту нижней панели"
                value={bottomPanelHeight}
                min={BOTTOM_PANEL_MIN_HEIGHT}
                max={BOTTOM_PANEL_MAX_HEIGHT}
                invertDelta
                onResize={handleResizeBottomPanel}
              />
            )}

            <BottomPanel
              visible={bottomPanelVisible}
              maximized={bottomPanelMaximized}
              height={bottomPanelHeight}
              onToggleMaximize={toggleBottomPanelMaximized}
              onClose={toggleBottomPanel}
            />
          </div>

          {inspectorVisible && (
            <>
              <PanelSplitter
                orientation="vertical"
                label="Изменить ширину инспектора"
                value={inspectorWidth}
                min={INSPECTOR_MIN_WIDTH}
                max={INSPECTOR_MAX_WIDTH}
                invertDelta
                onResize={handleResizeInspector}
              />
              <InspectorPanel
                visible={inspectorVisible}
                width={inspectorWidth}
                onClose={toggleInspector}
              />
            </>
          )}
        </div>
      </div>

      <ProjectFormDialog
        open={editDialogOpen}
        editingProject={project}
        onOpenChange={setEditDialogOpen}
        onSubmit={(values) => {
          updateProject(project.id, values);
          setEditDialogOpen(false);
        }}
      />

      <DeleteProjectDialog
        project={deleteDialogOpen ? project : null}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={(target) => {
          deleteProject(target.id);
          setDeleteDialogOpen(false);
          closeProject();
        }}
      />
    </div>
  );
}
