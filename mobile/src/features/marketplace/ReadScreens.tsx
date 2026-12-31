import { useScreenFocused } from '../../navigation/focus';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Alert, FlatList, Image, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { searchFilters } from '../../api/search';
import { AppIcon } from '../../components/AppIcon';
import { AppButton } from '../../components/AppButton';
import { Badge } from '../../components/Badge';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppearanceButton } from '../../components/AppHeader';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { searchSorts, searchTypes } from '../foundation/SearchScreen';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { AdCard, AuctionCard, MarketImage, StoreCard } from './Cards';
import { AdGallery } from './AdGallery';
import { AdReport } from './AdReport';
import { ListingSocial } from './ListingSocial';
import { ListingContacts } from './ListingContacts';
import { SecurePurchase } from './SecureOrders';
import { useAuth } from '../../auth/AuthProvider';
import { CurrencyCalculator } from './CurrencyCalculator';
import { AuctionDetails } from './AuctionDetails';
import { FavoriteButton } from './Favorites';
import { OpenListingConversation } from '../messages/Conversations';
import { MarketplaceFeed } from './HomeScreen';
import { categoryIconBySlug, categoryIcons } from './site-icons';
import { canDisplayCondition } from './listing-condition';
import { auctionTime, marketMoney } from './presentation';
import { freshness, useClock, useMarketplaceSections, useVerifiedDirectory } from './queries';

const readKey = ['public', api.origin, 'market-detail'] as const;
const resultsLayoutKey = 'souqak.market.results-layout';

function Title({ label, appearance = false }: { label: string; appearance?: boolean }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  return <View style={styles.titleRow}>
    <Pressable accessibilityRole="button" accessibilityLabel="رجوع" testID="market-back"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
      style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.pressed : colors.tint }]}>
      <AppIcon name="arrow-forward" color={colors.selected} />
    </Pressable>
    <AppText accessibilityRole="header" variant="title" style={styles.flex}>{label}</AppText>
    {appearance && <AppearanceButton />}
  </View>;
}

function Fail({ retry }: { retry: () => void }) {
  return <ErrorState title="المحتوى غير متاح" description="تحقق من الاتصال ثم أعد المحاولة." onRetry={retry} />;
}

