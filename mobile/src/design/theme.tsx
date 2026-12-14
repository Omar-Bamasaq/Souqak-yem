import { createContext, useContext, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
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
  const [mode, setMode] = useState<ThemeMode>('system');
  const scheme = resolveTheme(mode, system);
  return <ThemeContext.Provider value={{ colors: palettes[scheme], scheme, mode, setMode }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('AppThemeProvider is missing.');
  return theme;
}
