import { createContext, useContext, type PropsWithChildren } from 'react';

export const bundledFonts = {
  PlexRegular: require('../../assets/fonts/IBMPlexSansArabic-Regular.ttf'),
  PlexSemibold: require('../../assets/fonts/IBMPlexSansArabic-SemiBold.ttf'),
};

const FontContext = createContext(false);
export const StoreFontContext = createContext<readonly [string, string] | null>(null);

export function AppFontProvider({ ready, children }: PropsWithChildren<{ ready: boolean }>) {
  return <FontContext.Provider value={ready}>{children}</FontContext.Provider>;
}

export function useAppFont(semibold: boolean) {
  const storeFont = useContext(StoreFontContext);
  const ready = useContext(FontContext);
  if (storeFont) return { fontFamily: storeFont[semibold ? 1 : 0] };
  return ready
    ? { fontFamily: semibold ? 'PlexSemibold' : 'PlexRegular' }
    : { fontWeight: semibold ? '600' as const : '400' as const };
}
