import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ApiError } from '../../api/errors';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppIcon } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { Badge } from '../../components/Badge';
import { EmptyState, ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { usePublicCategories, useServerHealth } from '../../data/public-queries';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';

function CategoryList() {
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const categories = usePublicCategories(true);
  const health = useServerHealth(true);
  const offline = online === false;
  const busy = categories.isFetching || health.isFetching;
  const error = categories.error ?? health.error;
  const unready = health.data?.ready.ok === false;
  const serverUnavailable = error instanceof ApiError && ['network', 'timeout', 'server'].includes(error.kind);
  const message = offline
    ? 'لا يوجد اتصال بالشبكة.'
    : (unready ? 'الخادم متصل وقاعدة البيانات غير جاهزة.' : error?.message);
  const retry = () => {
    void categories.refetch({ cancelRefetch: false });
    void health.refetch({ cancelRefetch: false });
  };

  if (!categories.data && !offline && !error) return <LoadingState label="جارٍ تحميل الأقسام" />;

  if (!categories.data) {
    return (
      <View style={styles.section}>
        <ErrorState
          title={offline ? 'الشبكة غير متصلة' : (serverUnavailable || unready ? 'الخادم غير متاح الآن' : 'تعذّر تحميل الأقسام')}
          description={message ?? 'حاول مرة أخرى.'}
        />
        <AppButton label="إعادة المحاولة" onPress={retry} disabled={offline} loading={busy} />
      </View>
    );
  }

  const cached = offline || Boolean(error) || unready || categories.isStale || !categories.isFetchedAfterMount;
  return (
    <View style={styles.section}>
      {cached && <Badge tone="warning" label="بيانات محفوظة وقد لا تكون محدّثة" />}
      {message && <AppText color={colors.muted} accessibilityLiveRegion="polite">{message}</AppText>}
      {categories.data.length === 0 ? (
        <EmptyState title="لا توجد أقسام متاحة" description="ستظهر الأقسام هنا عندما تصبح متاحة." icon="grid-outline" />
      ) : (
        categories.data.map((category) => (
          <AppCard key={category.id} style={styles.category}>
            <AppIcon name="grid-outline" color={colors.selected} size={19} />
            <AppText variant="label" style={styles.name}>{category.name}</AppText>
          </AppCard>
        ))
      )}
      <AppButton label={message ? 'إعادة المحاولة' : 'تحديث الأقسام'} onPress={retry} tone="secondary" disabled={offline} loading={busy} />
    </View>
  );
}

export function CategoriesPanel() {
  const { hydrated } = useDataState();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));

  return (
    <View style={styles.section}>
      <AppText variant="subtitle" accessibilityRole="header">الأقسام</AppText>
      {focused && (hydrated ? <CategoryList /> : <LoadingState label="جارٍ تجهيز الأقسام" />)}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  category: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { flex: 1 },
});
