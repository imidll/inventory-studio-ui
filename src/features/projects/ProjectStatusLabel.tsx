import { PROJECT_STATUS_META, type ProjectStatus } from '@/entities/project/types';
import { cn } from '@/shared/lib/cn';

interface ProjectStatusLabelProps {
  status: ProjectStatus;
  className?: string;
}

export function ProjectStatusLabel({ status, className }: ProjectStatusLabelProps) {
  const meta = PROJECT_STATUS_META[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 text-text-secondary',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: meta.dotVar }}
      />
      <span>{meta.label}</span>
    </span>
  );
}
