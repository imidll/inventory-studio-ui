import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/shared/lib/cn';

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid = false, rows = 3, autoComplete = 'off', ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        rows={rows}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        className={cn(
          'h-[4.75rem] w-full resize-none overflow-hidden rounded-[var(--radius-sm)] border bg-panel px-2.5 py-2 text-[0.8125rem] leading-[1.125rem] text-text-primary placeholder:text-text-muted outline-none',
          'transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
          'disabled:cursor-not-allowed disabled:bg-surface disabled:opacity-55',
          invalid
            ? 'border-[var(--status-danger-border)] focus:border-[var(--status-danger-text)]'
            : 'border-border-default hover:border-border-strong focus:border-accent',
          className
        )}
        {...props}
      />
    );
  }
);

Textarea.displayName = 'Textarea';
