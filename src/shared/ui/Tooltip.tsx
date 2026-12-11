import type { ReactElement, ReactNode } from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cn } from '@/shared/lib/cn';

export function TooltipProvider({
  children,
  delay = 600,
  timeout = 0,
}: {
  children: ReactNode;
  delay?: number;
  timeout?: number;
}) {
  return (
    <BaseTooltip.Provider delay={delay} timeout={timeout}>
      {children}
    </BaseTooltip.Provider>
  );
}

interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  sideOffset?: number;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  sideOffset = 6,
}: TooltipProps) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={sideOffset} className="z-50">
          <BaseTooltip.Popup
            className={cn(
              'rounded-[var(--radius-sm)] border border-border-default bg-elevated px-2 py-1 text-[11px] font-medium text-text-primary shadow-[var(--shadow-md)]',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-95',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-95'
            )}
          >
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
