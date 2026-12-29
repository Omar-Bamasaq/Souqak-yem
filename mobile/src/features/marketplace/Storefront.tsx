import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Linking, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { isPublicSlug, type Ad, type decodeStoreDetail } from '../../api/marketplace';
import { AppCard } from '../../components/AppCard';
import { Badge } from '../../components/Badge';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { SurfaceTheme, useAppTheme } from '../../design/theme';
import { StoreTypography } from './StoreTypography';
import { radius, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { AdCard, MarketImage } from './Cards';
import { freshness, useClock } from './queries';
import { StoreSections } from './StoreSections';
import { AddStoreCartItem } from './StoreCart';

type Store = ReturnType<typeof decodeStoreDetail>;
const key = ['public', api.origin, 'storefront'] as const;

export function StorefrontScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const router = useRouter();
  const focused = useScreenFocused();
  const valid = isPublicSlug(slug);
  const { online } = useDataState();
  const store = useQuery({ queryKey: [...key, slug], enabled: valid && focused && online !== false,
    staleTime: freshness, queryFn: ({ signal }) => api.store(slug!, signal) });
  if (store.data) return <Catalog key={store.data.store.id} root={store.data}
    updatedAt={store.dataUpdatedAt} refreshStore={() => { void store.refetch(); }} storeFailed={store.isError} />;
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/stores')} />
    {!valid || store.isError || online === false
      ? <ErrorState title="المتجر غير متاح" description="تحقق من الاتصال أو حاول فتح المتجر مرة أخرى."
        onRetry={valid && online !== false ? () => void store.refetch() : undefined} />
      : <LoadingState />}
  </AppScreen>;
}

