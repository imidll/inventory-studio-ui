import { Check, ChevronDown } from 'lucide-react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { cn } from '@/shared/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Выберите значение',
  disabled = false,
  compact = false,
  ariaLabel,
  className,
}: SelectProps) {
  const selectedLabel = options.find((opt) => opt.value === value)?.label;

  return (
    <BaseSelect.Root
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next === 'string') {
          onValueChange(next);
        }
      }}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        className={cn(
          'focus-ring inline-flex shrink-0 items-center justify-between border border-border-default bg-panel text-text-primary shadow-[var(--shadow-sm)]',
          compact
            ? 'h-6 w-auto gap-1 rounded-[var(--radius-xs)] px-1.5 text-[0.6875rem]'
            : 'h-[var(--control-md)] w-full gap-2 rounded-[var(--radius-sm)] px-2.5 text-[0.8125rem]',
          'transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
          'cursor-pointer hover:border-border-strong hover:bg-surface/40',
          'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
          className
        )}
      >
        <BaseSelect.Value className="truncate">
          {() => selectedLabel ?? <span className="text-text-muted">{placeholder}</span>}
        </BaseSelect.Value>
        <BaseSelect.Icon className="text-text-muted shrink-0">
          <ChevronDown className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={compact ? 4 : 6} alignItemWithTrigger={false} className="z-50">
          <BaseSelect.Popup
            className={cn(
              'min-w-[var(--anchor-width)] overflow-hidden border border-border-default bg-elevated shadow-[var(--shadow-md)]',
              compact ? 'rounded-[var(--radius-sm)] p-0.5' : 'rounded-[var(--radius-md)] p-1',
              'transition-[opacity,transform,scale] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:scale-98',
              'data-[ending-style]:opacity-0 data-[ending-style]:scale-98'
            )}
          >
            <BaseSelect.List className="max-h-60 overflow-y-auto outline-none">
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  className={cn(
                    'flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] text-text-primary outline-none select-none',
                    compact ? 'gap-2 px-2 py-1 text-[0.6875rem]' : 'gap-3 px-2 py-1.5 text-[0.8125rem]',
                    'text-text-secondary data-[highlighted]:bg-surface data-[highlighted]:text-text-primary data-[selected]:text-text-primary'
                  )}
                >
                  <div className="flex min-w-0 flex-col">
                    <BaseSelect.ItemText className="truncate">{opt.label}</BaseSelect.ItemText>
                    {opt.hint && (
                      <span className="truncate text-[0.6875rem] text-text-muted">{opt.hint}</span>
                    )}
                  </div>
                  <BaseSelect.ItemIndicator className="text-accent shrink-0">
                    <Check className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
