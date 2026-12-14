import { ActivityIndicator, StyleSheet, View, type DimensionValue } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppIcon, type IconName } from './AppIcon';
import { AppText } from './AppText';

export function Skeleton({ width = '100%', height = 16 }: { width?: DimensionValue; height?: number }) {
  const { colors } = useAppTheme();
  return <View accessible={false} importantForAccessibility="no" style={{ width, height, borderRadius: radius.control, backgroundColor: colors.skeleton }} />;
}

export function LoadingState({ label = 'جارٍ التحميل' }: { label?: string }) {
  const { colors } = useAppTheme();
  return (
    <AppCard accessibilityLiveRegion="polite" accessibilityState={{ busy: true }}>
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
        <AppText variant="label">{label}</AppText>
      </View>
      <Skeleton />
      <Skeleton width="68%" />
    </AppCard>
  );
}

type EmptyProps = { title: string; description: string; icon: IconName };

export function EmptyState({ title, description, icon }: EmptyProps) {
  const { colors } = useAppTheme();
  return (
    <AppCard style={styles.state}>
      <View style={[styles.icon, { backgroundColor: colors.tint }]}>
        <AppIcon name={icon} color={colors.selected} size={25} />
      </View>
      <AppText accessibilityRole="header" variant="subtitle" style={styles.center}>{title}</AppText>
      <AppText color={colors.muted} style={styles.center}>{description}</AppText>
    </AppCard>
  );
}

export function ErrorState({ title, description, onRetry }: Omit<EmptyProps, 'icon'> & { onRetry?: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: space.md }}>
      <EmptyState title={title} description={description} icon="alert-circle-outline" />
      {onRetry && <AppButton label="إعادة المحاولة" onPress={onRetry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', padding: space.xl, gap: space.md },
  icon: { width: 54, height: 54, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
