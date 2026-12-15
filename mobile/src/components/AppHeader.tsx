import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../design/theme';
import type { ThemeMode } from '../design/theme-mode';
import { radius, size, space } from '../design/tokens';
import { AppIcon } from './AppIcon';
import { AppModal } from './AppModal';
import { AppText } from './AppText';

const modes: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'حسب إعداد الجهاز' },
  { mode: 'light', label: 'فاتح' },
  { mode: 'dark', label: 'داكن' },
];

export function AppHeader() {
  return <View style={styles.header}>
    <View style={styles.brand}>
      <Image source={require('../../assets/souqak.png')} style={styles.logo} />
      <AppText variant="title" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={styles.wordmark}>سوقك</AppText>
    </View>
    <AppearanceButton />
  </View>;
}

export function AppearanceButton() {
  const { colors, mode, setMode } = useAppTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="المظهر" testID="appearance-control" onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.appearance, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
        <AppIcon name="contrast-outline" size={21} color={colors.selected} />
      </Pressable>
      <AppModal open={open} title="مظهر التطبيق" onClose={() => setOpen(false)}>
        {modes.map((option) => {
          const selected = mode === option.mode;
          return (
            <Pressable
              key={option.mode}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => { setMode(option.mode); setOpen(false); }}
              style={({ pressed }) => [styles.option, { backgroundColor: pressed ? colors.pressed : (selected ? colors.tint : colors.surface) }]}
            >
              <AppText variant="label" style={styles.optionText}>{option.label}</AppText>
              <AppIcon name={selected ? 'radio-button-on' : 'radio-button-off'} color={colors.selected} size={20} />
            </Pressable>
          );
        })}
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  logo: { width: 38, height: 38, borderRadius: radius.control },
  wordmark: { flexShrink: 1 },
  appearance: { width: size.touch, height: size.touch, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.round },
  option: { minHeight: size.touch, borderRadius: radius.control, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
  optionText: { flex: 1 },
});
