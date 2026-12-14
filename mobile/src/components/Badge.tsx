import { View } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { AppText } from './AppText';

export function Badge({ label, tone = 'info' }: { label: string; tone?: 'info' | 'success' | 'warning' | 'danger' }) {
  const { colors } = useAppTheme();
  const styles = {
    info: [colors.tint, colors.selected],
    success: [colors.successSurface, colors.success],
    warning: [colors.warningSurface, colors.warning],
    danger: [colors.dangerSurface, colors.danger],
  };
  const [backgroundColor, foreground] = styles[tone];
  return (
    <View style={{ alignSelf: 'flex-start', maxWidth: '100%', backgroundColor, borderRadius: radius.round, paddingHorizontal: space.md, paddingVertical: space.xs }}>
      <AppText variant="caption" color={foreground}>{label}</AppText>
    </View>
  );
}
