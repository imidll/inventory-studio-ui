import { forwardRef } from 'react';
import { Button as BaseButton, type ButtonProps as BaseButtonProps } from '@base-ui/react/button';
import { cn } from '@/shared/lib/cn';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'plain';
type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends Omit<BaseButtonProps, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  active?: boolean;
  className?: string;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-white border border-transparent hover:bg-accent-hover active:bg-accent-active',
  accent:
    'bg-accent text-white border border-transparent hover:bg-accent-hover active:bg-accent-active',
  secondary:
    'bg-panel text-text-primary border border-border-default hover:bg-surface hover:border-border-strong active:bg-surface-active',
  ghost:
    'bg-transparent text-text-secondary border border-transparent hover:bg-surface hover:text-text-primary active:bg-surface-active',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border border-[var(--status-danger-border)] hover:brightness-95 active:brightness-90',
  plain: '',
};

const activeButtonClass =
  'bg-accent-subtle text-accent border border-accent-border hover:bg-accent-subtle hover:text-accent';

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-[var(--control-sm)] px-2.5 text-xs gap-1.5 rounded-[var(--radius-sm)]',
  md: 'h-[var(--control-md)] px-3 text-[13px] gap-2 rounded-[var(--radius-sm)]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'secondary',
      size = 'md',
      iconOnly = false,
      active = false,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <BaseButton
        ref={ref}
        type={type}
        className={cn(
          'focus-ring inline-flex items-center justify-center font-medium whitespace-nowrap shrink-0 select-none [&_svg]:shrink-0',
          'transition-[background-color,border-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
          'cursor-pointer data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45',
          active ? activeButtonClass : variantClasses[variant],
          iconOnly ? 'p-0 rounded-[var(--radius-sm)]' : sizeClasses[size],
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = 'Button';
