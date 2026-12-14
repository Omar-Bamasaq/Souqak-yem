import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useAppTheme } from '../design/theme';
import { size, space } from '../design/tokens';
import { AppHeader } from './AppHeader';

const tabEdges: Edge[] = ['top', 'left', 'right'];
const allEdges: Edge[] = [...tabEdges, 'bottom'];

export function AppScreen({ children, standalone = false }: PropsWithChildren<{ standalone?: boolean }>) {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={standalone ? allEdges : tabEdges}>
      <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <AppHeader />
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  content: { width: '100%', maxWidth: size.page, padding: space.lg, gap: space.xl },
});
