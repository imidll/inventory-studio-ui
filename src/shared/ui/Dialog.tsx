import type { ReactElement, ReactNode } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';

interface DialogProps {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  icon?: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({
  trigger,
  open,
  onOpenChange,
  icon,
  title,
  description,
  children,
  footer,
}: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <BaseDialog.Trigger render={trigger} />}
      <BaseDialog.Portal>
        <BaseDialog.Backdrop
          className={cn(
            'fixed inset-0 z-50 bg-[var(--bg-backdrop)]',
            'transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            'data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
            'data-[ending-style]:duration-150 data-[ending-style]:ease-in-out'
          )}
        />
        <BaseDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <BaseDialog.Popup
            className={cn(
              'w-full max-w-md rounded-[var(--radius-lg)] border border-border-default bg-elevated shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-95',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-95',
              'data-[ending-style]:duration-150 data-[ending-style]:ease-in-out'
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-border-subtle px-5 py-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {icon && (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-surface text-text-secondary [&_svg]:h-4 [&_svg]:w-4">
                      {icon}
                    </span>
                  )}
                  <BaseDialog.Title className="truncate text-sm font-semibold text-text-bright">
                    {title}
                  </BaseDialog.Title>
                </div>
                {description && (
                  <BaseDialog.Description className="text-xs leading-relaxed text-text-secondary">
                    {description}
                  </BaseDialog.Description>
                )}
              </div>
              <BaseDialog.Close
                render={
                  <IconButton
                    size="sm"
                    label="Закрыть окно"
                    icon={<X className="h-3.5 w-3.5" />}
                  />
                }
              />
            </div>

            <div className="px-5 py-4">{children}</div>

            {footer && (
              <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-4 py-3">
                {footer}
              </div>
            )}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
