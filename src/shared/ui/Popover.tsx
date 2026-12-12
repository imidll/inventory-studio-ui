import type { ReactElement, ReactNode } from 'react';
import { Popover as BasePopover } from '@base-ui/react/popover';
import { cn } from '@/shared/lib/cn';

interface PopoverProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: ReactElement;
  title?: string;
  description?: string;
  children: ReactNode;
  sideOffset?: number;
  align?: 'start' | 'center' | 'end';
  popupClassName?: string;
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  sideOffset = 6,
  align = 'start',
  popupClassName,
}: PopoverProps) {
  return (
    <BasePopover.Root open={open} onOpenChange={onOpenChange}>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner sideOffset={sideOffset} align={align} className="z-50">
          <BasePopover.Popup
            className={cn(
              'w-72 rounded-[var(--radius-md)] border border-border-default bg-elevated p-3.5 shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-98',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-98',
              popupClassName
            )}
          >
            {(title || description) && (
              <div className="mb-2.5 space-y-0.5">
                {title && (
                  <BasePopover.Title className="text-[0.8125rem] text-text-primary">
                    {title}
                  </BasePopover.Title>
                )}
                {description && (
                  <BasePopover.Description className="text-xs text-text-secondary">
                    {description}
                  </BasePopover.Description>
                )}
              </div>
            )}
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
