import {
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type WheelEvent,
} from 'react';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

export interface TabMenuItem {
  id: string;
  title: string;
  tooltip?: string;
  icon: ReactNode;
  isActive: boolean;
  isDirty?: boolean;
  isMissing?: boolean;
}

interface TabItemProps {
  item: TabMenuItem;
  draggable?: boolean;
  onSelect: () => void;
  onClose: () => void;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}

function TabItem({
  item,
  draggable = false,
  onSelect,
  onClose,
  onDragStart,
  onDragEnd,
}: TabItemProps) {
  const { title, tooltip, icon, isActive, isDirty = false, isMissing = false } = item;

  return (
    <div
      role="presentation"
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
        }
      }}
      onAuxClick={(e: ReactMouseEvent<HTMLDivElement>) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        'group flex h-9 max-w-[14.375rem] min-w-[7.5rem] shrink-0 items-center gap-1.5 border-r border-border-subtle px-2.5',
        isActive
          ? 'bg-panel text-text-primary shadow-[inset_0_-2px_0_0_var(--accent-default)]'
          : 'bg-panel-subtle text-text-muted hover:bg-surface/65 hover:text-text-secondary'
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        title={tooltip ?? `${title}${isDirty ? ' (есть несохранённые изменения — Ctrl + S)' : ''}`}
        onClick={onSelect}
        className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
      >
        {icon}
        <span className={cn('truncate text-xs', isMissing && 'line-through text-text-muted')}>
          {title}
        </span>
      </button>

      <button
        type="button"
        aria-label={
          isDirty
            ? `Есть несохранённые изменения в ${title} — закрыть вкладку`
            : `Закрыть вкладку ${title}`
        }
        title={isDirty ? 'Есть несохранённые изменения (Ctrl + S) · Закрыть' : 'Закрыть вкладку'}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="focus-ring group/close flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
      >
        {isDirty ? (
          <>
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-accent group-hover/close:hidden"
            />
            <X className="hidden h-3 w-3 group-hover/close:block" />
          </>
        ) : (
          <X className="h-3 w-3 opacity-70 group-hover:opacity-100" />
        )}
      </button>
    </div>
  );
}

interface TabMenuProps {
  ariaLabel: string;
  items: TabMenuItem[];
  emptyLabel?: string;
  actions?: ReactNode;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onTabDragStart?: (event: DragEvent<HTMLDivElement>, id: string) => void;
  onTabDragEnd?: () => void;
  canAcceptDrop?: (event: DragEvent<HTMLDivElement>) => boolean;
  onTabBarDrop?: (event: DragEvent<HTMLDivElement>) => void;
}

export function TabMenu({
  ariaLabel,
  items,
  emptyLabel = 'Нет открытых вкладок',
  actions,
  onSelect,
  onClose,
  onTabDragStart,
  onTabDragEnd,
  canAcceptDrop,
  onTabBarDrop,
}: TabMenuProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleTabBarWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (event.deltaY !== 0) {
      event.currentTarget.scrollLeft += event.deltaY;
    }
  };

  return (
    <div
      onDragOver={(event) => {
        if (!canAcceptDrop || !onTabBarDrop) return;
        if (canAcceptDrop(event)) {
          event.preventDefault();
          event.stopPropagation();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(event) => {
        setIsDragOver(false);
        if (!canAcceptDrop || !onTabBarDrop) return;
        if (canAcceptDrop(event)) {
          event.preventDefault();
          event.stopPropagation();
          onTabBarDrop(event);
        }
      }}
      className={cn(
        'flex h-9 shrink-0 items-center justify-between border-b border-border-subtle bg-panel-subtle transition-colors',
        isDragOver && 'bg-accent/15 shadow-[inset_0_-2px_0_0_var(--accent-default)]'
      )}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        onWheel={handleTabBarWheel}
        className="no-scrollbar flex h-full min-w-0 flex-1 items-center overflow-x-auto"
      >
        {items.length === 0 ? (
          <div className="px-3.5 text-xs text-text-muted">{emptyLabel}</div>
        ) : (
          items.map((item) => (
            <TabItem
              key={item.id}
              item={item}
              draggable={Boolean(onTabDragStart)}
              onSelect={() => onSelect(item.id)}
              onClose={() => onClose(item.id)}
              onDragStart={
                onTabDragStart ? (event) => onTabDragStart(event, item.id) : undefined
              }
              onDragEnd={onTabDragEnd}
            />
          ))
        )}
      </div>

      {actions && (
        <div className="flex h-full shrink-0 items-center gap-1 border-l border-border-subtle/70 px-1.5">
          {actions}
        </div>
      )}
    </div>
  );
}
