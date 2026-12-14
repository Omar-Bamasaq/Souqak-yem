import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import { readPublicFile, writePublicFile } from '../storage/public-files';
import { resolveTheme, type ThemeMode } from './theme-mode';
import { palettes, type Palette } from './tokens';

type Theme = {
  colors: Palette;
  scheme: 'light' | 'dark';
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<Theme | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [mode, updateMode] = useState<ThemeMode>('system');
  const changed = useRef(false);
  useEffect(() => {
    let active = true;
    void readPublicFile('nat003-appearance').then((saved) => {
      if (active && !changed.current && (saved === 'system' || saved === 'light' || saved === 'dark')) updateMode(saved);
    });
    return () => { active = false; };
  }, []);
  const setMode = (choice: ThemeMode) => {
    changed.current = true;
    updateMode(choice);
    void writePublicFile('nat003-appearance', choice);
  };
  const scheme = resolveTheme(mode, system);
  return <ThemeContext.Provider value={{ colors: palettes[scheme], scheme, mode, setMode }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('AppThemeProvider is missing.');
  return theme;
}
