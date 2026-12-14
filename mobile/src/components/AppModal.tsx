import type { PropsWithChildren } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';

type Props = PropsWithChildren<{ open: boolean; title: string; onClose: () => void }>;

export function AppModal({ open, title, onClose, children }: Props) {
  const { colors } = useAppTheme();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.surface }]}>
          <View style={styles.header}>
            <AppText accessibilityRole="header" variant="subtitle" style={styles.title}>{title}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onClose} style={({ pressed }) => [styles.close, { backgroundColor: pressed ? colors.pressed : colors.tint }]}>
              <AppIcon name="close" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  dialog: { width: '100%', maxWidth: 440, maxHeight: '88%', flexShrink: 1, borderRadius: radius.hero, padding: space.lg, gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
  close: { width: size.touch, height: size.touch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.round },
  content: { gap: space.sm },
});
