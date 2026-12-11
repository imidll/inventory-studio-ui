import { Separator } from '@base-ui/react/separator';
import { cn } from '@/shared/lib/cn';

interface DividerProps {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export function Divider({ orientation = 'horizontal', className }: DividerProps) {
  return (
    <Separator
      orientation={orientation}
      className={cn(
        'shrink-0',
        orientation === 'horizontal'
          ? 'h-px w-full bg-border-subtle'
          : 'h-4 w-px bg-border-default',
        className
      )}
    />
  );
}
