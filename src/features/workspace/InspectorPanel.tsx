import type { ReactNode } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { IconButton } from '@/shared/ui/IconButton';

interface InspectorPanelProps {
  visible: boolean;
  width: number;
  hideHeader?: boolean;
  onClose: () => void;
  children?: ReactNode;
}

export function InspectorPanel({
  visible,
  width,
  hideHeader = false,
  onClose,
  children,
}: InspectorPanelProps) {
  if (!visible) {
    return null;
  }

  return (
    <aside
      aria-label="Инспектор"
      style={{ width: `${width / 16}rem` }}
      className="flex shrink-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]"
    >
      {!hideHeader && (
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-subtle px-3">
          <span className="text-[0.6875rem] tracking-wide text-text-secondary uppercase">
            Инспектор
          </span>
          <IconButton
            size="xs"
            variant="ghost"
            label="Скрыть инспектор"
            icon={<X className="h-3.5 w-3.5" />}
            onClick={onClose}
          />
        </div>
      )}

      {children ?? (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-5 text-center">
          <div className="m-auto flex flex-col items-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
              <SlidersHorizontal className="h-[1.125rem] w-[1.125rem]" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-text-secondary">
              Здесь позднее появятся свойства выбранного источника, правила, записи или документа.
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