function Catalog({ root, updatedAt, refreshStore, storeFailed }: {
  root: Store; updatedAt: number; refreshStore: () => void; storeFailed: boolean;
}) {
  const { store } = root;
  const router = useRouter();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [offers, setOffers] = useState(false);
  const list = useRef<FlatList<Ad>>(null);
  const anchors = useRef<Record<string, number>>({});
  const discounts = root.discounts && offers;
  const initial = !category && !query && !discounts;
  const catalog = useInfiniteQuery({
    queryKey: [...key, store.slug, 'catalog', category, query, discounts],
    initialPageParam: 1, enabled: focused && online !== false && !storeFailed, staleTime: freshness,
    initialData: initial ? { pages: [root], pageParams: [1] } : undefined,
    initialDataUpdatedAt: initial ? updatedAt : undefined,
    queryFn: ({ pageParam, signal }) => api.storeCatalog(store.slug, { page: pageParam, category, query, discounts }, signal),
    getNextPageParam: ({ page, pages }) => page < pages ? page + 1 : undefined,
  });
  const now = useClock();
  const products = useMemo(() => {
    const seen = new Set<string>();
    return (catalog.data?.pages.flatMap((page) => page.items) ?? []).filter((item) => {
      if (seen.has(item.id) || (item.expiresAt !== null && item.expiresAt <= now)) return false;
      seen.add(item.id);
      return true;
    });
  }, [catalog.data, now]);
  const fresh = online !== false && !catalog.isError && !storeFailed && now - catalog.dataUpdatedAt <= freshness;
  const sections = root.design?.sections ?? [];
  const catalogIndex = sections.findIndex(({ type }) => type === 'catalog');
  const before = catalogIndex < 0 ? sections : sections.slice(0, catalogIndex);
  const after = catalogIndex < 0 ? [] : sections.slice(catalogIndex + 1);
  const story = sections.find(({ type, props }) => type === 'story' &&
    (props.text || (Array.isArray(props.images) && props.images.length)));
  function navigate(target: 'products' | 'story' | 'contact') {
    if (target === 'story' && story && after.includes(story)) {
      list.current?.scrollToEnd();
      return;
    }
    const anchor = target === 'story' ? story?.id ?? 'products' : target;
    list.current?.scrollToOffset({ offset: anchors.current[anchor] ?? 0 });
  }
  const measure = (id: string, y: number) => { anchors.current[id] = y; };
  const sectionProps = { root, fresh: fresh && now - updatedAt <= freshness, now, discounts, chooseCategory: setCategory, navigate };

  const template = root.design?.templateId;
  const pageColor = root.design?.pageBackgroundColor;
  const infoColor = root.design?.storeInfoBackgroundColor;
  const singleColumn = template === 'pulse';
  return <StoreTypography font={root.design?.font}><SurfaceTheme background={pageColor}><SafeAreaView style={[styles.screen, { backgroundColor: pageColor ?? colors.background }]}>
    <FlatList key={singleColumn ? 'single' : 'grid'} ref={list} data={products} keyExtractor={(item) => item.id}
      numColumns={singleColumn ? 1 : 2} columnWrapperStyle={singleColumn ? undefined : styles.columns}
      contentContainerStyle={styles.content} refreshing={catalog.isRefetching}
      onRefresh={() => { if (online !== false) { refreshStore(); void catalog.refetch(); } }}
      onEndReached={() => { if (catalog.hasNextPage && !catalog.isFetching && !storeFailed && online !== false) void catalog.fetchNextPage(); }}
      ListHeaderComponent={<View style={styles.header}>
        <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/stores')} />
        <View style={[styles.cover, template === 'editorial' && styles.editorialCover, template === 'hearth' && styles.hearthCover]}>
          <MarketImage image={root.cover || store.image} full />
        </View>
        <SurfaceTheme background={infoColor}><AppCard style={infoColor ? { backgroundColor: infoColor } : undefined}>
        <Badge label={root.family ? 'أسرة منتجة' : 'متجر'} />
        <AppText variant="title" accessibilityRole="header">{store.name}</AppText>
        {root.cartEnabled && <AppButton label="سلة المتجر" icon="cart-outline" tone="secondary"
          onPress={() => router.push('/market/store-cart')} />}
        {store.activity && <AppText>{store.activity}</AppText>}
        {root.location && <AppText>{root.location}</AppText>}
        {store.description && <AppText>{store.description}</AppText>}
        </AppCard></SurfaceTheme>
        <View style={styles.actions} onLayout={({ nativeEvent }) => measure('contact', nativeEvent.layout.y)}>
          <AppButton label="مشاركة المتجر" icon="share-social-outline" tone="secondary" onPress={() => {
            const url = 'https://souqak-yem.com/store/' + encodeURIComponent(store.slug);
            void Share.share({ title: store.name, message: store.name + '\n' + url }).catch(() => Alert.alert('تعذّرت المشاركة'));
          }} />
          {!!root.phone && !storeFailed && <AppButton label="اتصال" icon="call-outline" tone="secondary"
            onPress={() => void Linking.openURL('tel:' + root.phone).catch(() => Alert.alert('تعذّر فتح الاتصال'))} />}
        </View>
        <StoreSections {...sectionProps} sections={before} measure={measure} />
        <AppCard onLayout={({ nativeEvent }) => measure('products', nativeEvent.layout.y)}>
          <AppText variant="subtitle">المنتجات</AppText>
        <AppInput label="بحث في المتجر" value={term} maxLength={100} icon="search-outline"
          onChangeText={setTerm} onSubmitEditing={() => setQuery(term.trim())} returnKeyType="search" />
        <AppButton label="بحث" tone="secondary" onPress={() => setQuery(term.trim())} />
        {root.categories.length > 0 && <AppOptionPicker label="أقسام المتجر" options={root.categories}
          value={category} change={setCategory} />}
        {root.discounts && <AppButton label={discounts ? 'عرض كل المنتجات' : 'عرض التخفيضات'}
          tone="secondary" onPress={() => setOffers(!discounts)} />}
        </AppCard>
        {!fresh && products.length > 0 && <AppText accessibilityRole="alert" color={colors.warning}>
          بيانات المنتجات المعروضة قديمة. حدّث الصفحة لتأكيد السعر والتوفر.
        </AppText>}
      </View>}
      ListEmptyComponent={online === false || catalog.isError || storeFailed
        ? <ErrorState title="كتالوج المتجر غير متاح" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => { refreshStore(); void catalog.refetch(); }} />
        : catalog.isPending ? <LoadingState /> : <AppText>لا توجد منتجات مطابقة.</AppText>}
      ListFooterComponent={<View style={styles.header}>
        {catalog.isFetchingNextPage ? <LoadingState /> : null}
        <StoreSections {...sectionProps} sections={after} measure={() => undefined} />
      </View>}
      renderItem={({ item }) => <View style={singleColumn ? undefined : styles.item}><SurfaceTheme background={root.design?.productCardBackgroundColor}>
          <AdCard ad={item} fresh={fresh} horizontal={singleColumn} horizontalTheme={!!root.design?.productCardBackgroundColor} />
        </SurfaceTheme>
        {root.cartEnabled && fresh && item.available === true && item.stock !== 0 &&
          item.adType === 'sell' && !item.onContact && item.price !== null && <AddStoreCartItem id={item.id} />}
      </View>} />
  </SafeAreaView></SurfaceTheme></StoreTypography>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: space.lg, gap: space.md },
  header: { gap: space.md }, cover: { aspectRatio: 2, borderRadius: radius.card, overflow: 'hidden' },
  editorialCover: { aspectRatio: 1.45, borderRadius: 0 }, hearthCover: { borderRadius: radius.hero },
  columns: { gap: space.md }, item: { flex: 1, maxWidth: '49%' },
  actions: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
