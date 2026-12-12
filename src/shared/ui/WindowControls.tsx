import { useEffect, useState } from 'react';
import { Minus, Square, X } from 'lucide-react';
import { IconButton } from '@/shared/ui/IconButton';

interface WindowControlsProps {
  onCloseAction?: () => void;
  closeLabel?: string;
}

export function WindowControls({
  onCloseAction,
  closeLabel = 'Закрытие окна доступно в desktop-приложении',
}: WindowControlsProps) {
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleChange);
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, []);

  const handleToggleMaximize = () => {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    } catch {
      // Ignore fullscreen restrictions in sandboxed iframes
    }
  };

  return (
    <div
      data-window-controls-slot="true"
      className="flex items-center gap-0.5 shrink-0"
    >
      <IconButton
        size="md"
        variant="ghost"
        label="Свернуть окно (доступно в desktop-версии)"
        tooltipSide="bottom"
        className="rounded-[0.4375rem] text-text-secondary hover:text-text-bright"
        icon={<Minus className="h-4 w-4" />}
      />

      <IconButton
        size="md"
        variant="ghost"
        label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Развернуть окно'}
        tooltipSide="bottom"
        onClick={handleToggleMaximize}
        className="rounded-[0.4375rem] text-text-secondary hover:text-text-bright"
        icon={<Square className="h-3.5 w-3.5" />}
      />

      <IconButton
        size="md"
        variant="ghost"
        label={closeLabel}
        tooltipSide="bottom"
        onClick={onCloseAction}
        className="rounded-[0.4375rem] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-text)]"
        icon={<X className="h-4 w-4" />}
      />
    </div>
  );
}
