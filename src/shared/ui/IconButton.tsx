import { forwardRef, type ReactNode } from 'react';
import { Button, type ButtonProps } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';
import { cn } from '@/shared/lib/cn';

type IconButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface IconButtonProps extends Omit<ButtonProps, 'children' | 'aria-label' | 'size' | 'iconOnly'> {
  label: string;
  icon: ReactNode;
  size?: IconButtonSize;
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
}

const iconSizeClasses: Record<IconButtonSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
  lg: 'h-9 w-9',
  xl: 'h-[2.375rem] w-[2.375rem]',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon, size = 'md', variant = 'ghost', tooltipSide = 'top', className, ...props }, ref) => {
    return (
      <Tooltip content={label} side={tooltipSide}>
        <Button
          ref={ref}
          iconOnly
          variant={variant}
          aria-label={label}
          className={cn(iconSizeClasses[size], className)}
          {...props}
        >
          {icon}
        </Button>
      </Tooltip>
    );
  }
);

IconButton.displayName = 'IconButton';