export function ResultsScreen({ tab = false }: { tab?: boolean }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [layout, setLayout] = useState<'gallery' | 'list'>('gallery');
  const [layoutBusy, setLayoutBusy] = useState(true);
  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(resultsLayoutKey).catch(() => null).then((saved) => {
      if (!active) return;
      if (saved === 'list') setLayout('list');
      setLayoutBusy(false);
    });
    return () => { active = false; };
  }, []);
  const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
  const category = isPublicId(params.category) ? params.category : undefined;
  const search = typeof params.search === 'string' ? params.search.trim().slice(0, 50) : undefined;
  const [term, setTerm] = useState(search ?? '');
  useEffect(() => setTerm(search ?? ''), [search]);
  const featured = params.featured === '1';
  const smart = params.mode === 'search';
  const showControls = tab || smart || Boolean(category) || params.mode === 'browse';
  const filters = searchFilters(params);
  const clearLabels: Record<string, string> = {
    minPrice: 'الحد الأدنى للسعر', maxPrice: 'الحد الأعلى للسعر', governorateId: 'المحافظة',
    cityId: 'المدينة', subCategoryId: 'الفئة الفرعية', adType: 'نوع الإعلان', currency: 'العملة',
    conditions: 'الحالة', verifiedOnly: 'التوثيق', sort: 'الترتيب',
  };
  const activeFilters = Object.entries(filters);
  const title = typeof params.title === 'string' ? params.title.slice(0, 80) : undefined;
  const label = featured ? 'الإعلانات المميزة' : search ? `نتائج «${search}»`
    : title && category ? title : 'إعلانات السوق';
  function openFilters() {
    router.push({ pathname: '/market/search-filters',
      params: { edit: '1', fromTab: tab ? '1' : '', mode: smart ? 'search' : 'browse', search, category, title, featured: featured ? '1' : '', ...filters } });
  }

  function update(remaining: Record<string, string>, options: { clearCategory?: boolean; clearFeatured?: boolean } = {}) {
    router.replace({ pathname: tab ? '/search' : '/market/results', params: {
      ...(search ? { search } : {}),
      ...(category && !options.clearCategory ? { category, title } : {}),
      ...(showControls ? { mode: smart ? 'search' : 'browse' } : {}),
      ...(featured && !options.clearFeatured ? { featured: '1' } : {}),
      ...remaining,
    } });
  }

  function select(name: string, value: string) {
    if (value) update({ ...filters, [name]: value });
    else remove(name);
  }

  function remove(name: string) {
    const remaining = { ...filters };
    delete remaining[name];
    if (name === 'governorateId') delete remaining.cityId;
    if (name === 'subCategoryId' || name === 'category') {
      if (name === 'category') delete remaining.subCategoryId;
      for (const key of Object.keys(remaining)) if (key.startsWith('attr_')) delete remaining[key];
    }
    update(remaining, { clearCategory: name === 'category', clearFeatured: name === 'featured' });
  }

  return <MarketplaceFeed tab={tab} category={category} search={search} featured={featured} filters={filters} smart={smart}
    gallery={layout === 'gallery'}
    searchGuide={smart ? <AppCard>
      <AppText variant="subtitle">حوّل منتجًا خارجيًا إلى صفقة آمنة</AppText>
      <AppText>اطّلع على آلية الشراء الآمن ومتابعة الطلبات.</AppText>
      <AppButton label="كيف يعمل الشراء الآمن؟" tone="secondary" onPress={() => router.push('/secure-deal-explanation')} />
    </AppCard> : undefined}
    onCorrection={(suggestion) => router.setParams({ search: suggestion })}
    heading={<>
      {!tab && <Title label={label} />}
      <AppInput hideLabel label="عبارة البحث" placeholder="ابحث عن إعلان" icon="search-outline"
        value={term} maxLength={50} onChangeText={setTerm} returnKeyType="search"
        onSubmitEditing={() => router.setParams({ search: term.trim(), mode: term.trim() ? 'search' : 'browse' })} />
      <View style={styles.layoutPicker} accessibilityLabel="طريقة عرض النتائج">
        {(['gallery', 'list'] as const).map((option) => {
          const selected = layout === option;
          const name = option === 'gallery' ? 'شبكة' : 'قائمة';
          return <Pressable key={option} testID={`market-layout-${option}`}
            accessibilityRole="button" accessibilityState={{ selected, disabled: layoutBusy }}
            disabled={layoutBusy} style={[styles.layoutOption, { backgroundColor: selected ? colors.tint : colors.surface,
              borderColor: selected ? colors.selected : colors.border }]}
            onPress={async () => {
              if (selected) return;
              setLayout(option);
              setLayoutBusy(true);
              try { await SecureStore.setItemAsync(resultsLayoutKey, option); }
              catch { Alert.alert('تعذّر حفظ العرض', 'يسري الاختيار على هذه الشاشة حاليًا.'); }
              finally { setLayoutBusy(false); }
            }}>
            <AppIcon name={option === 'gallery' ? 'grid-outline' : 'list-outline'} size={18}
              color={selected ? colors.selected : colors.muted} />
            <AppText variant="caption" color={selected ? colors.selected : colors.muted}>{name}</AppText>
          </Pressable>;
        })}
      </View>
      {showControls && <>
        <View style={styles.searchControls}>
          <View style={styles.flex}><AppButton layout="compact" label="الفلاتر" tone="secondary" icon="options-outline"
            onPress={openFilters} /></View>
          {tab && <AppButton layout="icon" label="الأقسام" tone="secondary" icon="grid-outline"
            onPress={() => router.push('/market/categories')} />}
          <View style={styles.flex}><AppOptionPicker inline label="الترتيب" options={searchSorts} value={filters.sort}
            change={(value) => select('sort', value)} /></View>
        </View>
        <View style={styles.searchControls}>
          {[{ id: '', name: 'الكل' }, ...searchTypes].map(({ id, name }) => <View key={id} style={styles.flex}>
            <AppButton label={name} tone={(filters.adType ?? '') === id ? 'primary' : 'secondary'}
              onPress={() => select('adType', id)} />
          </View>)}
        </View>
        {(activeFilters.length > 0 || category || featured) && <View style={styles.catalog}>
          {category && <AppButton layout="compact" label="إزالة القسم" tone="secondary" icon="close-outline" onPress={() => remove('category')} />}
          {featured && <AppButton layout="compact" label="إزالة المميزة فقط" tone="secondary" icon="close-outline" onPress={() => remove('featured')} />}
          {activeFilters.map(([name, value]) =>
            <AppButton key={name} label={`إزالة ${clearLabels[name] ?? 'خاصية الفئة'}${name === 'minPrice' || name === 'maxPrice' || name.startsWith('attr_') ? ' · ' + value : ''}`}
              layout="compact" tone="secondary" icon="close-outline" onPress={() => remove(name)} />)}
          <AppButton layout="compact" label="مسح الفلاتر" tone="secondary"
            onPress={() => update({}, { clearCategory: true, clearFeatured: true })} />
        </View>}
      </>}
    </>} />;
}

