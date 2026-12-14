import { createContext, useContext, type PropsWithChildren } from 'react';

export const bundledFonts = {
  PlexRegular: require('../../assets/fonts/IBMPlexSansArabic-Regular.ttf'),
  PlexSemibold: require('../../assets/fonts/IBMPlexSansArabic-SemiBold.ttf'),
};

const FontContext = createContext(false);

export function AppFontProvider({ ready, children }: PropsWithChildren<{ ready: boolean }>) {
  return <FontContext.Provider value={ready}>{children}</FontContext.Provider>;
}

export function useAppFont(semibold: boolean) {
  return useContext(FontContext)
    ? { fontFamily: semibold ? 'PlexSemibold' : 'PlexRegular' }
    : { fontWeight: semibold ? '600' as const : '400' as const };
}
