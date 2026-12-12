import { cn } from '@/shared/lib/cn';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'nav';
  bare?: boolean;
  className?: string;
}

export function BrandMark({ size = 'sm', bare = false, className }: BrandMarkProps) {
  const boxClass =
    size === 'nav'
      ? 'h-6 w-6'
      : size === 'md'
        ? 'h-8 w-8 rounded-[0.5rem]'
        : 'h-6 w-6 rounded-[0.375rem]';
  const svgClass =
    size === 'nav'
      ? 'h-6 w-6'
      : size === 'md'
        ? 'h-[1.125rem] w-[1.125rem]'
        : 'h-3.5 w-3.5';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-text-bright',
        !bare && 'border border-border-default bg-surface',
        boxClass,
        className
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={svgClass}
      >
        <rect x="3" y="3" width="8" height="8" rx="2.2" fill="currentColor" />
        <rect
          x="13.75"
          y="3.75"
          width="6.5"
          height="6.5"
          rx="1.75"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <rect
          x="3.75"
          y="13.75"
          width="6.5"
          height="6.5"
          rx="1.75"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <rect x="13" y="13" width="8" height="8" rx="2.2" fill="var(--accent-default)" />
        <path
          d="M15.25 17L16.45 18.2L18.85 15.8"
          stroke="#ffffff"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
