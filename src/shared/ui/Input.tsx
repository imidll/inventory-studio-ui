import { forwardRef } from 'react';
import { Input as BaseInput, type InputProps as BaseInputProps } from '@base-ui/react/input';
import { cn } from '@/shared/lib/cn';

interface InputProps extends Omit<BaseInputProps, 'className'> {
  monospace?: boolean;
  invalid?: boolean;
  active?: boolean;
  className?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    { className, monospace = false, invalid = false, active = false, autoComplete = 'off', ...props },
    ref
  ) => {
    return (
      <BaseInput
        ref={ref}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        className={cn(
          'h-[var(--control-md)] w-full rounded-[var(--radius-sm)] border bg-panel px-2.5 text-[0.8125rem] text-text-primary placeholder:text-text-muted outline-none',
          'transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
          'data-[disabled]:cursor-not-allowed data-[disabled]:bg-surface data-[disabled]:opacity-55',
          invalid
            ? 'border-[var(--status-danger-border)] focus:border-[var(--status-danger-text)]'
            : active
              ? 'border-accent hover:border-accent focus:border-accent'
              : 'border-border-default hover:border-border-strong focus:border-accent',
          monospace && 'font-mono text-xs tabular-nums',
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';
