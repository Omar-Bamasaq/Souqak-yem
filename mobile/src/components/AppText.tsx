import { Text, type TextProps } from 'react-native';
import { useAppFont } from '../design/fonts';
import { useAppTheme } from '../design/theme';
import { type as typography } from '../design/tokens';

type Props = TextProps & { variant?: keyof typeof typography; color?: string };

export function AppText({ variant = 'body', color, style, adjustsFontSizeToFit, ...props }: Props) {
  const { colors } = useAppTheme();
  const { fontSize, weight } = typography[variant];
  const font = useAppFont(weight === 'semibold');
  return (
    <Text
      {...props}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      style={[
        { color: color ?? colors.text, fontSize, textAlign: 'auto' },
        !adjustsFontSizeToFit && { lineHeight: Math.ceil(fontSize * 1.7) },
        font,
        style,
      ]}
    />
  );
}
