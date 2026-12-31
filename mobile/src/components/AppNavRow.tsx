import { Pressable, StyleSheet } from 'react-native';
import { useAppTheme } from '../design/theme';
import { size, space } from '../design/tokens';
import { AppIcon, type IconName } from './AppIcon';
import { AppText } from './AppText';

export function AppNavRow({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.row, { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : 'transparent' }]}>
    <AppIcon name={icon} size={19} color={colors.selected} />
    <AppText variant="label" style={styles.label}>{label}</AppText>
    <AppIcon name="chevron-back-outline" size={16} color={colors.muted} />
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { direction: 'rtl', minHeight: size.touch, flexDirection: 'row', alignItems: 'center',
    gap: space.sm, paddingHorizontal: space.xs, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { flex: 1 },
});
