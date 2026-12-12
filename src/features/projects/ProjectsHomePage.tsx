import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
} from 'lucide-react';
import type { Project, ProjectStatus } from '@/entities/project/types';
import {
  formatRussianProjectsCount,
  groupProjectsByDate,
} from '@/features/projects/dateGroups';
import { DeleteProjectDialog } from '@/features/projects/DeleteProjectDialog';
import { ProjectCard } from '@/features/projects/ProjectCard';
import { ProjectFormDialog } from '@/features/projects/ProjectFormDialog';
import { ProjectRow } from '@/features/projects/ProjectRow';
import { ProjectSearchBar } from '@/features/projects/ProjectSearchBar';
import { filterAndSortProjects } from '@/features/projects/searchParser';
import { cn } from '@/shared/lib/cn';
import { BrandHeaderLink } from '@/shared/ui/BrandHeaderLink';
import { Button } from '@/shared/ui/Button';
import { Divider } from '@/shared/ui/Divider';
import { IconButton } from '@/shared/ui/IconButton';
import { ThemeSwitcher } from '@/shared/ui/ThemeSwitcher';
import { WindowControls } from '@/shared/ui/WindowControls';
import { useProjectsStore } from '@/store/projectsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface ProjectsHomePageProps {
  onOpenFoundation?: () => void;
}

const BATCH_SIZE = 24;

function formatProjectsHeaderCount(
  filteredCount: number,
  totalCount: number,
  hasQuery: boolean
): string {
  if (hasQuery) {
    return `Найдено ${filteredCount} из ${totalCount}`;
  }
  return formatRussianProjectsCount(totalCount);
}

