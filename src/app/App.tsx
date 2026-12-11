import { useState } from 'react';
import { AppProviders } from '@/app/ThemeProvider';
import { FoundationWorkbench } from '@/app/FoundationWorkbench';
import { ProjectsHomePage } from '@/features/projects/ProjectsHomePage';
import { WorkspaceShell } from '@/features/workspace/WorkspaceShell';
import { useProjectsStore } from '@/store/projectsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

function AppRoot() {
  const screen = useWorkspaceStore((state) => state.screen);
  const activeProjectId = useWorkspaceStore((state) => state.activeProjectId);
  const projects = useProjectsStore((state) => state.projects);

  const [showFoundation, setShowFoundation] = useState(
    () =>
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('foundation') === '1'
  );

  if (showFoundation) {
    return <FoundationWorkbench onBackToApp={() => setShowFoundation(false)} />;
  }

  const activeProject =
    screen === 'workspace' && activeProjectId
      ? projects.find((project) => project.id === activeProjectId) ?? null
      : null;

  if (activeProject) {
    return <WorkspaceShell project={activeProject} />;
  }

  return (
    <ProjectsHomePage
      onOpenFoundation={
        import.meta.env.DEV ? () => setShowFoundation(true) : undefined
      }
    />
  );
}

export function App() {
  return (
    <AppProviders>
      <AppRoot />
    </AppProviders>
  );
}
