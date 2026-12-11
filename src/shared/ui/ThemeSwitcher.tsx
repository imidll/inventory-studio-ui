import { Moon, Sun } from 'lucide-react';
import { IconButton } from '@/shared/ui/IconButton';
import { useThemeStore } from '@/store/themeStore';

export function ThemeSwitcher() {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const setMode = useThemeStore((state) => state.setMode);

  const isDark = resolvedTheme === 'dark';
  const nextTheme = isDark ? 'light' : 'dark';
  const label = isDark
    ? 'Тема: Тёмная. Переключить на светлую'
    : 'Тема: Светлая. Переключить на тёмную';

  return (
    <IconButton
      size="md"
      variant="ghost"
      label={label}
      tooltipSide="bottom"
      onClick={() => setMode(nextTheme)}
      className="rounded-[7px] text-text-secondary hover:text-text-bright"
      icon={
        isDark ? (
          <Moon className="h-[18px] w-[18px]" />
        ) : (
          <Sun className="h-[18px] w-[18px]" />
        )
      }
    />
  );
}