export function CategoriesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ parent?: string; title?: string }>();
  const parent = isPublicId(params.parent) ? params.parent : undefined;
  const { colors } = useAppTheme();
  const focused = useScreenFocused();
  const [term, setTerm] = useState('');
  const query = useQuery({ queryKey: [...readKey, 'categories', parent], enabled: focused,
    queryFn: ({ signal }) => parent ? api.categoryChildren(parent, signal) : api.categories(signal) });
  const visible = query.data?.filter((item) => item.name.includes(term.trim()));
  const openResults = (category: string, title?: string, subCategoryId?: string) =>
    router.push({ pathname: '/market/results', params: { category, title, subCategoryId } });
  return <AppScreen standalone>
    <View style={styles.categoryHeading}>
      <Title label={parent && params.title ? params.title : 'أقسام السوق'} />
      <AppText color={colors.muted}>{parent ? 'اختر فئة فرعية أو تصفّح القسم بالكامل.' : 'اختر قسمًا لتصفّح الفئات والإعلانات.'}</AppText>
      <AppInput label={parent ? 'ابحث عن فئة فرعية' : 'ابحث عن قسم'} icon="search-outline"
        value={term} onChangeText={setTerm} />
    </View>
    {parent && <AppButton label="عرض جميع إعلانات القسم" icon="grid-outline"
      onPress={() => openResults(parent, params.title)} />}
    {query.isPending ? <LoadingState /> : query.isError && !query.data ? <Fail retry={() => void query.refetch()} /> :
      visible?.length ? <View style={styles.categoryGrid}>
        {visible.map((item) => <Pressable key={item.id} accessibilityRole="link"
          onPress={() => parent ? openResults(parent, item.name, item.id)
            : router.push({ pathname: '/market/categories', params: { parent: item.id, title: item.name } })}
          style={({ pressed }) => [styles.categoryTile, { borderColor: colors.border,
            backgroundColor: pressed ? colors.pressed : colors.surface }]}>
          <View style={[styles.categoryGlyph, { backgroundColor: colors.tint }]}>
            <Image accessible={false} source={categoryIcons[categoryIconBySlug[item.slug] ?? categoryIconBySlug[item.slug.replace(/^nat005-/, '')]] ?? categoryIcons.other}
              style={styles.categoryImage} resizeMode="contain" />
          </View>
          <AppText variant="label">{item.name}</AppText>
          <AppText variant="caption" color={colors.muted}>{`${item.adCount.toLocaleString('ar')} إعلان`}</AppText>
        </Pressable>)}
      </View> : <View style={styles.categoryHeading}>
        <AppText variant="subtitle">{term.trim() ? 'لا توجد نتائج مطابقة' : parent ? 'لا توجد فئات فرعية' : 'لا توجد أقسام متاحة'}</AppText>
        {!!term.trim() && <AppButton label="مسح البحث" tone="secondary" onPress={() => setTerm('')} />}
      </View>}
  </AppScreen>;
}

export function StoresScreen() {
  const router = useRouter();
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
      ListHeaderComponent={<View style={styles.catalog}>
        <Title label="المتاجر الموثّقة" />
        <AppButton label="دليل المتاجر والأسر المنتجة" tone="secondary" onPress={() => router.push('/market/store-directory')} />
      </View>}
      renderItem={({ item }) => <StoreCard store={item} verified />}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.primary]} />}
      onEndReached={() => { if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage(); }}
      onEndReachedThreshold={0.35}
      ListEmptyComponent={query.isPending && online !== false ? <LoadingState /> : !fresh
        ? <Fail retry={() => void query.refetch()} /> : <AppText>لا توجد متاجر موثّقة متاحة الآن.</AppText>} />
  </SafeAreaView>;
}

