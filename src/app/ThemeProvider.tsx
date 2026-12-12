import { useEffect, type ReactNode } from 'react';
import { TooltipProvider } from '@/shared/ui/Tooltip';
import { useThemeStore } from '@/store/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const mode = useThemeStore((state) => state.mode);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const syncSystemTheme = useThemeStore((state) => state.syncSystemTheme);
  const uiScale = useWorkspaceStore((state) => state.uiScale);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    const scaledPx = Math.round(16 * uiScale * 100) / 100;
    document.documentElement.style.fontSize = `${scaledPx}px`;
    document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  }, [uiScale]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if (mode === 'system') {
        syncSystemTheme();
      }
    };
    const handleStorage = () => {
      syncSystemTheme();
    };

    mediaQuery.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      mediaQuery.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [mode, syncSystemTheme]);

  return (
    <TooltipProvider delay={600} timeout={0}>
      {children}
    </TooltipProvider>
  );
}
