import { Cairo_400Regular } from '@expo-google-fonts/cairo/400Regular';
import { Cairo_600SemiBold } from '@expo-google-fonts/cairo/600SemiBold';
import { Tajawal_400Regular } from '@expo-google-fonts/tajawal/400Regular';
import { Tajawal_700Bold } from '@expo-google-fonts/tajawal/700Bold';
import { useFonts } from 'expo-font';
import type { PropsWithChildren } from 'react';
import type { storeDesignFont } from '../../api/store-design';
import { StoreFontContext } from '../../design/fonts';

const families = {
  cairo: { Cairo_400Regular, Cairo_600SemiBold },
  tajawal: { Tajawal_400Regular, Tajawal_700Bold },
};
const names = {
  cairo: ['Cairo_400Regular', 'Cairo_600SemiBold'],
  tajawal: ['Tajawal_400Regular', 'Tajawal_700Bold'],
} as const;

type Font = keyof typeof families;

function LoadedStoreTypography({ font, children }: PropsWithChildren<{ font: Font }>) {
  const [loaded] = useFonts(families[font]);
  return <StoreFontContext.Provider value={loaded ? names[font] : null}>{children}</StoreFontContext.Provider>;
}

export function StoreTypography({ font, children }: PropsWithChildren<{ font?: ReturnType<typeof storeDesignFont> }>) {
  if (!font || font === 'default') return <>{children}</>;
  return <LoadedStoreTypography key={font} font={font}>{children}</LoadedStoreTypography>;
}
