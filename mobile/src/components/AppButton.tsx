import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppIcon, type IconName } from './AppIcon';
import { AppText } from './AppText';
import { actionState } from './action-state';

type Props = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  tone?: 'primary' | 'secondary';
  disabled?: boolean;
  loading?: boolean;
  layout?: 'block' | 'compact' | 'icon';
};

export function AppButton({ label, onPress, icon, tone = 'primary', disabled, loading, layout = 'block' }: Props) {
  const { colors } = useAppTheme();
  const state = actionState(disabled, loading);
  const primary = tone === 'primary';
  const foreground = primary ? colors.onPrimary : colors.selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      disabled={state.disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        layout !== 'block' && styles.compact,
        layout === 'icon' && styles.icon,
        { backgroundColor: primary ? colors.primary : (pressed ? colors.pressed : colors.tint) },
        { opacity: state.disabled ? 0.55 : (pressed && primary ? 0.83 : 1) },
      ]}
    >
      {loading ? <ActivityIndicator color={foreground} /> : icon && <AppIcon name={icon} size={19} color={foreground} />}
      {(layout !== 'icon' || !icon) && <AppText variant="label" color={foreground} style={styles.label}>{label}</AppText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: size.touch, minWidth: size.touch, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.control, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  label: { textAlign: 'center', flexShrink: 1 },
  compact: { alignSelf: 'flex-start', paddingHorizontal: space.md, paddingVertical: space.xs },
  icon: { width: size.touch, paddingHorizontal: 0, borderRadius: radius.round },
});
