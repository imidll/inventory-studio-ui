import type { DropPlacement } from '@/features/workspace/workspaceDrag';
import { cn } from '@/shared/lib/cn';

interface WorkspaceDropOverlayProps {
  placement: DropPlacement | null;
}

export function WorkspaceDropOverlay({ placement }: WorkspaceDropOverlayProps) {
  if (!placement) return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute z-30 rounded-[var(--radius-sm)] border border-accent bg-accent/15 transition-[left,right,width] duration-100 ease-out',
        placement === 'center' && 'inset-1',
        placement === 'left' && 'top-1 bottom-1 left-1 w-[calc(50%-0.375rem)]',
        placement === 'right' && 'top-1 right-1 bottom-1 w-[calc(50%-0.375rem)]'
      )}
    />
  );
}
