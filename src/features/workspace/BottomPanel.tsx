import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp, Terminal, X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';

interface BottomPanelProps {
  visible: boolean;
  maximized: boolean;
  height: number;
  headerLeft?: ReactNode;
  onToggleMaximize: () => void;
  onClose: () => void;
  children?: ReactNode;
}

export function BottomPanel({
  visible,
  maximized,
  height,
  headerLeft,
  onToggleMaximize,
  onClose,
  children,
}: BottomPanelProps) {
  if (!visible) {
    return null;
  }

  return (
    <section
      aria-label="Нижняя панель"
      style={maximized ? undefined : { height: `${height / 16}rem` }}
      className={cn(
        'flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]',
        maximized ? 'min-h-0 flex-1' : 'shrink-0'
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-3">
        {headerLeft ?? (
          <span className="truncate text-[0.6875rem] tracking-wide text-text-secondary uppercase">
            Вывод и сообщения
          </span>
        )}

        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            size="xs"
            variant="ghost"
            label={
              maximized
                ? 'Восстановить размер нижней панели'
                : 'Раскрыть нижнюю панель на всю основную область'
            }
            aria-pressed={maximized}
            onClick={onToggleMaximize}
            icon={
              maximized ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )
            }
          />
          <IconButton
            size="xs"
            variant="ghost"
            label="Скрыть нижнюю панель"
            icon={<X className="h-3.5 w-3.5" />}
            onClick={onClose}
          />
        </div>
      </div>

      {children ?? (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2.5 text-xs text-text-secondary">
            <Terminal className="h-4 w-4 shrink-0 text-text-muted" />
            <span>Здесь появятся результаты операций, замечания и системные сообщения.</span>
          </div>
        </div>
      )}
    </section>
  );
}
