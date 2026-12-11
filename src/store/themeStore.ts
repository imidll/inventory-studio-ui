import { create } from 'zustand';
import {
  applyThemeToDocument,
  readStoredThemeMode,
  resolveTheme,
  writeStoredThemeMode,
  type ResolvedTheme,
  type ThemeMode,
} from '@/shared/lib/theme';

interface ThemeState {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  syncSystemTheme: () => void;
}

const initialMode = readStoredThemeMode();
const initialResolved = resolveTheme(initialMode);
applyThemeToDocument(initialResolved);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,
  resolvedTheme: initialResolved,
  setMode: (mode) => {
    const resolvedTheme = resolveTheme(mode);
    writeStoredThemeMode(mode);
    applyThemeToDocument(resolvedTheme);
    set({ mode, resolvedTheme });
  },
  syncSystemTheme: () => {
    const { mode } = get();
    if (mode !== 'system') {
      const nextStored = readStoredThemeMode();
      if (nextStored !== mode) {
        const resolved = resolveTheme(nextStored);
        applyThemeToDocument(resolved);
        set({ mode: nextStored, resolvedTheme: resolved });
      }
      return;
    }
    const resolvedTheme = resolveTheme('system');
    applyThemeToDocument(resolvedTheme);
    set({ resolvedTheme });
  },
}));
