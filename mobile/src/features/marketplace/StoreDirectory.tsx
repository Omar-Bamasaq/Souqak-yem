import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import type { DirectoryType, DirectoryView } from '../../api/marketplace';
import { AppCard } from '../../components/AppCard';
import { Badge } from '../../components/Badge';
import { AppButton } from '../../components/AppButton';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { AdCard, StoreCard } from './Cards';
import { freshness, useClock } from './queries';

export function StoreDirectoryScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const now = useClock();
  const enabled = focused && online !== false;
  const [type, setType] = useState<DirectoryType>('store');
  const [view, setView] = useState<DirectoryView>('stores');
  const [activity, setActivity] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [city, setCity] = useState('');
  const root = ['public', api.origin, 'store-directory'];
  const activities = useQuery({ queryKey: [...root, 'activities', type], enabled, staleTime: freshness,
    queryFn: ({ signal }) => api.storeActivities(type, signal) });
  const provinces = useQuery({ queryKey: [...root, 'provinces'], enabled, staleTime: freshness,
    queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...root, 'cities', governorate], enabled: enabled && !!governorate,
    staleTime: freshness, queryFn: ({ signal }) => api.cities(governorate, signal) });
  const results = useInfiniteQuery({
    queryKey: [...root, type, view, activity, governorate, city], initialPageParam: 1, enabled, staleTime: freshness,
    queryFn: ({ pageParam, signal }) => api.storeDirectory({ type, view, page: pageParam, activity, governorate, city }, signal),
    getNextPageParam: ({ page, hasNextPage }) => hasNextPage ? page + 1 : undefined,
  });
  const fresh = online !== false && !results.isError && now - results.dataUpdatedAt <= freshness;
  const items = [...new Map(results.data?.pages.flatMap((page) => page.items
    .filter((entry) => entry.kind === 'store' || entry.item.expiresAt === null || entry.item.expiresAt > now)
    .map((entry) => [entry.item.id, entry] as const))).values()];
  const chooseType = (next: DirectoryType) => { setType(next); setActivity(''); };
  return <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
    <FlatList data={items} keyExtractor={({ item }) => item.id} contentContainerStyle={styles.content}
      renderItem={({ item }) => item.kind === 'ad' ? <AdCard ad={item.item} horizontal fresh={fresh} />
        : <AppCard>
          <StoreCard store={item.item} verified={false} embedded />
          {!!item.location && <AppText variant="caption" color={colors.muted}>{item.location}</AppText>}
          {!!item.item.activity && <AppText color={colors.muted}>{item.item.activity}</AppText>}
          {!!item.item.description && <AppText numberOfLines={2}>{item.item.description}</AppText>}
        </AppCard>}
      ListHeaderComponent={<View style={styles.group}>
        <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/stores')} />
        <AppCard style={{ backgroundColor: colors.tint, borderColor: colors.tint }}>
          <Badge label={type === 'store' ? 'المتاجر' : 'الأسر المنتجة'} />
          <AppText variant="title" accessibilityRole="header">{type === 'store' ? 'متاجر سوقك' : 'الأسر المنتجة'}</AppText>
          <AppText color={colors.muted}>{type === 'store' ? 'تصفّح المتاجر ومنتجاتها وعروضها.' : 'اكتشف منتجات الأسر وتصفّح مشاريعها.'}</AppText>
          <AppButton label={type === 'store' ? 'تسجيل متجر' : 'تسجيل أسرة منتجة'} icon="add-outline"
            onPress={() => router.push({ pathname: '/market/register-store', params: { type } })} />
        </AppCard>
        <View style={styles.tabs}>
          <AppButton label="المتاجر" tone={type === 'store' ? 'primary' : 'secondary'} onPress={() => chooseType('store')} />
          <AppButton label="الأسر المنتجة" tone={type === 'family-production' ? 'primary' : 'secondary'} onPress={() => chooseType('family-production')} />
        </View>
        <View style={styles.tabs}>
          <AppButton label="الدليل" tone={view === 'stores' ? 'primary' : 'secondary'} onPress={() => setView('stores')} />
          <AppButton label="التخفيضات" tone={view === 'discounts' ? 'primary' : 'secondary'} onPress={() => setView('discounts')} />
        </View>
        <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">النشاط والموقع</AppText>
        <AppOptionPicker label="النشاط" options={activities.data ?? []} value={activity} change={setActivity} disabled={!activities.data} />
        <AppOptionPicker label="المحافظة" options={provinces.data ?? []} value={governorate} disabled={!provinces.data}
          change={(id) => { setGovernorate(id); setCity(''); }} />
        {governorate && <AppOptionPicker label="المدينة" options={cities.data ?? []} value={city} change={setCity} disabled={!cities.data} />}
        {!!(activity || governorate || city) && <AppButton label="مسح الفلاتر" tone="secondary"
          onPress={() => { setActivity(''); setGovernorate(''); setCity(''); }} />}
        {(activities.isError || provinces.isError || cities.isError) && <AppButton label="إعادة تحميل الفلاتر" tone="secondary"
          disabled={!enabled} onPress={() => {
            if (activities.isError) void activities.refetch();
            if (provinces.isError) void provinces.refetch();
            if (governorate && cities.isError) void cities.refetch();
          }} />}
        </AppCard>
        <AppText variant="subtitle" accessibilityRole="header">{view === 'discounts' ? 'العروض والتخفيضات' : 'نتائج الدليل'}</AppText>
      </View>}
      ListEmptyComponent={results.isError || online === false
        ? <ErrorState title="تعذّر تحميل الدليل" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void results.refetch()} />
        : results.isPending ? <LoadingState /> : <AppText>لا توجد نتائج مطابقة.</AppText>}
      ListFooterComponent={results.hasNextPage ? <AppButton label="تحميل المزيد" tone="secondary"
        disabled={!enabled || results.isFetching} loading={results.isFetchingNextPage} onPress={() => void results.fetchNextPage()} /> : undefined}
    />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  root: { flex: 1 }, content: { gap: space.md, padding: space.lg },
  group: { gap: space.sm }, tabs: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
