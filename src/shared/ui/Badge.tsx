import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

type BadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  monospace?: boolean;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-surface text-text-secondary border-border-subtle',
  accent: 'bg-accent-subtle text-accent border-accent-border',
  success:
    'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
  warning:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border-[var(--status-danger-border)]',
};

export function Badge({
  children,
  variant = 'neutral',
  monospace = false,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap shrink-0',
        monospace && 'font-mono tabular-nums',
        variantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
