import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native';
import { useAppFont } from '../design/fonts';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppIcon, type IconName } from './AppIcon';
import { AppText } from './AppText';

type Props = TextInputProps & { label: string; error?: string; icon?: IconName; hideLabel?: boolean; fieldStyle?: StyleProp<ViewStyle> };

export function AppInput({ label, error, icon, hideLabel, fieldStyle, editable = true, onFocus, onBlur, style, ...props }: Props) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const font = useAppFont(false);
  const borderColor = error ? colors.danger : (focused ? colors.selected : colors.inputBorder);

  return (
    <View style={[styles.field, fieldStyle]}>
      {!hideLabel && <AppText variant="label">{label}</AppText>}
      <View style={[styles.control, { backgroundColor: colors.surface, borderColor, opacity: editable ? 1 : 0.55 }]}>
        {icon && <AppIcon name={icon} size={20} color={colors.muted} />}
        <TextInput
          {...props}
          accessibilityLabel={label}
          accessibilityHint={error ?? props.accessibilityHint}
          accessibilityState={{ disabled: !editable }}
          editable={editable}
          placeholderTextColor={colors.muted}
          selectionColor={colors.primary}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[styles.input, { color: colors.text }, font, style]}
        />
      </View>
      {error && <AppText accessibilityRole="alert" variant="caption" color={colors.danger}>{error}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  control: { minHeight: size.touch, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { flex: 1, fontSize: 15, minHeight: size.touch, paddingVertical: space.xs, textAlign: 'auto' },
});
