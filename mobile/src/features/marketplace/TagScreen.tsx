import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { isTagKey } from '../../api/marketplace';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { AdCard } from './Cards';
import { freshness, useClock } from './queries';

export function TagScreen() {
  const { key: tagKey = '' } = useLocalSearchParams<{ key?: string }>();
  const router = useRouter();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const now = useClock();
  const valid = isTagKey(tagKey);
  const enabled = valid && focused && online !== false;
  const root = ['public', api.origin, 'tag', tagKey];
  const tag = useQuery({ queryKey: root, enabled, staleTime: freshness,
    queryFn: ({ signal }) => api.tag(tagKey, signal) });
  const ads = useInfiniteQuery({ queryKey: [...root, 'ads'], enabled: enabled && !!tag.data,
    initialPageParam: 1, staleTime: freshness,
    queryFn: ({ pageParam, signal }) => api.tagAds(tag.data?.slug ?? tagKey, pageParam, signal),
    getNextPageParam: ({ page, pages }) => page < pages ? page + 1 : undefined,
  });
  const fresh = online !== false && !ads.isError && now - ads.dataUpdatedAt <= freshness;
  const items = [...new Map(ads.data?.pages.flatMap((page) => page.items
    .filter((ad) => ad.expiresAt === null || ad.expiresAt > now).map((ad) => [ad.id, ad] as const))).values()];
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={items} keyExtractor={(ad) => ad.id} contentContainerStyle={styles.content}
      renderItem={({ item }) => <AdCard ad={item} horizontal fresh={fresh} />}
      ListHeaderComponent={<View style={styles.content}>
        <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <AppText variant="title" accessibilityRole="header">{tag.data ? '#' + tag.data.name : 'الوسم'}</AppText>
        {!!tag.data?.description && <AppText>{tag.data.description}</AppText>}
      </View>}
      ListEmptyComponent={!valid || online === false || tag.isError || ads.isError
        ? <ErrorState title="الوسم غير متاح" description="تحقق من الاتصال أو حاول مرة أخرى."
          onRetry={valid && online !== false ? () => { if (tag.data) void ads.refetch(); else void tag.refetch(); } : undefined} />
        : tag.isPending || ads.isPending ? <LoadingState /> : <AppText>لا توجد إعلانات بهذا الوسم.</AppText>}
      ListFooterComponent={ads.hasNextPage ? <AppButton label="تحميل المزيد" tone="secondary" loading={ads.isFetchingNextPage}
        disabled={!enabled || ads.isFetching} onPress={() => void ads.fetchNextPage()} /> : undefined}
    />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.sm, padding: space.md },
});
