import { useId } from 'react';
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { cn } from '@/shared/lib/cn';

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
}: SwitchProps) {
  const id = useId();

  return (
    <div className="flex items-start justify-between gap-4">
      <label
        htmlFor={id}
        className={cn(
          'flex flex-col select-none',
          disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
        )}
      >
        <span className="text-[13px] font-medium text-text-primary">{label}</span>
        {description && (
          <span className="mt-0.5 text-xs text-text-secondary">{description}</span>
        )}
      </label>

      <BaseSwitch.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next)}
        className={cn(
          'focus-ring relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5',
          'transition-[background-color,border-color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
          'data-[checked]:bg-accent data-[checked]:border-transparent',
          'data-[unchecked]:bg-surface data-[unchecked]:border-border-default',
          'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45'
        )}
      >
        <BaseSwitch.Thumb
          className={cn(
            'block h-3.5 w-3.5 rounded-full bg-white shadow-[var(--shadow-sm)]',
            'transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
            'data-[checked]:translate-x-4 data-[unchecked]:translate-x-0'
          )}
        />
      </BaseSwitch.Root>
    </div>
  );
}
