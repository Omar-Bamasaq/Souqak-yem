import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppText } from './AppText';

export function AppSegmented<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void;
}) {
  const { colors } = useAppTheme();
  return <View accessibilityLabel={label} accessibilityRole="tablist"
    style={[styles.group, { backgroundColor: colors.tint, borderColor: colors.border }]}>
    {options.map((option) => {
      const selected = value === option.value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }}
        onPress={() => { if (!selected) onChange(option.value); }}
        style={({ pressed }) => [styles.option, {
          backgroundColor: pressed ? colors.pressed : selected ? colors.surface : colors.tint,
        }]}>
        <AppText variant="label" color={selected ? colors.selected : colors.muted} style={styles.label}>{option.label}</AppText>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  group: { direction: 'rtl', flexDirection: 'row', gap: space.xs, padding: space.xs, borderWidth: 1, borderRadius: radius.control },
  option: { flex: 1, minWidth: 0, minHeight: size.touch, justifyContent: 'center', borderRadius: radius.control, padding: space.sm },
  label: { textAlign: 'center' },
});
