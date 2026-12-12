import type { ReactNode } from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cn } from '@/shared/lib/cn';

interface TabsProps {
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}

export function Tabs({ value, onValueChange, children, className }: TabsProps) {
  return (
    <BaseTabs.Root
      value={value}
      onValueChange={(next) => {
        if (typeof next === 'string') {
          onValueChange(next);
        }
      }}
      className={cn('w-full', className)}
    >
      {children}
    </BaseTabs.Root>
  );
}

export function TabsList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <BaseTabs.List
      className={cn(
        'relative inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-0.5',
        className
      )}
    >
      {children}
      <BaseTabs.Indicator
        className={cn(
          'pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[var(--radius-xs)] bg-panel border border-border-subtle shadow-[var(--shadow-sm)]',
          'transition-[transform,width] duration-[var(--duration-normal)] ease-[var(--ease-standard)]',
          'w-[var(--active-tab-width)] translate-x-[var(--active-tab-left)]'
        )}
      />
    </BaseTabs.List>
  );
}

export function TabsTab({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <BaseTabs.Tab
      value={value}
      className={cn(
        'focus-ring relative z-10 inline-flex h-[1.625rem] items-center justify-center gap-1.5 rounded-[var(--radius-xs)] px-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer select-none',
        'transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
        'text-text-secondary hover:text-text-primary data-[active]:text-text-primary',
        className
      )}
    >
      {children}
    </BaseTabs.Tab>
  );
}

export function TabsPanel({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <BaseTabs.Panel value={value} className={cn('focus-ring pt-3', className)}>
      {children}
    </BaseTabs.Panel>
  );
}
