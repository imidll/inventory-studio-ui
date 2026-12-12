import type { ReactElement, ReactNode } from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { cn } from '@/shared/lib/cn';

interface MenuProps {
  trigger: ReactElement;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  className?: string;
}

export function Menu({
  trigger,
  children,
  align = 'end',
  sideOffset = 6,
  className,
}: MenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner align={align} sideOffset={sideOffset} className="z-50">
          <BaseMenu.Popup
            className={cn(
              'min-w-44 rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-98',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-98',
              className
            )}
          >
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

interface MenuItemProps {
  children: ReactNode;
  icon?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
}

export function MenuItem({
  children,
  icon,
  destructive = false,
  disabled = false,
  title,
  onClick,
}: MenuItemProps) {
  return (
    <BaseMenu.Item
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] px-2 py-1.5 text-[0.8125rem] outline-none select-none',
        'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45',
        destructive
          ? 'text-[var(--status-danger-text)] data-[highlighted]:bg-[var(--status-danger-bg)]'
          : 'text-text-primary data-[highlighted]:bg-surface'
      )}
    >
      {icon && <span className="shrink-0 opacity-85">{icon}</span>}
      <span className="truncate">{children}</span>
    </BaseMenu.Item>
  );
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="my-1 h-px bg-border-subtle" />;
}
