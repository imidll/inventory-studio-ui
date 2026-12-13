import { useEffect, useRef, useState } from 'react';
import type { Project } from '@/entities/project/types';
import { DeleteProjectDialog } from '@/features/projects/DeleteProjectDialog';
import { ProjectFormDialog } from '@/features/projects/ProjectFormDialog';
import { ImportReviewDialog } from '@/features/sources/components/ImportReviewDialog';
import {
  SourcesBottomPanel,
  SourcesBottomPanelHeaderTabs,
} from '@/features/sources/components/SourcesBottomPanel';
import {
  SourcesExplorer,
  SourcesExplorerHeaderActions,
} from '@/features/sources/components/SourcesExplorer';
import { SourcesInspector } from '@/features/sources/components/SourcesInspector';
import { SourcesMainWorkspace } from '@/features/sources/components/SourcesMainWorkspace';
import {
  ReportsExplorer,
  ReportsExplorerHeaderActions,
} from '@/features/reports/components/ReportsExplorer';
import { ReportsInspector } from '@/features/reports/components/ReportsInspector';
import { ReportsMainWorkspace } from '@/features/reports/components/ReportsMainWorkspace';
import {
  AuditBottomPanel,
  AuditBottomPanelHeaderTabs,
} from '@/features/audit/components/AuditBottomPanel';
import {
  AuditExplorer,
  AuditExplorerHeaderActions,
} from '@/features/audit/components/AuditExplorer';
import { AuditInspector } from '@/features/audit/components/AuditInspector';
import { AuditMainWorkspace } from '@/features/audit/components/AuditMainWorkspace';
import { ActivityBar } from '@/features/workspace/ActivityBar';
import { AppFooter } from '@/features/workspace/AppFooter';
import { AppTopBar } from '@/features/workspace/AppTopBar';
import { BottomPanel } from '@/features/workspace/BottomPanel';
import { ExplorerPanel } from '@/features/workspace/ExplorerPanel';
import { InspectorPanel } from '@/features/workspace/InspectorPanel';
import { MainWorkspace } from '@/features/workspace/MainWorkspace';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { useAuditStore } from '@/store/auditStore';
import { useProjectsStore } from '@/store/projectsStore';
import { useReportsStore } from '@/store/reportsStore';
import { useSourcesStore } from '@/store/sourcesStore';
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
  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const closeProject = useWorkspaceStore((state) => state.closeProject);
  const selectActivitySection = useWorkspaceStore((state) => state.selectActivitySection);
  const toggleExplorer = useWorkspaceStore((state) => state.toggleExplorer);
  const toggleInspector = useWorkspaceStore((state) => state.toggleInspector);
  const setInspectorVisible = useWorkspaceStore((state) => state.setInspectorVisible);
  const toggleBottomPanel = useWorkspaceStore((state) => state.toggleBottomPanel);
  const toggleBottomPanelMaximized = useWorkspaceStore((state) => state.toggleBottomPanelMaximized);
  const setExplorerWidth = useWorkspaceStore((state) => state.setExplorerWidth);
  const setInspectorWidth = useWorkspaceStore((state) => state.setInspectorWidth);
  const setBottomPanelHeight = useWorkspaceStore((state) => state.setBottomPanelHeight);

  const updateProject = useProjectsStore((state) => state.updateProject);
  const toggleFavorite = useProjectsStore((state) => state.toggleFavorite);
  const toggleArchived = useProjectsStore((state) => state.toggleArchived);
  const deleteProject = useProjectsStore((state) => state.deleteProject);

  const selection = useSourcesStore((state) => state.selection);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const focusedRowNumber = useSourcesStore((state) => state.focusedRowNumber);
  const datasets = useSourcesStore((state) => state.datasets);
  const dirtyDatasetIds = useSourcesStore((state) => state.dirtyDatasetIds);
  const loadForProject = useSourcesStore((state) => state.loadForProject);
  const clearProjectContext = useSourcesStore((state) => state.clearProjectContext);
  const saveDatasetChanges = useSourcesStore((state) => state.saveDatasetChanges);

  const loadReportsForProject = useReportsStore((state) => state.loadForProject);
  const clearReportsProjectContext = useReportsStore((state) => state.clearProjectContext);
  const reportsSelection = useReportsStore((state) => state.selection);
  const reportsActiveTabId = useReportsStore((state) => state.activeTabId);
  const reportsDocuments = useReportsStore((state) => state.documents);

  const loadAuditForProject = useAuditStore((state) => state.loadForProject);
  const clearAuditProjectContext = useAuditStore((state) => state.clearProjectContext);
  const auditSelection = useAuditStore((state) => state.selection);
  const auditActiveTabId = useAuditStore((state) => state.activeTabId);
  const auditScripts = useAuditStore((state) => state.scripts);
  const auditSelectedResultId = useAuditStore((state) => state.selectedResultId);
  const auditSelectedFindingId = useAuditStore((state) => state.selectedFindingId);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const workspaceAreaRef = useRef<HTMLDivElement>(null);
  const centerColumnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadForProject(project);
    void loadReportsForProject(project);
    void loadAuditForProject(project);
    return () => {
      clearProjectContext();
      clearReportsProjectContext();
      clearAuditProjectContext();
    };
    // Only reload IndexedDB sources/reports/audit when switching project id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
        if (activeSection === 'sources' && activeTabId) {
          event.preventDefault();
          const activeEl = document.activeElement as HTMLElement | null;
          if (activeEl?.dataset.cellEditor === 'true') {
            activeEl.blur();
            window.setTimeout(() => {
              const latestState = useSourcesStore.getState();
              if (latestState.activeTabId && latestState.dirtyDatasetIds[latestState.activeTabId]) {
                void latestState.saveDatasetChanges(latestState.activeTabId);
              }
            }, 0);
            return;
          }
          if (dirtyDatasetIds[activeTabId]) {
            void saveDatasetChanges(activeTabId);
          }
          return;
        }

        if (activeSection === 'reports') {
          const latestReports = useReportsStore.getState();
          const activeReportId = latestReports.activeTabId;
          if (!activeReportId) return;

          const activeEl = document.activeElement as HTMLElement | null;
          const isInsidePlainInput =
            activeEl &&
            (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
            !activeEl.closest('.cm-editor');
          if (isInsidePlainInput) {
            return;
          }

          event.preventDefault();
          void latestReports.saveDocument(activeReportId);
          return;
        }

        if (activeSection === 'audit') {
          const latestAudit = useAuditStore.getState();
          const activeScriptId = latestAudit.activeTabId;
          if (!activeScriptId) return;

          const activeEl = document.activeElement as HTMLElement | null;
          const isInsidePlainInput =
            activeEl &&
            (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
            !activeEl.closest('.cm-editor');
          if (isInsidePlainInput) {
            return;
          }

          event.preventDefault();
          void latestAudit.saveScript(activeScriptId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSection, activeTabId, dirtyDatasetIds, saveDatasetChanges]);

  const isSourcesSection = activeSection === 'sources';
  const isAuditSection = activeSection === 'audit';
  const isReportsSection = activeSection === 'reports';

  const hasInspectableSourceObject =
    selection.type !== 'none' ||
    focusedRowNumber !== null ||
    (activeTabId !== null && datasets.some((d) => d.id === activeTabId));

  const hasInspectableReportObject =
    reportsSelection.type !== 'none' ||
    (reportsActiveTabId !== null && reportsDocuments.some((d) => d.id === reportsActiveTabId));

  const hasInspectableAuditObject =
    auditSelection.type !== 'none' ||
    auditSelectedResultId !== null ||
    auditSelectedFindingId !== null ||
    (auditActiveTabId !== null && auditScripts.some((s) => s.id === auditActiveTabId));

  const inspectorDisabled =
    (isSourcesSection && !hasInspectableSourceObject) ||
    (isAuditSection && !hasInspectableAuditObject) ||
    (isReportsSection && !hasInspectableReportObject);

  const effectiveInspectorVisible = inspectorVisible && !inspectorDisabled;

  const handleResizeExplorer = (nextWidth: number) => {
    const containerWidth = (workspaceAreaRef.current?.clientWidth ?? 1280) / (uiScale || 1);
    const reservedRight = effectiveInspectorVisible ? inspectorWidth + SPLITTER_SIZE : 0;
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
    const containerWidth = (workspaceAreaRef.current?.clientWidth ?? 1280) / (uiScale || 1);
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
    const columnHeight = (centerColumnRef.current?.clientHeight ?? 720) / (uiScale || 1);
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
        inspectorVisible={effectiveInspectorVisible}
        inspectorDisabled={inspectorDisabled}
        bottomPanelVisible={bottomPanelVisible}
        onGoHome={closeProject}
        onEditProject={() => setEditDialogOpen(true)}
        onToggleFavorite={() => toggleFavorite(project.id)}
        onToggleArchived={() => toggleArchived(project.id)}
        onDeleteProject={() => setDeleteDialogOpen(true)}
        onToggleExplorer={toggleExplorer}
        onToggleInspector={() => {
          if (inspectorDisabled) return;
          toggleInspector();
        }}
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
              <ExplorerPanel
                activeSection={activeSection}
                width={explorerWidth}
                headerActions={
                  isSourcesSection ? (
                    <SourcesExplorerHeaderActions />
                  ) : isAuditSection ? (
                    <AuditExplorerHeaderActions />
                  ) : isReportsSection ? (
                    <ReportsExplorerHeaderActions />
                  ) : undefined
                }
              >
                {isSourcesSection ? (
                  <SourcesExplorer />
                ) : isAuditSection ? (
                  <AuditExplorer />
                ) : isReportsSection ? (
                  <ReportsExplorer />
                ) : undefined}
              </ExplorerPanel>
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
            className="flex min-h-0 min-w-[20rem] flex-1 flex-col overflow-hidden"
          >
            {!isBottomOnlyMode && (
              <MainWorkspace
                activeSection={activeSection}
                workspaceSlot={
                  isSourcesSection ? (
                    <SourcesMainWorkspace />
                  ) : isAuditSection ? (
                    <AuditMainWorkspace />
                  ) : isReportsSection ? (
                    <ReportsMainWorkspace project={project} />
                  ) : undefined
                }
              />
            )}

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
              headerLeft={
                isAuditSection ? (
                  <AuditBottomPanelHeaderTabs />
                ) : (
                  <SourcesBottomPanelHeaderTabs />
                )
              }
              onToggleMaximize={toggleBottomPanelMaximized}
              onClose={toggleBottomPanel}
            >
              {isAuditSection ? <AuditBottomPanel /> : <SourcesBottomPanel />}
            </BottomPanel>
          </div>

          {effectiveInspectorVisible && (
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
                visible={effectiveInspectorVisible}
                width={inspectorWidth}
                hideHeader={isSourcesSection && focusedRowNumber !== null && activeTabId !== null}
                onClose={() => setInspectorVisible(false, true)}
              >
                {isSourcesSection ? (
                  <SourcesInspector onCloseInspector={() => setInspectorVisible(false, true)} />
                ) : isAuditSection ? (
                  <AuditInspector />
                ) : isReportsSection ? (
                  <ReportsInspector project={project} />
                ) : undefined}
              </InspectorPanel>
            </>
          )}
        </div>
      </div>

      <AppFooter project={project} />

      <ImportReviewDialog projectId={project.id} />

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
