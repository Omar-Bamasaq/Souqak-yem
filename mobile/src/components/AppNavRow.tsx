import { Pressable, StyleSheet } from 'react-native';
import { useAppTheme } from '../design/theme';
import { size, space } from '../design/tokens';
import { AppIcon, type IconName } from './AppIcon';
import { AppText } from './AppText';

export function AppNavRow({ label, icon, onPress, action, danger, disabled }: {
  label: string; icon: IconName; onPress: () => void; action?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole={action ? 'button' : 'link'} accessibilityLabel={label} onPress={onPress}
    disabled={disabled} accessibilityState={{ disabled }}
    style={({ pressed }) => [styles.row, { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : 'transparent',
      opacity: disabled ? 0.55 : 1 }]}>
    <AppIcon name={icon} size={19} color={danger ? colors.danger : colors.selected} />
    <AppText variant="label" style={styles.label} color={danger ? colors.danger : colors.text}>{label}</AppText>
    {!action && <AppIcon name="chevron-back-outline" size={16} color={colors.muted} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { direction: 'rtl', minHeight: size.touch, flexDirection: 'row', alignItems: 'center',
    gap: space.sm, paddingHorizontal: space.xs, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { flex: 1 },
});
