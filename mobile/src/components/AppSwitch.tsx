import { StyleSheet, Switch, View } from 'react-native';
import { useAppTheme } from '../design/theme';
import { size, space } from '../design/tokens';
import { AppText } from './AppText';

export function AppSwitch({ label, value, disabled, onChange }: {
  label: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void;
}) {
  const { colors } = useAppTheme();
  return <View style={styles.control}>
    <AppText variant="label" style={styles.label} accessible={false}>{label}</AppText>
    <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange}
      trackColor={{ false: colors.border, true: colors.primary }} thumbColor={value ? colors.onPrimary : colors.muted}
      style={styles.switch} />
  </View>;
}

const styles = StyleSheet.create({
  control: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.touch },
  label: { flex: 1 },
  switch: { minHeight: size.touch, minWidth: size.touch },
});
