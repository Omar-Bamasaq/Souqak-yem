import { useScreenFocused } from '../../navigation/focus';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { searchFilters } from '../../api/search';
import { AppIcon } from '../../components/AppIcon';
import { AppButton } from '../../components/AppButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { AdCard, AuctionCard, MarketImage, StoreCard } from './Cards';
import { AdGallery } from './AdGallery';
import { AdReport } from './AdReport';
import { FavoriteButton } from './Favorites';
import { OpenListingConversation } from '../messages/Conversations';
import { MarketplaceFeed } from './HomeScreen';
import { auctionTime, marketMoney } from './presentation';
import { freshness, useClock, useMarketplaceSections, useVerifiedDirectory } from './queries';

const readKey = ['public', api.origin, 'market-detail'] as const;

function Title({ label }: { label: string }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  return <View style={styles.titleRow}>
    <Pressable accessibilityRole="button" accessibilityLabel="رجوع" testID="market-back"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
      style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.pressed : colors.tint }]}>
      <AppIcon name="arrow-forward" color={colors.selected} />
    </Pressable>
    <AppText accessibilityRole="header" variant="title" style={styles.flex}>{label}</AppText>
  </View>;
}

function Fail({ retry }: { retry: () => void }) {
  return <ErrorState title="المحتوى غير متاح" description="تحقق من الاتصال ثم أعد المحاولة." onRetry={retry} />;
}

export function ResultsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
  const category = isPublicId(params.category) ? params.category : undefined;
  const search = typeof params.search === 'string' ? params.search.trim().slice(0, 50) : undefined;
  const featured = params.featured === '1';
  const smart = params.mode === 'search';
  const filters = searchFilters(params);
  const label = featured ? 'الإعلانات المميزة' : search ? `نتائج «${search}»`
    : typeof params.title === 'string' && category ? params.title.slice(0, 80) : 'إعلانات السوق';
  return <MarketplaceFeed category={category} search={search} featured={featured} filters={filters} smart={smart}
    onCorrection={(suggestion) => router.setParams({ search: suggestion })}
    heading={<>
      <Title label={label} />
      {(smart || category) && <AppButton label="تعديل البحث والفلاتر" tone="secondary" icon="options-outline"
        onPress={() => router.push({ pathname: '/market/search-filters',
          params: { edit: '1', search, category, featured: featured ? '1' : '', ...filters } })} />}
    </>} />;
}

export function CategoriesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ parent?: string; title?: string }>();
  const parent = isPublicId(params.parent) ? params.parent : undefined;
  const { colors } = useAppTheme();
  const focused = useScreenFocused();
  const query = useQuery({ queryKey: [...readKey, 'categories', parent], enabled: focused,
    queryFn: ({ signal }) => parent ? api.categoryChildren(parent, signal) : api.categories(signal) });
  const openResults = (category: string, title?: string, subCategoryId?: string) =>
    router.push({ pathname: '/market/results', params: { category, title, subCategoryId } });
  return <AppScreen standalone>
    <Title label={parent && params.title ? params.title : 'أقسام السوق'} />
    {parent && <Pressable accessibilityRole="link" onPress={() => openResults(parent, params.title)}
      style={[styles.category, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <AppText variant="label">عرض جميع إعلانات القسم</AppText>
    </Pressable>}
    {query.isPending ? <LoadingState /> : query.isError && !query.data ? <Fail retry={() => void query.refetch()} /> :
      query.data?.map((item) => <Pressable key={item.id} accessibilityRole="link"
        onPress={() => parent ? openResults(parent, item.name, item.id)
          : router.push({ pathname: '/market/categories', params: { parent: item.id, title: item.name } })}
        style={({ pressed }) => [styles.category, { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : colors.surface }]}>
        <AppText variant="label" style={styles.flex}>{item.name}</AppText>
        <AppIcon name="chevron-back" color={colors.selected} />
      </Pressable>)}
  </AppScreen>;
}

export function StoresScreen() {
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const now = useClock();
  const query = useVerifiedDirectory();
  const fresh = online !== false && !query.isError && now - query.dataUpdatedAt <= freshness;
  const known = new Set<string>();
  const stores = fresh ? (query.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((item) => { if (known.has(item.id)) return false; known.add(item.id); return true; }) : [];
  return <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.flex, { backgroundColor: colors.background }]}>
    <FlatList data={stores} keyExtractor={(item) => item.id} contentContainerStyle={styles.directory}
      ListHeaderComponent={<Title label="المتاجر الموثّقة" />}
      renderItem={({ item }) => <StoreCard store={item} verified />}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.primary]} />}
      onEndReached={() => { if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage(); }}
      onEndReachedThreshold={0.35}
      ListEmptyComponent={query.isPending && online !== false ? <LoadingState /> : !fresh
        ? <Fail retry={() => void query.refetch()} /> : <AppText>لا توجد متاجر موثّقة متاحة الآن.</AppText>} />
  </SafeAreaView>;
}

