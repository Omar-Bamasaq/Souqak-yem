import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppIcon } from './AppIcon';
import { AppModal } from './AppModal';
import { AppText } from './AppText';

export type Option = { id: string; name: string };

export function AppOptionPicker({ label, options, value, change, disabled, allowEmpty = true, inline = false }: {
  label: string; options: readonly Option[]; value?: string; change: (value: string) => void; disabled?: boolean; inline?: boolean;
  allowEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { colors } = useAppTheme();
  const selectedName = options.find(({ id }) => id === value)?.name;
  return <View style={styles.field}>
    {!inline && <AppText variant="label" accessible={false}>{label}</AppText>}
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityValue={selectedName ? { text: selectedName } : undefined}
      accessibilityState={{ disabled: !!disabled, expanded: open }} disabled={disabled}
      style={({ pressed }) => [styles.trigger, {
        backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.inputBorder,
        opacity: disabled ? 0.6 : 1,
      }]} onPress={() => setOpen(true)}>
      <AppText color={selectedName ? colors.text : colors.muted} style={styles.text}>{selectedName ?? (inline ? label : 'اختر')}</AppText>
      <AppIcon name="chevron-down" size={18} color={colors.muted} />
    </Pressable>
    {open && <AppModal open sheet title={label} onClose={() => setOpen(false)}>
      {!(allowEmpty || options.length) && <AppText color={colors.muted}>لا توجد خيارات متاحة.</AppText>}
      {(allowEmpty ? [{ id: '', name: 'الكل' }, ...options] : options).map((item) => {
        const selected = item.id === (value ?? '');
        return <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
          style={({ pressed }) => [styles.option, { borderColor: colors.border,
            backgroundColor: pressed ? colors.pressed : selected ? colors.tint : colors.surface }]}
          onPress={() => { change(item.id); setOpen(false); }}>
          <AppText color={selected ? colors.selected : colors.text} style={styles.text}>{item.name}</AppText>
          <AppIcon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={19}
            color={selected ? colors.selected : colors.muted} />
        </Pressable>;
      })}
    </AppModal>}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  trigger: { minHeight: size.touch, borderWidth: 1, borderRadius: radius.control, padding: space.md,
    direction: 'rtl', flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  option: { minHeight: size.touch, padding: space.md, borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control, direction: 'rtl', flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  text: { flex: 1 },
});
