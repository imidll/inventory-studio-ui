import type { ReactNode } from 'react';
import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

type ContextMenuAnchor =
  | Element
  | { getBoundingClientRect: () => DOMRect }
  | null
  | undefined;

interface ControlledContextMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor?: ContextMenuAnchor;
  finalFocus?: boolean;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
}

export function ControlledContextMenu({
  open,
  onOpenChange,
  anchor,
  finalFocus,
  trigger,
  children,
  className,
  triggerClassName,
}: ControlledContextMenuProps) {
  return (
    <BaseContextMenu.Root open={open} onOpenChange={onOpenChange}>
      <BaseContextMenu.Trigger
        render={
          <div
            className={cn(
              'flex min-h-0 flex-1 flex-col overflow-hidden outline-none',
              triggerClassName
            )}
          />
        }
      >
        {trigger}
      </BaseContextMenu.Trigger>
      <BaseContextMenu.Portal>
        <BaseContextMenu.Positioner
          {...(anchor ? { anchor } : {})}
          sideOffset={2}
          align="start"
          collisionPadding={8}
          className="z-50"
        >
          <BaseContextMenu.Popup
            finalFocus={finalFocus}
            className={cn(
              'min-w-48 max-w-64 rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-98',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-98',
              className
            )}
          >
            {children}
          </BaseContextMenu.Popup>
        </BaseContextMenu.Positioner>
      </BaseContextMenu.Portal>
    </BaseContextMenu.Root>
  );
}

interface ContextMenuItemProps {
  children: ReactNode;
  icon?: ReactNode;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
}

export function ContextMenuItem({
  children,
  icon,
  shortcut,
  destructive = false,
  disabled = false,
  title,
  onClick,
}: ContextMenuItemProps) {
  return (
    <BaseContextMenu.Item
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(
        'flex h-7 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-xs)] px-2 text-xs outline-none select-none',
        'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45',
        destructive
          ? 'text-[var(--status-danger-text)] data-[highlighted]:bg-[var(--status-danger-bg)]'
          : 'text-text-primary data-[highlighted]:bg-surface'
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0 opacity-85 [&_svg]:h-3.5 [&_svg]:w-3.5">{icon}</span>}
        <span className="truncate">{children}</span>
      </span>
      {shortcut && (
        <span className="shrink-0 font-mono text-[0.625rem] text-text-muted">{shortcut}</span>
      )}
    </BaseContextMenu.Item>
  );
}

export function ContextMenuSeparator() {
  return <BaseContextMenu.Separator className="my-1 h-px bg-border-subtle" />;
}

export function ContextMenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="truncate px-2 py-1 text-[0.625rem] tracking-wide text-text-muted uppercase select-none">
      {children}
    </div>
  );
}

interface ContextMenuSubmenuProps {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}

export function ContextMenuSubmenu({
  label,
  icon,
  disabled = false,
  children,
}: ContextMenuSubmenuProps) {
  return (
    <BaseContextMenu.SubmenuRoot>
      <BaseContextMenu.SubmenuTrigger
        disabled={disabled}
        className={cn(
          'flex h-7 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-xs)] px-2 text-xs text-text-primary outline-none select-none',
          'data-[highlighted]:bg-surface data-[popup-open]:bg-surface data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45'
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon && <span className="shrink-0 opacity-85 [&_svg]:h-3.5 [&_svg]:w-3.5">{icon}</span>}
          <span className="truncate">{label}</span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-muted" />
      </BaseContextMenu.SubmenuTrigger>
      <BaseContextMenu.Portal>
        <BaseContextMenu.Positioner
          sideOffset={2}
          alignOffset={-4}
          collisionPadding={8}
          className="z-50"
        >
          <BaseContextMenu.Popup
            className={cn(
              'max-h-72 min-w-44 max-w-64 overflow-y-auto rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-98',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-98'
            )}
          >
            {children}
          </BaseContextMenu.Popup>
        </BaseContextMenu.Positioner>
      </BaseContextMenu.Portal>
    </BaseContextMenu.SubmenuRoot>
  );
}