export function AuctionsScreen() {
  const router = useRouter();
  const { auctions, online } = useMarketplaceSections(useScreenFocused());
  const now = useClock(1000);
  const fresh = online !== false && !auctions.isError && now - auctions.dataUpdatedAt <= freshness;
  const items = fresh ? (auctions.data ?? []).filter((item) => item.status === 'live' && item.endAt > now) : [];
  return <AppScreen standalone>
    <Title label="المزادات الجارية" />
    <AppButton label="مزاداتي" tone="secondary" onPress={() => router.push('/market/my-auctions')} />
    {auctions.isPending && online !== false ? <LoadingState /> : !fresh ? <Fail retry={() => void auctions.refetch()} />
      : items.length ? items.map((auction) => <AuctionCard key={auction.id} auction={auction} now={now} />)
        : <AppText>لا توجد مزادات جارية الآن.</AppText>}
  </AppScreen>;
}

export function DetailScreen({ kind }: { kind: 'ad' | 'auction' }) {
  const router = useRouter();
  const { state } = useAuth();
  const { id: key } = useLocalSearchParams<{ id?: string }>();
  const value = typeof key === 'string' ? key : '';
  const { online } = useDataState();
  const focused = useScreenFocused();
  const now = useClock(1000);
  const { colors } = useAppTheme();
  const query = useQuery({
    queryKey: [...readKey, kind, value], enabled: focused && online !== false, staleTime: 30_000,
    refetchInterval: kind === 'auction' && focused && online !== false ? 15_000 : false,
    queryFn: async ({ signal }) => {
      if (kind === 'ad') return { kind, data: await api.ad(value, signal) } as const;
      return { kind, data: await api.auction(value, signal) } as const;
    },
  });
  const result = query.data;
  const fresh = !query.isError && online !== false && now - query.dataUpdatedAt <= freshness;
  const adExpired = result?.kind === 'ad' && result.data.expiresAt !== null && result.data.expiresAt <= now;
  const similar = useQuery({ queryKey: [...readKey, 'similar', value],
    enabled: result?.kind === 'ad' && focused && fresh && !adExpired, staleTime: 30_000,
    queryFn: ({ signal }) => api.similarAds(value, signal) });
  const sellerId = result?.kind === 'ad' ? result.data.sellerId : null;
  const ownAd = state.kind === 'authenticated' && sellerId === state.user.id;
  const sellerReviews = useQuery({
    queryKey: ['public', api.origin, 'seller-reviews', sellerId],
    enabled: focused && fresh && !adExpired && !!sellerId && result?.kind === 'ad' && !result.data.storeProduct,
    staleTime: 30_000, queryFn: ({ signal }) => api.sellerReviews(sellerId!, signal),
  });
  let title = 'التفاصيل';
  let body: ReactNode = <Fail retry={() => void query.refetch()} />;
  if (query.isPending && online !== false) body = <LoadingState />;
  else if (result && !adExpired) {
    const data = result.data;
    title = result.kind === 'ad' ? 'تفاصيل الإعلان' : data.title;
    const money = result.kind === 'ad'
      ? result.data.onContact ? 'السعر عند التواصل' : marketMoney(result.data.price, result.data.currency)
      : marketMoney(result.data.amount, result.data.currency);
    body = <>
      <AdGallery key={value} images={data.images} title={data.title} edgeToEdge={result.kind === 'ad'} />
      {result.kind === 'auction' && fresh && money ? <AppText variant="subtitle" color={colors.selected}>{money}</AppText> : null}
      {result.kind === 'auction' && data.location ? <AppText color={colors.muted}>{data.location}</AppText> : null}
      {result.kind === 'auction' && fresh && <AppText color={colors.warning}>
        {result.data.endAt <= now ? 'انتهى المزاد' : result.data.status === 'live'
          ? `ينتهي خلال ${auctionTime(result.data.endAt, now)}` : 'موعد المزاد لم يبدأ بعد'}
      </AppText>}
      {result.kind === 'auction' && data.description ? <AppText>{data.description}</AppText> : null}
      {result.kind === 'auction' && <AuctionDetails key={value} auction={result.data} fresh={fresh} now={now} refresh={query.refetch} />}
      {result.kind === 'ad' && <>
        <AppCard style={styles.detailCard}>
          <AppText variant="subtitle" accessibilityRole="header">{data.title}</AppText>
          <View style={styles.detailBadges}>
            {result.data.adType === 'order' && <Badge label="طلب شراء" />}
            {fresh && result.data.featured && <Badge label="إعلان مميز" />}
            {fresh && result.data.sold && <Badge label="مباع" tone="warning" />}
            {!result.data.storeProduct && result.data.adType === 'sell' &&
              canDisplayCondition(result.data.categories[0]?.name) && ['new', 'used', 'like_new'].includes(result.data.condition) && <Badge
                label={result.data.condition === 'new' ? 'جديد' : result.data.condition === 'like_new' ? 'كالجديد' : 'مستعمل'} tone="success" />}
          </View>
        {fresh && result.data.storeProduct && <AppText color={colors.muted}>
          {result.data.stock === 0 ? 'نفد المخزون' : result.data.available === false ? 'غير متوفر'
            : result.data.stock === null ? 'متوفر' : `متوفر · المتبقي ${result.data.stock.toLocaleString('ar')}`}
        </AppText>}
          {fresh && money ? <AppText variant="title" color={colors.selected}>{money}</AppText> : null}
          {data.location ? <View style={styles.detailBadges}>
            <AppIcon name="location-outline" color={colors.muted} /><AppText color={colors.muted}>{data.location}</AppText>
          </View> : null}
        {fresh && !result.data.onContact && result.data.price !== null && result.data.currency &&
          <CurrencyCalculator key={`${value}:${result.data.price}:${result.data.currency}`}
            price={result.data.price} currency={result.data.currency} />}
        </AppCard>
        <AppCard>
          <AppText variant="subtitle" accessibilityRole="header">البائع والتواصل</AppText>
        {result.data.sellerName ? <View style={styles.sellerRow}>
          <View style={styles.sellerPhoto}><MarketImage image={result.data.sellerImage} /></View>
          <View style={styles.flex}>
            <AppText variant="label">{result.data.sellerName}</AppText>
            {result.data.detailSellerVerified && <AppText variant="caption" color={colors.selected}>بائع موثّق</AppText>}
            {sellerReviews.data?.items.length && sellerReviews.data.average !== null ? <AppText variant="caption" color={colors.selected}>
              تقييم البائع · {sellerReviews.data.average.toLocaleString('ar', { maximumFractionDigits: 1 })} / ٥
            </AppText> : null}
            {result.data.sellerStore ? <AppText variant="caption" color={colors.muted}>{result.data.sellerStore}</AppText> : null}
            {result.data.sellerSince !== null && <AppText variant="caption" color={colors.muted}>
              عضو منذ {new Date(result.data.sellerSince).toLocaleDateString('ar', { month: 'long', year: 'numeric' })}
            </AppText>}
          </View>
        </View> : null}
        <View style={styles.detailBadges}>
        {result.data.sellerStoreSlug && <AppButton layout="compact" label="زيارة المتجر" tone="secondary" icon="storefront-outline"
          onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: result.data.sellerStoreSlug! } })} />}
        {!result.data.sellerStoreSlug && result.data.sellerId && <AppButton layout="compact" label="ملف البائع" tone="secondary" icon="person-outline"
          onPress={() => router.push({ pathname: '/market/seller/[id]', params: { id: result.data.sellerId! } })} />}
        {fresh && !result.data.sold && result.data.status === 'approved' && result.data.adType === 'sell' && <OpenListingConversation key={value + '-conversation'}
          adId={value} sellerId={result.data.sellerId} sellerName={result.data.sellerName} />}
        </View>
          {fresh && <ListingContacts ad={result.data} />}
        </AppCard>
        {fresh && <AppCard style={styles.detailCard}>
          <View style={styles.detailBadges}>
        {ownAd && !result.data.sold && <AppButton layout="compact" label={result.data.detailStoreType ? 'تعديل المنتج' : 'تعديل الإعلان'}
          tone="secondary" icon="create-outline" onPress={() => {
            const type = result.data.detailStoreType;
            if (type) router.push({ pathname: '/market/store-product', params: { id: value, type } });
            else router.push({ pathname: '/market/edit-listing/[id]', params: { id: value } });
          }} />}
        {fresh && <FavoriteButton key={value} adId={value} />}
        {fresh && result.data.status === 'approved' && <AdReport key={value + '-report'} id={value} />}
        {fresh && <AppButton layout="compact" label="مشاركة الإعلان" tone="secondary" icon="share-social-outline" onPress={() => {
          const message = data.title + '\nhttps://souqak-yem.com/ad/' + encodeURIComponent(value);
          void Share.share({ title: data.title, message }).catch(() => Alert.alert('تعذرت مشاركة الإعلان'));
        }} />}
          </View>
        </AppCard>}
        {data.description ? <AppCard>
          <AppText variant="subtitle" accessibilityRole="header">وصف الإعلان</AppText>
          <AppText>{data.description}</AppText>
        </AppCard> : null}
        <AppCard>
          <AppText variant="subtitle" accessibilityRole="header">القسم ومعلومات الإعلان</AppText>
        <View style={styles.detailBadges}>
        {result.data.categories.map((category, index, trail) => <AppButton layout="compact" key={category.id} label={category.name}
          tone="secondary" onPress={() => router.push({
            pathname: '/market/results',
            params: { category: trail[0].id, title: category.name, subCategoryId: index > 0 ? category.id : undefined },
          })} />)}
        {result.data.tags.map((tag) => <AppButton layout="compact" key={tag} label={'#' + tag} tone="secondary"
          onPress={() => router.push({ pathname: '/market/tag/[key]', params: { key: tag } })} />)}
        </View>
        {result.data.publishedAt !== null && <AppText color={colors.muted}>
          نُشر في {new Date(result.data.publishedAt).toLocaleDateString('ar')}
        </AppText>}
        {fresh && result.data.views !== null && <AppText color={colors.muted}>
          {result.data.views.toLocaleString('ar')} مشاهدة
        </AppText>}
        {fresh && result.data.contacts !== null && <AppText color={colors.muted}>
          {result.data.contacts > 20 ? 'أكثر من ٢٠ تواصل' : `${result.data.contacts.toLocaleString('ar')} تواصل`}
        </AppText>}
        {fresh && result.data.negotiable && <AppText color={colors.selected}>السعر قابل للتفاوض</AppText>}
        </AppCard>
        {fresh && result.data.adType === 'sell' && !result.data.storeProduct && !result.data.sold && result.data.sellerId &&
          !(state.kind === 'authenticated' && state.user.id === result.data.sellerId) &&
          !['الوظائف', 'الخدمات', 'طلب شراء', 'العقارات', 'المركبات'].includes(result.data.categories[0]?.name.trim() ?? '') &&
          <SecurePurchase key={value} ad={result.data} />}
        {result.data.specifications.length > 0 && <>
          <AppText variant="subtitle" accessibilityRole="header">المواصفات</AppText>
          {result.data.specifications.map((item, index) => <View key={item.label + index}
            style={[styles.category, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppText color={colors.muted} style={styles.flex}>{item.label}</AppText>
            <AppText variant="label" style={styles.flex}>{item.value}</AppText>
          </View>)}
        </>}
        {fresh && result.data.delivery && <AppText color={colors.selected}>خدمة التوصيل متاحة</AppText>}
        {fresh && <AppCard>
          <AppText variant="subtitle" accessibilityRole="header">التعليقات والتقييمات</AppText>
          <ListingSocial key={value} adId={value} sellerId={result.data.sellerId} sale={result.data.adType === 'sell'} />
        </AppCard>}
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
  return <AppScreen standalone header={<Title label={title} appearance />}>
    {result && !fresh && <AppText accessibilityRole="alert" color={colors.warning}>المعلومات المعروضة قديمة. حدّث الصفحة لتأكيد السعر أو الحالة.</AppText>}
    {body}
  </AppScreen>;
}

const styles = StyleSheet.create({
  layoutPicker: { flexDirection: 'row', gap: space.xs },
  layoutOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: size.touch,
    paddingHorizontal: space.md, gap: space.xs, borderWidth: 1, borderRadius: radius.card },
  searchControls: { direction: 'rtl', flexDirection: 'row', alignItems: 'stretch', gap: space.sm },
  categoryHeading: { gap: space.md },
  categoryGrid: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  categoryTile: { width: '48%', borderWidth: 1, borderRadius: radius.card, padding: space.md,
    minHeight: 112, gap: space.sm, alignItems: 'flex-start' },
  categoryGlyph: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  categoryImage: { width: 32, height: 32 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  back: { width: size.touch, height: size.touch, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  detailCard: { gap: space.md },
  detailBadges: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  sellerRow: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.md },
  sellerPhoto: { width: size.touch, height: size.touch, borderRadius: radius.round, overflow: 'hidden' },
  catalog: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  catalogItem: { flexBasis: '47%', flexGrow: 1 },
  directory: { padding: space.lg, gap: space.md },
  category: { minHeight: size.touch, borderRadius: radius.card, borderWidth: 1,
    padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
});
