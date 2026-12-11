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
  ariaLabel?: string;
  className?: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Выберите значение',
  disabled = false,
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
          'focus-ring inline-flex h-[var(--control-md)] w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border-default bg-panel px-2.5 text-[13px] text-text-primary shadow-[var(--shadow-sm)]',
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
          <ChevronDown className="h-3.5 w-3.5" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
          <BaseSelect.Popup
            className={cn(
              'min-w-[var(--anchor-width)] overflow-hidden rounded-[var(--radius-md)] border border-border-default bg-elevated p-1 shadow-[var(--shadow-md)]',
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
                    'flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-xs)] px-2 py-1.5 text-[13px] text-text-primary outline-none select-none',
                    'data-[highlighted]:bg-surface data-[selected]:font-medium'
                  )}
                >
                  <div className="flex min-w-0 flex-col">
                    <BaseSelect.ItemText className="truncate">{opt.label}</BaseSelect.ItemText>
                    {opt.hint && (
                      <span className="truncate text-[11px] text-text-muted">{opt.hint}</span>
                    )}
                  </div>
                  <BaseSelect.ItemIndicator className="text-accent shrink-0">
                    <Check className="h-3.5 w-3.5" />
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