export function AuctionsScreen() {
  const { auctions, online } = useMarketplaceSections(useScreenFocused());
  const now = useClock(1000);
  const fresh = online !== false && !auctions.isError && now - auctions.dataUpdatedAt <= freshness;
  const items = fresh ? (auctions.data ?? []).filter((item) => item.status === 'live' && item.endAt > now) : [];
  return <AppScreen standalone>
    <Title label="المزادات الجارية" />
    {auctions.isPending && online !== false ? <LoadingState /> : !fresh ? <Fail retry={() => void auctions.refetch()} />
      : items.length ? items.map((auction) => <AuctionCard key={auction.id} auction={auction} now={now} />)
        : <AppText>لا توجد مزادات جارية الآن.</AppText>}
  </AppScreen>;
}

export function DetailScreen({ kind }: { kind: 'ad' | 'store' | 'auction' }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; slug?: string }>();
  const key = kind === 'store' ? params.slug : params.id;
  const value = typeof key === 'string' ? key : '';
  const { online } = useDataState();
  const focused = useScreenFocused();
  const now = useClock(1000);
  const { colors } = useAppTheme();
  const query = useQuery({
    queryKey: [...readKey, kind, value], enabled: focused && online !== false, staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (kind === 'ad') return { kind, data: await api.ad(value, signal) } as const;
      if (kind === 'store') return { kind, data: await api.store(value, signal) } as const;
      return { kind, data: await api.auction(value, signal) } as const;
    },
  });
  const result = query.data;
  const fresh = !query.isError && online !== false && now - query.dataUpdatedAt <= freshness;
  const adExpired = result?.kind === 'ad' && result.data.expiresAt !== null && result.data.expiresAt <= now;
  const similar = useQuery({ queryKey: [...readKey, 'similar', value],
    enabled: result?.kind === 'ad' && focused && fresh && !adExpired, staleTime: 30_000,
    queryFn: ({ signal }) => api.similarAds(value, signal) });
  let title = 'التفاصيل';
  let body: ReactNode = <Fail retry={() => void query.refetch()} />;
  if (query.isPending && online !== false) body = <LoadingState />;
  else if (result && !adExpired) {
    if (result.kind === 'store') {
      title = result.data.store.name;
      body = <>
        <View style={styles.detailPhoto}><MarketImage image={result.data.store.image} full /></View>
        {result.data.store.activity ? <AppText color={colors.muted}>{result.data.store.activity}</AppText> : null}
        {result.data.store.description ? <AppText>{result.data.store.description}</AppText> : null}
        <AppText variant="subtitle">إعلانات المتجر</AppText>
        <View style={styles.catalog}>{result.data.items.slice(0, 10)
          .filter((item) => !item.expiresAt || item.expiresAt > now)
          .map((ad) => <View key={ad.id} style={styles.catalogItem}><AdCard ad={ad} fresh={fresh} /></View>)}</View>
        {!result.data.items.length && <AppText color={colors.muted}>لا توجد إعلانات متاحة.</AppText>}
      </>;
    } else {
      const data = result.data;
      title = data.title;
      const money = result.kind === 'ad'
        ? result.data.onContact ? 'السعر عند التواصل' : marketMoney(result.data.price, result.data.currency)
        : marketMoney(result.data.amount, result.data.currency);
      body = <>
        {result.kind === 'ad' ? <AdGallery key={value} images={data.images} title={data.title} />
          : <View style={styles.detailPhoto}><MarketImage image={data.images[0]} full /></View>}
        {fresh && money ? <AppText variant="subtitle" color={colors.selected}>{money}</AppText> : null}
        {data.location ? <AppText color={colors.muted}>{data.location}</AppText> : null}
        {result.kind === 'auction' && fresh && <AppText color={colors.warning}>
          {result.data.endAt <= now ? 'انتهى المزاد' : result.data.status === 'live'
            ? `ينتهي خلال ${auctionTime(result.data.endAt, now)}` : 'موعد المزاد لم يبدأ بعد'}
        </AppText>}
        {data.description ? <AppText>{data.description}</AppText> : null}
        {result.kind === 'ad' && <>
          {fresh && <FavoriteButton key={value} adId={value} />}
          {fresh && <AdReport key={value + '-report'} id={value} />}
          {fresh && result.data.adType === 'sell' && <OpenListingConversation key={value + '-conversation'}
            adId={value} sellerId={result.data.sellerId} sellerName={result.data.sellerName} />}
          {result.data.sellerName ? <View style={styles.category}>
            <View style={styles.sellerPhoto}><MarketImage image={result.data.sellerImage} /></View>
            <View style={styles.flex}>
              <AppText variant="label">{result.data.sellerName}</AppText>
              {result.data.sellerStore ? <AppText variant="caption" color={colors.muted}>{result.data.sellerStore}</AppText> : null}
            </View>
          </View> : null}
          {result.data.sellerStoreSlug && <AppButton label="زيارة المتجر" tone="secondary" icon="storefront-outline"
            onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: result.data.sellerStoreSlug! } })} />}
          {fresh && <AppButton label="مشاركة الإعلان" tone="secondary" icon="share-social-outline" onPress={() => {
            const message = data.title + '\nhttps://souqak-yem.com/ad/' + encodeURIComponent(value);
            void Share.share({ title: data.title, message }).catch(() => Alert.alert('تعذرت مشاركة الإعلان'));
          }} />}
          {fresh && similar.isError && <AppButton label="إعادة تحميل الإعلانات المشابهة" tone="secondary"
            onPress={() => void similar.refetch()} />}
          {fresh && Boolean(similar.data?.length) && <>
            <AppText variant="subtitle">إعلانات مشابهة</AppText>
            <View style={styles.catalog}>{similar.data?.filter((ad) => ad.expiresAt === null || ad.expiresAt > now)
              .map((ad) => <View key={ad.id} style={styles.catalogItem}><AdCard ad={ad} fresh={now - similar.dataUpdatedAt <= freshness} /></View>)}</View>
          </>}
        </>}
      </>;
    }
  }
  return <AppScreen standalone>
    <Title label={title} />
    {result && !fresh && <AppText accessibilityRole="alert" color={colors.warning}>المعلومات المعروضة قديمة. حدّث الصفحة لتأكيد السعر أو الحالة.</AppText>}
    {body}
  </AppScreen>;
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  back: { width: size.touch, height: size.touch, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  detailPhoto: { width: '100%', aspectRatio: 1.45, borderRadius: radius.card, overflow: 'hidden' },
  sellerPhoto: { width: size.touch, height: size.touch, borderRadius: radius.round, overflow: 'hidden' },
  catalog: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  catalogItem: { flexBasis: '47%', flexGrow: 1 },
  directory: { padding: space.lg, gap: space.md },
  category: { minHeight: size.touch, borderRadius: radius.card, borderWidth: 1,
    padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
});
