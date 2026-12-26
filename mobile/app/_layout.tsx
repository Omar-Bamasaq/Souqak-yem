import Ionicons from '@expo/vector-icons/Ionicons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppFontProvider, bundledFonts } from '../src/design/fonts';
import { AppThemeProvider, useAppTheme } from '../src/design/theme';
import { DataProvider } from '../src/data/DataProvider';
import { AuthProvider } from '../src/auth/AuthProvider';
import { NativePushResponse } from '../src/features/notifications/NativePush';

function Navigation() {
  const { colors, scheme } = useAppTheme();
  return (
    <>
      <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} />
      <NativePushResponse />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </>
  );
}

const fonts = { ...bundledFonts, ...Ionicons.font };

export default function RootLayout() {
  const [loaded, error] = useFonts(fonts);
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <AppFontProvider ready={loaded}>
          <DataProvider>
            <AuthProvider>
              <Navigation />
            </AuthProvider>
          </DataProvider>
        </AppFontProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}
