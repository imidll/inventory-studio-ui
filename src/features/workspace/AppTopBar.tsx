import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import type { Project } from '@/entities/project/types';
import { cn } from '@/shared/lib/cn';
import { BrandHeaderLink } from '@/shared/ui/BrandHeaderLink';
import { Divider } from '@/shared/ui/Divider';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { ThemeSwitcher } from '@/shared/ui/ThemeSwitcher';
import { WindowControls } from '@/shared/ui/WindowControls';

interface AppTopBarProps {
  project: Project;
  explorerVisible: boolean;
  inspectorVisible: boolean;
  inspectorDisabled?: boolean;
  bottomPanelVisible: boolean;
  onGoHome: () => void;
  onEditProject: () => void;
  onToggleFavorite: () => void;
  onToggleArchived: () => void;
  onDeleteProject: () => void;
  onToggleExplorer: () => void;
  onToggleInspector: () => void;
  onToggleBottomPanel: () => void;
}

export function AppTopBar({
  project,
  explorerVisible,
  inspectorVisible,
  inspectorDisabled = false,
  bottomPanelVisible,
  onGoHome,
  onEditProject,
  onToggleFavorite,
  onToggleArchived,
  onDeleteProject,
  onToggleExplorer,
  onToggleInspector,
  onToggleBottomPanel,
}: AppTopBarProps) {
  return (
    <header className="flex h-12 w-full shrink-0 items-center justify-between gap-4 border-b border-border-subtle bg-chrome pr-3 select-none">
      <div className="flex h-full min-w-0 flex-1 items-center gap-2">
        <BrandHeaderLink onGoHome={onGoHome} />

        <Divider orientation="vertical" className="mx-0.5" />

        <Menu
          align="start"
          trigger={
            <button
              type="button"
              aria-label={`Меню проекта «${project.name}»`}
              className="focus-ring inline-flex h-8 max-w-[16.25rem] shrink-0 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-[0.8125rem] text-text-primary transition-colors hover:bg-surface/60"
            >
              {project.isFavorite && (
                <Star className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--status-warning-dot)]" />
              )}
              <span className="truncate">{project.name}</span>
              {project.isArchived && (
                <span className="shrink-0 rounded-[var(--radius-xs)] border border-border-subtle bg-surface px-1.5 py-px text-[0.625rem] text-text-muted">
                  Архив
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            </button>
          }
        >
          <MenuItem icon={<Pencil className="h-4 w-4" />} onClick={onEditProject}>
            Редактировать
          </MenuItem>
          <MenuItem
            icon={
              <Star
                className={cn(
                  'h-4 w-4',
                  project.isFavorite && 'fill-current text-[var(--status-warning-dot)]'
                )}
              />
            }
            onClick={onToggleFavorite}
          >
            {project.isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          </MenuItem>
          <MenuItem
            icon={
              project.isArchived ? (
                <ArchiveRestore className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )
            }
            onClick={onToggleArchived}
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
                onDeleteProject();
              }
            }}
          >
            Удалить проект
          </MenuItem>
        </Menu>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <IconButton
          size="md"
          variant="ghost"
          active={explorerVisible}
          label={explorerVisible ? 'Скрыть проводник' : 'Показать проводник'}
          aria-pressed={explorerVisible}
          tooltipSide="bottom"
          onClick={onToggleExplorer}
          className="rounded-[0.4375rem]"
          icon={<PanelLeft className="h-[1.125rem] w-[1.125rem]" />}
        />

        <IconButton
          size="md"
          variant="ghost"
          active={bottomPanelVisible}
          label={bottomPanelVisible ? 'Скрыть нижнюю панель' : 'Показать нижнюю панель'}
          aria-pressed={bottomPanelVisible}
          tooltipSide="bottom"
          onClick={onToggleBottomPanel}
          className="rounded-[0.4375rem]"
          icon={<PanelBottom className="h-[1.125rem] w-[1.125rem]" />}
        />

        <IconButton
          size="md"
          variant="ghost"
          active={inspectorVisible}
          disabled={inspectorDisabled}
          label={
            inspectorDisabled
              ? 'Выберите папку, файл, лист или строку для открытия инспектора'
              : inspectorVisible
                ? 'Скрыть инспектор'
                : 'Показать инспектор'
          }
          aria-pressed={inspectorVisible}
          tooltipSide="bottom"
          onClick={onToggleInspector}
          className="rounded-[0.4375rem]"
          icon={<PanelRight className="h-[1.125rem] w-[1.125rem]" />}
        />

        <Divider orientation="vertical" className="mx-1" />

        <ThemeSwitcher />

        <Divider orientation="vertical" className="mx-1" />

        <WindowControls
          onCloseAction={onGoHome}
          closeLabel="Закрыть проект и вернуться к списку"
        />
      </div>
    </header>
  );
}
