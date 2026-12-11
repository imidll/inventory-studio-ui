import type { ReactNode } from 'react';
import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';

interface AlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  title: string;
  description: ReactNode;
  children?: ReactNode;
  footer: ReactNode;
}

export function AlertDialog({
  open,
  onOpenChange,
  icon,
  tone = 'default',
  title,
  description,
  children,
  footer,
}: AlertDialogProps) {
  return (
    <BaseAlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseAlertDialog.Portal>
        <BaseAlertDialog.Backdrop
          onClick={() => onOpenChange(false)}
          className={cn(
            'fixed inset-0 z-50 bg-[var(--bg-backdrop)]',
            'transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            'data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
            'data-[ending-style]:duration-150 data-[ending-style]:ease-in-out'
          )}
        />
        <BaseAlertDialog.Viewport
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onOpenChange(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <BaseAlertDialog.Popup
            className={cn(
              'w-full max-w-md rounded-[var(--radius-lg)] border border-border-default bg-elevated shadow-[var(--shadow-md)] outline-none',
              'transition-[opacity,transform,scale] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-95',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-95',
              'data-[ending-style]:duration-150 data-[ending-style]:ease-in-out'
            )}
          >
            <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {icon && (
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border [&_svg]:h-4 [&_svg]:w-4',
                        tone === 'danger'
                          ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                          : 'border-border-subtle bg-surface text-text-secondary'
                      )}
                    >
                      {icon}
                    </span>
                  )}
                  <BaseAlertDialog.Title className="truncate text-sm font-semibold text-text-bright">
                    {title}
                  </BaseAlertDialog.Title>
                </div>
                <BaseAlertDialog.Description className="text-xs leading-relaxed text-text-secondary">
                  {description}
                </BaseAlertDialog.Description>
                {children}
              </div>

              <BaseAlertDialog.Close
                render={
                  <IconButton
                    size="sm"
                    label="Закрыть окно"
                    icon={<X className="h-3.5 w-3.5" />}
                  />
                }
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-5 py-3">
              {footer}
            </div>
          </BaseAlertDialog.Popup>
        </BaseAlertDialog.Viewport>
      </BaseAlertDialog.Portal>
    </BaseAlertDialog.Root>
  );
}
