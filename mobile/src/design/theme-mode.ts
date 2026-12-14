export type ThemeMode = 'system' | 'light' | 'dark';

export function resolveTheme(mode: ThemeMode, system: 'light' | 'dark' | null | undefined) {
  return mode === 'system' ? (system ?? 'light') : mode;
}
