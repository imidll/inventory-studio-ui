import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/shared/lib/cn';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface PanelSplitterProps {
  orientation: 'vertical' | 'horizontal';
  label: string;
  value: number;
  min: number;
  max: number;
  invertDelta?: boolean;
  className?: string;
  onDraggingChange?: (dragging: boolean) => void;
  onResize: (nextSize: number) => void;
}

export function PanelSplitter({
  orientation,
  label,
  value,
  min,
  max,
  invertDelta = false,
  className,
  onDraggingChange,
  onResize,
}: PanelSplitterProps) {
  const uiScale = useWorkspaceStore((state) => state.uiScale);
  const [dragging, setDragging] = useState(false);
  const startCoordRef = useRef(0);
  const startValueRef = useRef(value);

  const isVertical = orientation === 'vertical';

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    startCoordRef.current = isVertical ? event.clientX : event.clientY;
    startValueRef.current = value;
    setDragging(true);
    onDraggingChange?.(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const currentCoord = isVertical ? event.clientX : event.clientY;
    const rawDelta = (currentCoord - startCoordRef.current) / (uiScale || 1);
    const delta = invertDelta ? -rawDelta : rawDelta;
    onResize(startValueRef.current + delta);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    onDraggingChange?.(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 32 : 16;
    if (isVertical) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onResize(value + (invertDelta ? step : -step));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onResize(value + (invertDelta ? -step : step));
      }
    } else {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        onResize(value + (invertDelta ? step : -step));
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        onResize(value + (invertDelta ? -step : step));
      }
    }
  };

  const hasCustomSize = isVertical
    ? /(?:^|\s)!?w-/.test(className ?? '')
    : /(?:^|\s)!?h-/.test(className ?? '');

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      data-dragging={dragging ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      className={cn(
        'focus-ring group shrink-0 select-none touch-none outline-none',
        !className?.includes('absolute') && 'relative',
        isVertical
          ? cn(!hasCustomSize && 'w-2', 'cursor-col-resize self-stretch')
          : cn(!hasCustomSize && 'h-2', 'w-full cursor-row-resize'),
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute rounded-full transition-colors duration-[var(--duration-fast)]',
          dragging
            ? 'bg-accent'
            : 'bg-transparent group-hover:bg-accent group-focus-visible:bg-accent',
          isVertical
            ? 'inset-y-3 left-1/2 w-[0.125rem] -translate-x-1/2'
            : 'inset-x-3 top-1/2 h-[0.125rem] -translate-y-1/2'
        )}
      />
    </div>
  );
}
