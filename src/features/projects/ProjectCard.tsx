import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import type { Project } from '@/entities/project/types';
import { formatAuditDate, formatMetricCount } from '@/features/projects/dateGroups';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';

interface ProjectCardProps {
  project: Project;
  onOpen: (projectId: string) => void;
  onEdit: (project: Project) => void;
  onToggleFavorite: (projectId: string) => void;
  onToggleArchived: (projectId: string) => void;
  onDelete: (project: Project) => void;
}

export function ProjectCard({
  project,
  onOpen,
  onEdit,
  onToggleFavorite,
  onToggleArchived,
  onDelete,
}: ProjectCardProps) {
  const { metrics } = project;
  const remarksColorClass =
    metrics.criticalRemarksCount > 0
      ? 'text-[var(--status-danger-text)]'
      : metrics.remarksCount > 0
        ? 'text-[var(--status-warning-text)]'
        : 'text-text-primary';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(project.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(project.id);
        }
      }}
      className={cn(
        'focus-ring group flex h-[188px] flex-col justify-between rounded-[var(--radius-lg)] border border-border-subtle bg-panel p-4 text-left shadow-[var(--shadow-sm)] outline-none',
        'cursor-pointer transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
        'hover:border-border-default hover:bg-panel-subtle'
      )}
    >
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="h-[36px] min-w-0 flex-1 overflow-hidden">
            <span className="line-clamp-2 break-words text-[13px] font-medium leading-[18px] text-text-primary group-hover:text-text-bright">
              {project.name}
            </span>
          </div>

          <div
            className="flex h-7 items-center gap-1 shrink-0"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {project.isArchived && (
              <span className="shrink-0 rounded-[4px] border border-border-subtle bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">
                Архив
              </span>
            )}
            {project.isDemo && (
              <span className="shrink-0 rounded-[4px] border border-border-subtle bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">
                Демо
              </span>
            )}

            <IconButton
              size="sm"
              variant="ghost"
              label={project.isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              aria-pressed={project.isFavorite}
              icon={
                <Star
                  className={cn(
                    'h-4 w-4',
                    project.isFavorite
                      ? 'fill-current text-[var(--status-warning-dot)]'
                      : 'text-text-muted'
                  )}
                />
              }
              onClick={() => onToggleFavorite(project.id)}
            />

            <Menu
              align="end"
              trigger={
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={`Действия для проекта «${project.name}»`}
                  icon={<MoreHorizontal className="h-4 w-4" />}
                />
              }
            >
              <MenuItem
                icon={<Pencil className="h-4 w-4" />}
                onClick={() => onEdit(project)}
              >
                Редактировать
              </MenuItem>
              <MenuItem
                icon={
                  project.isArchived ? (
                    <ArchiveRestore className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )
                }
                onClick={() => onToggleArchived(project.id)}
              >
                {project.isArchived ? 'Вернуть из архива' : 'В архив'}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                destructive
                disabled={project.isFavorite}
                title={
                  project.isFavorite ? 'Нельзя удалить проект из избранного' : undefined
                }
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => {
                  if (!project.isFavorite) {
                    onDelete(project);
                  }
                }}
              >
                Удалить
              </MenuItem>
            </Menu>
          </div>
        </div>

        <p
          className={cn(
            'h-[36px] overflow-hidden text-xs leading-[18px] line-clamp-2 break-words',
            project.description ? 'text-text-secondary' : 'text-text-muted'
          )}
        >
          {project.description || 'Без описания'}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 pt-2">
        <div className="min-w-0">
          <div className="truncate text-[11px] leading-4 text-text-muted">Источники</div>
          <div className="text-[13px] font-semibold leading-5 tabular-nums text-text-primary">
            {formatMetricCount(metrics.sourcesCount)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="truncate text-[11px] leading-4 text-text-muted">Строки</div>
          <div className="text-[13px] font-semibold leading-5 tabular-nums text-text-primary">
            {formatMetricCount(metrics.rowsCount)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="truncate text-[11px] leading-4 text-text-muted">Замечания</div>
          <div className={cn('text-[13px] font-semibold leading-5 tabular-nums', remarksColorClass)}>
            {formatMetricCount(metrics.remarksCount)}
          </div>
          <div
            className={cn(
              'h-3.5 truncate text-[11px] leading-3.5 tabular-nums',
              metrics.criticalRemarksCount > 0
                ? 'text-[var(--status-danger-text)]'
                : 'text-text-muted'
            )}
          >
            {metrics.remarksCount > 0 ? `${formatMetricCount(metrics.criticalRemarksCount)} крит.` : ''}
          </div>
        </div>

        <div className="min-w-0 text-right">
          <div className="truncate text-[11px] leading-4 text-text-muted">Проверка</div>
          <div
            className={cn(
              'text-[12px] font-medium leading-5 tabular-nums',
              metrics.lastAuditAt ? 'text-text-primary' : 'text-text-muted'
            )}
          >
            {formatAuditDate(metrics.lastAuditAt)}
          </div>
        </div>
      </div>
    </div>
  );
}
