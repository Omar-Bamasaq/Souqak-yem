import { StyleSheet, View, type ViewProps } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, space } from '../design/tokens';

export function AppCard({ style, ...props }: ViewProps) {
  const { colors } = useAppTheme();
  return <View {...props} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]} />;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.sm },
});
