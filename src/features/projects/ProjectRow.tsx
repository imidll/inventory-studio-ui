import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import type { Project } from '@/entities/project/types';
import {
  formatAuditDate,
  formatMetricCount,
  formatProjectRowShortDate,
  formatProjectRowTime,
} from '@/features/projects/dateGroups';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';

interface ProjectRowProps {
  project: Project;
  dateField?: 'updatedAt' | 'createdAt';
  showDate?: boolean;
  onOpen: (projectId: string) => void;
  onEdit: (project: Project) => void;
  onToggleFavorite: (projectId: string) => void;
  onToggleArchived: (projectId: string) => void;
  onDelete: (project: Project) => void;
}

export function ProjectRow({
  project,
  dateField = 'updatedAt',
  showDate = false,
  onOpen,
  onEdit,
  onToggleFavorite,
  onToggleArchived,
  onDelete,
}: ProjectRowProps) {
  const dateIso = project[dateField];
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
        'focus-ring group flex h-[64px] items-center justify-between gap-4 rounded-[var(--radius-md)] border border-border-subtle bg-panel px-4 text-left shadow-[var(--shadow-sm)] outline-none',
        'cursor-pointer transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
        'hover:border-border-default hover:bg-panel-subtle'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span
          className={cn(
            'shrink-0 font-mono tabular-nums text-text-muted',
            showDate ? 'w-24 text-[11px]' : 'w-11 text-xs'
          )}
        >
          {showDate ? formatProjectRowShortDate(dateIso) : formatProjectRowTime(dateIso)}
        </span>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex h-5 min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-medium leading-5 text-text-primary group-hover:text-text-bright">
              {project.name}
            </span>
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
          </div>
          <p
            className={cn(
              'h-4 truncate text-xs leading-4',
              project.description ? 'text-text-secondary' : 'text-text-muted'
            )}
          >
            {project.description || 'Без описания'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-5">
        <div className="hidden lg:grid lg:w-[320px] lg:grid-cols-4 lg:gap-3">
          <div className="min-w-0">
            <div className="truncate text-[10px] leading-3.5 text-text-muted">Источники</div>
            <div className="text-xs font-semibold leading-4 tabular-nums text-text-primary">
              {formatMetricCount(metrics.sourcesCount)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] leading-3.5 text-text-muted">Строки</div>
            <div className="text-xs font-semibold leading-4 tabular-nums text-text-primary">
              {formatMetricCount(metrics.rowsCount)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] leading-3.5 text-text-muted">Замечания</div>
            <div className={cn('text-xs font-semibold leading-4 tabular-nums', remarksColorClass)}>
              {formatMetricCount(metrics.remarksCount)}
            </div>
          </div>
          <div className="min-w-0 text-right">
            <div className="truncate text-[10px] leading-3.5 text-text-muted">Проверка</div>
            <div
              className={cn(
                'text-[11px] font-medium leading-4 tabular-nums',
                metrics.lastAuditAt ? 'text-text-primary' : 'text-text-muted'
              )}
            >
              {formatAuditDate(metrics.lastAuditAt)}
            </div>
          </div>
        </div>

        <div
          className="flex w-[60px] items-center justify-end gap-1"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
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
    </div>
  );
}