export function ProjectsHomePage({ onOpenFoundation }: ProjectsHomePageProps) {
  const projects = useProjectsStore((state) => state.projects);
  const storageCorrupted = useProjectsStore((state) => state.storageCorrupted);
  const storageMessage = useProjectsStore((state) => state.storageMessage);
  const createProject = useProjectsStore((state) => state.createProject);
  const updateProject = useProjectsStore((state) => state.updateProject);
  const toggleFavorite = useProjectsStore((state) => state.toggleFavorite);
  const toggleArchived = useProjectsStore((state) => state.toggleArchived);
  const deleteProject = useProjectsStore((state) => state.deleteProject);
  const resetCorruptedStorage = useProjectsStore((state) => state.resetCorruptedStorage);

  const openProject = useWorkspaceStore((state) => state.openProject);
  const projectsViewMode = useWorkspaceStore((state) => state.projectsViewMode);
  const setProjectsViewMode = useWorkspaceStore((state) => state.setProjectsViewMode);

  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const [groupOpenOverrides, setGroupOpenOverrides] = useState<Record<string, boolean>>({});
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const { items: searchMatchedProjects, parsed } = useMemo(
    () => filterAndSortProjects(projects, query),
    [projects, query]
  );

  const filteredProjects = useMemo(() => {
    if (parsed.archived.length > 0) {
      return searchMatchedProjects;
    }
    return searchMatchedProjects.filter((project) =>
      showArchived ? project.isArchived : !project.isArchived
    );
  }, [searchMatchedProjects, parsed.archived.length, showArchived]);

  const scopeTotalCount = useMemo(() => {
    if (parsed.archived.length > 0) {
      return projects.length;
    }
    return projects.filter((project) =>
      showArchived ? project.isArchived : !project.isArchived
    ).length;
  }, [projects, parsed.archived.length, showArchived]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const proj of projects) {
      for (const tag of proj.tags) {
        if (tag.trim()) {
          tagSet.add(tag.trim());
        }
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [projects]);

  const visibleProjects = useMemo(
    () => filteredProjects.slice(0, visibleCount),
    [filteredProjects, visibleCount]
  );

  const dateField: 'updatedAt' | 'createdAt' =
    parsed.sortBy === 'created' ? 'createdAt' : 'updatedAt';

  const groupedVisibleRows = useMemo(() => {
    if (projectsViewMode !== 'rows' || parsed.sortBy === 'name') {
      return [];
    }
    return groupProjectsByDate(visibleProjects, dateField);
  }, [projectsViewMode, parsed.sortBy, visibleProjects, dateField]);

  const remainingCount = Math.max(0, filteredProjects.length - visibleProjects.length);

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setVisibleCount(BATCH_SIZE);
    setGroupOpenOverrides({});
  };

  const handleSwitchViewMode = (mode: 'rows' | 'cards') => {
    setProjectsViewMode(mode);
    setVisibleCount(BATCH_SIZE);
  };

  const handleToggleShowArchived = () => {
    setShowArchived((prev) => !prev);
    setVisibleCount(BATCH_SIZE);
    setGroupOpenOverrides({});
  };

  const handleToggleDateGroup = (groupKey: string, defaultExpanded: boolean) => {
    setGroupOpenOverrides((prev) => {
      const current = prev[groupKey] ?? defaultExpanded;
      return {
        ...prev,
        [groupKey]: !current,
      };
    });
  };

  const handleOpenCreate = () => {
    setEditingProject(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (project: Project) => {
    setEditingProject(project);
    setFormOpen(true);
  };

  const handleFormSubmit = (values: {
    name: string;
    description: string;
    status: ProjectStatus;
  }) => {
    if (editingProject) {
      updateProject(editingProject.id, values);
      setFormOpen(false);
      setEditingProject(null);
      return;
    }

    const created = createProject(values);
    setFormOpen(false);
    setEditingProject(null);
    openProject(created.id);
  };

  const handleConfirmDelete = (project: Project) => {
    deleteProject(project.id);
    setDeletingProject(null);
  };

  const hasQuery = query.trim().length > 0;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-app text-text-primary">
      <header className="flex h-12 w-full shrink-0 items-center justify-between gap-4 border-b border-border-subtle bg-chrome pr-3 select-none">
        <div className="flex h-full min-w-0 items-center gap-2">
          <BrandHeaderLink />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <ThemeSwitcher />
          <Divider orientation="vertical" className="mx-1" />
          <WindowControls />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[72.5rem] space-y-5 px-6 py-6">
          <section className="flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-border-subtle bg-panel px-5 py-4 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5 min-w-0">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-secondary"
              >
                <FolderKanban className="h-[1.125rem] w-[1.125rem]" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <h1 className="text-base tracking-tight text-text-primary">
                  Проекты Inventory Studio
                </h1>
                <p className="truncate text-xs text-text-secondary">
                  Среда проверки, анализа и сопоставления учётных реестров.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button variant="primary" size="md" onClick={handleOpenCreate}>
                <Plus className="h-4 w-4" />
                <span>Новый проект</span>
              </Button>
            </div>
          </section>

          {storageMessage && (
            <div
              role="status"
              className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning-text)]"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{storageMessage}</span>
              </div>
              {storageCorrupted && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={resetCorruptedStorage}
                  className="shrink-0"
                >
                  Восстановить демо-набор
                </Button>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <ProjectSearchBar
                value={query}
                hasActiveFilters={parsed.hasActiveFilters}
                availableTags={availableTags}
                onValueChange={handleQueryChange}
              />

              <div
                role="group"
                aria-label="Режим отображения проектов"
                className="flex h-9 items-center gap-1 shrink-0"
              >
                <IconButton
                  size="lg"
                  variant="ghost"
                  active={projectsViewMode === 'rows'}
                  label="Показать в виде строк"
                  aria-pressed={projectsViewMode === 'rows'}
                  onClick={() => handleSwitchViewMode('rows')}
                  className={cn(
                    'rounded-[var(--radius-sm)]',
                    projectsViewMode !== 'rows' &&
                      'text-text-muted hover:bg-panel/70 hover:text-text-primary'
                  )}
                  icon={<List className="h-[1.125rem] w-[1.125rem]" />}
                />
                <IconButton
                  size="lg"
                  variant="ghost"
                  active={projectsViewMode === 'cards'}
                  label="Показать в виде карточек"
                  aria-pressed={projectsViewMode === 'cards'}
                  onClick={() => handleSwitchViewMode('cards')}
                  className={cn(
                    'rounded-[var(--radius-sm)]',
                    projectsViewMode !== 'cards' &&
                      'text-text-muted hover:bg-panel/70 hover:text-text-primary'
                  )}
                  icon={<LayoutGrid className="h-[1.125rem] w-[1.125rem]" />}
                />

                <Divider orientation="vertical" className="mx-1" />

                <IconButton
                  size="lg"
                  variant="ghost"
                  active={showArchived}
                  label={showArchived ? 'Скрыть архивы и вернуться к проектам' : 'Архивы'}
                  aria-pressed={showArchived}
                  onClick={handleToggleShowArchived}
                  className={cn(
                    'rounded-[var(--radius-sm)]',
                    !showArchived && 'text-text-muted hover:bg-panel/70 hover:text-text-primary'
                  )}
                  icon={<Archive className="h-[1.125rem] w-[1.125rem]" />}
                />
              </div>
            </div>

            {parsed.warnings.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[0.6875rem] text-[var(--status-warning-text)]">
                {parsed.warnings.map((warning) => (
                  <span key={warning}>{warning}</span>
                ))}
              </div>
            )}
          </div>

          <section aria-label="Список проектов" className="space-y-2.5">
            {(projectsViewMode === 'cards' || filteredProjects.length === 0) && (
              <div className="flex h-7 items-center justify-between px-2.5 text-[0.8125rem] text-text-secondary">
                <span className="text-text-primary">{showArchived ? 'Архивы' : 'Проекты'}</span>
                <span className="font-mono text-[0.6875rem] tabular-nums text-text-muted">
                  {formatProjectsHeaderCount(filteredProjects.length, scopeTotalCount, hasQuery)}
                </span>
              </div>
            )}

            {filteredProjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-border-subtle bg-panel px-6 py-14 text-center shadow-[var(--shadow-sm)]">
                {showArchived && !hasQuery ? (
                  <Archive className="h-6 w-6 text-text-muted" />
                ) : (
                  <FolderPlus className="h-6 w-6 text-text-muted" />
                )}
                <p className="mt-3 text-[0.8125rem] text-text-primary">
                  {hasQuery
                    ? 'По этому запросу проекты не найдены'
                    : showArchived
                      ? 'Архивных проектов пока нет'
                      : 'Проектов пока нет'}
                </p>
                <p className="mt-1 max-w-md text-xs text-text-secondary">
                  {hasQuery
                    ? 'Проверьте текстовый запрос или сбросьте применённые квалификаторы.'
                    : showArchived
                      ? 'Перенести проект в архив можно через меню действий карточки или строки.'
                      : 'Создайте первый проект, чтобы перейти в рабочее пространство.'}
                </p>
                <div className="mt-4 flex items-center gap-2">
                  {hasQuery && (
                    <Button variant="secondary" size="sm" onClick={() => handleQueryChange('')}>
                      Сбросить запрос
                    </Button>
                  )}
                  {showArchived ? (
                    <Button variant="secondary" size="sm" onClick={handleToggleShowArchived}>
                      К активным проектам
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                      <Plus className="h-4 w-4" />
                      <span>Новый проект</span>
                    </Button>
                  )}
                </div>
              </div>
            ) : projectsViewMode === 'cards' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onOpen={openProject}
                    onEdit={handleOpenEdit}
                    onToggleFavorite={toggleFavorite}
                    onToggleArchived={toggleArchived}
                    onDelete={setDeletingProject}
                  />
                ))}
              </div>
            ) : parsed.sortBy === 'name' ? (
              <div className="space-y-2.5">
                <div className="flex h-7 items-center justify-between px-2.5 text-[0.8125rem] text-text-secondary">
                  <span className="text-text-primary">{showArchived ? 'Архивы' : 'Проекты'}</span>
                  <span className="font-mono text-[0.6875rem] tabular-nums text-text-muted">
                    {formatProjectsHeaderCount(filteredProjects.length, scopeTotalCount, hasQuery)}
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {visibleProjects.map((project) => (
                    <ProjectRow
                      key={project.id}
                      project={project}
                      showDate
                      onOpen={openProject}
                      onEdit={handleOpenEdit}
                      onToggleFavorite={toggleFavorite}
                      onToggleArchived={toggleArchived}
                      onDelete={setDeletingProject}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedVisibleRows.map((group, index) => {
                  const defaultExpanded = index === 0;
                  const isExpanded = groupOpenOverrides[group.key] ?? defaultExpanded;

                  return (
                    <div key={group.key} className="space-y-2.5">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => handleToggleDateGroup(group.key, defaultExpanded)}
                        className="focus-ring flex h-7 w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-sm)] px-2.5 text-left transition-colors hover:bg-panel-subtle/70"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-[0.8125rem] text-text-primary">
                            {group.dateLabel}
                          </span>
                          {group.weekdayLabel && (
                            <span className="text-xs text-text-muted">{group.weekdayLabel}</span>
                          )}
                        </span>

                        <span className="flex shrink-0 items-center gap-2 text-text-muted">
                          <span className="font-mono text-[0.6875rem] tabular-nums">
                            {formatRussianProjectsCount(group.items.length)}
                          </span>
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="flex flex-col gap-2">
                          {group.items.map((project) => (
                            <ProjectRow
                              key={project.id}
                              project={project}
                              dateField={dateField}
                              onOpen={openProject}
                              onEdit={handleOpenEdit}
                              onToggleFavorite={toggleFavorite}
                              onToggleArchived={toggleArchived}
                              onDelete={setDeletingProject}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {remainingCount > 0 && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="px-4 text-text-secondary hover:text-text-primary"
                  onClick={() => setVisibleCount((prev) => prev + BATCH_SIZE)}
                >
                  Показать ещё · осталось {formatRussianProjectsCount(remainingCount)}
                </Button>
              </div>
            )}
          </section>

          <footer className="flex items-center justify-between pt-2 text-[0.6875rem] text-text-muted">
            <span>Проекты сохраняются локально в текущем браузере.</span>
            {onOpenFoundation && (
              <button
                type="button"
                onClick={onOpenFoundation}
                className="focus-ring rounded-[4px] px-1.5 py-0.5 text-text-muted transition-colors hover:text-text-primary"
              >
                UI Foundation
              </button>
            )}
          </footer>
        </div>
      </main>

      <ProjectFormDialog
        open={formOpen}
        editingProject={editingProject}
        onOpenChange={(nextOpen) => {
          setFormOpen(nextOpen);
          if (!nextOpen) setEditingProject(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteProjectDialog
        project={deletingProject}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingProject(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
