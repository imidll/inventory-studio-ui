import type { ReactElement, ReactNode } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';

type DialogSize = 'md' | 'lg' | 'xl';

const dialogSizeClasses: Record<DialogSize, string> = {
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
};

interface DialogProps {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  icon?: ReactNode;
  title: string;
  description?: string;
  hideHeader?: boolean;
  size?: DialogSize;
  popupClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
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
  hideHeader = false,
  size = 'md',
  popupClassName,
  bodyClassName,
  footerClassName,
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
              'flex w-full flex-col rounded-[var(--radius-lg)] border border-border-default bg-elevated shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-95',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-95',
              'data-[ending-style]:duration-150 data-[ending-style]:ease-in-out',
              dialogSizeClasses[size],
              popupClassName
            )}
          >
            {hideHeader ? (
              <BaseDialog.Title className="sr-only">{title}</BaseDialog.Title>
            ) : (
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border-subtle px-5 py-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {icon && (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-surface text-text-secondary [&_svg]:h-4 [&_svg]:w-4">
                        {icon}
                      </span>
                    )}
                    <BaseDialog.Title className="truncate text-sm text-text-primary">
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
            )}

            <div className={cn('min-h-0 px-5 py-4', bodyClassName)}>{children}</div>

            {footer && (
              <div
                className={cn(
                  'flex shrink-0 items-center justify-end gap-2 border-t border-border-subtle px-4 py-3',
                  footerClassName
                )}
              >
                {footer}
              </div>
            )}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
