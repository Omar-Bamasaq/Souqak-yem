import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, View,
  type ListRenderItem } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AppearanceButton } from '../../components/AppHeader';
import { useAuth } from '../../auth/AuthProvider';
import { AppIcon } from '../../components/AppIcon';
import { AppModal } from '../../components/AppModal';
import { AppText } from '../../components/AppText';
import { AppButton } from '../../components/AppButton';
import { usePublicCategories } from '../../data/public-queries';
import { useAppTheme } from '../../design/theme';
import { useScreenFocused } from '../../navigation/focus';
import { countRender, localPerformance, markPerformance } from '../../performance/local-profile';
import type { Ad, CampaignPosition } from '../../api/marketplace';
import { AdCard, AuctionCard, StoreCard } from './Cards';
import { AdministrativePlacement, Gradient, HomeCampaignPopup, HomeTrustCards, InFeedPromotion, ServiceCarousel } from './HomePromotions';
import { SponsoredSlot } from './SponsoredSlot';
import { useAdministrativeCampaigns } from './administrative-campaigns';
import { freshness, useAdsFeed, useClock, useDeadline, useMarketplaceSections } from './queries';
import { homeGradients } from './service-content';
import { categoryIconBySlug, categoryIcons, serviceIcons } from './site-icons';
import { galleryRows } from './gallery-rows';

const shortcuts = [
  { name: 'متاجر', icon: 'store', href: '/market/stores', ink: '#2563eb', tint: '#eff6ff' },
  { name: 'أسر منتجة', icon: 'family', href: '/market/stores?type=family-production', ink: '#c026d3', tint: '#fdf4ff' },
  { name: 'الخدمات الرقمية', icon: 'payment', href: '/market/digital-services', ink: '#0891b2', tint: '#ecfeff' },
  { name: 'تسعيرة', icon: 'quote', href: '/market/quotes', ink: '#7c3aed', tint: '#f5f3ff' },
  { name: 'مزادات', icon: 'auction', href: '/market/auctions', ink: '#d97706', tint: '#fffbeb' },
  { name: 'حجوزات', icon: 'booking', href: '/market/bookings', ink: '#059669', tint: '#ecfdf5' },
] as const;

const countFormat = new Intl.NumberFormat('ar-EG');
const brand = require('../../../assets/souqak.png');
const lookupCategory = (slug: string, name: string) => categoryIcons[categoryIconBySlug[slug] ??
  (/إلكترون|هاتف|جوال/u.test(name) ? 'marketElectronics' : /سيار|مركب/u.test(name) ? 'marketCars' :
    /أثاث|منزل/u.test(name) ? 'marketFurniture' : /عقار/u.test(name) ? 'marketProperty' :
      /تصوير|صوتيات/u.test(name) ? 'camera' : 'marketOther')] ?? categoryIcons.other;

function SectionHeading({ title, subtitle, action, onPress }: {
  title: string; subtitle?: string; action?: string; onPress?: () => void;
}) {
  const { colors, scheme } = useAppTheme();
  const blue = scheme === 'light' ? '#2563eb' : '#60a5fa';
  return <View style={styles.horizontal}>
    <View style={styles.grow}>
      <AppText variant="subtitle" accessibilityRole="header">{title}</AppText>
      {subtitle ? <AppText variant="caption" color={colors.muted}>{subtitle}</AppText> : null}
    </View>
    {action && onPress && <Pressable accessibilityRole="link" onPress={onPress} style={styles.inlineAction}>
      <AppText variant="caption" color={blue}>{action}</AppText>
      <AppIcon name="chevron-back" size={14} color={blue} />
    </Pressable>}
  </View>;
}

const MarketNav = memo(function MarketNav() {
  const router = useRouter();
  const { state } = useAuth();
  const { scheme } = useAppTheme();
  const [open, setOpen] = useState(false);
  const authenticated = state.kind === 'authenticated';
  const searchInk = scheme === 'dark' ? '#e4efff' : '#294772';
  return <View style={styles.nav}>
    <View style={styles.navTop}>
    <View style={styles.brand}>
      <Image source={brand} style={styles.logo} accessible={false} />
      <AppText variant="subtitle" color="#1d4ed8" accessibilityRole="header" numberOfLines={1}>سوقك</AppText>
    </View>
    <View style={styles.grow} />
    {authenticated && <Pressable accessibilityRole="link" accessibilityLabel="الإشعارات"
      testID="market-notifications" style={styles.notifications} onPress={() => router.push('/market/notifications')}>
      <AppIcon name="notifications-outline" color="#dbeafe" size={20} />
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel={authenticated ? 'قائمة الحساب' : 'القائمة'}
      testID="market-menu" onPress={() => setOpen(true)} style={({ pressed }) => [styles.menu, pressed && styles.searchPressed]}>
      {authenticated ? <Image source={brand} style={styles.logo} accessible={false} /> :
        <AppIcon name="menu-outline" color="#fff" size={21} />}
    </Pressable>
    </View>
    <Pressable accessibilityRole="link" accessibilityLabel="ابحث في سوقك" testID="market-search"
      onPress={() => router.navigate('/search')} style={({ pressed }) => [styles.search,
        scheme === 'dark' && styles.darkSearch, pressed && styles.searchPressed]}>
      <AppIcon name="search-outline" size={20} color={searchInk} />
      <AppText color={searchInk} style={styles.grow} numberOfLines={1}>ابحث عن إعلان أو متجر</AppText>
    </Pressable>
    {open && <AppModal open title="سوقك" onClose={() => setOpen(false)}>
      <Pressable accessibilityRole="link" style={styles.serviceOption} onPress={() => {
        setOpen(false); router.navigate('/account');
      }}><AppText>{authenticated ? 'حسابي' : 'تسجيل الدخول'}</AppText></Pressable>
      <Pressable accessibilityRole="link" style={styles.serviceOption} onPress={() => {
        setOpen(false); router.push('/market/categories');
      }}><AppText>تصفح حسب الفئة</AppText></Pressable>
      <AppearanceButton />
    </AppModal>}
  </View>;
});

const HomeHeader = memo(function HomeHeader({ notice }: {
  notice?: string;
}) {
  countRender('header');
  const router = useRouter();
  const { colors, scheme } = useAppTheme();
  const focused = useScreenFocused();
  const categories = usePublicCategories(focused);
  return <View style={styles.homeHeader}>
    <HomeCampaignPopup />
    <View style={styles.section}>
      <SectionHeading title="تصفح حسب الفئة" action="عرض الكل" onPress={() => router.push('/market/categories')} />
      {categories.data?.length ? <FlatList horizontal data={categories.data} keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
        renderItem={({ item }) => <Pressable accessibilityRole="link" accessibilityLabel={item.name + '، ' + item.adCount + ' إعلان'}
          testID={'market-category-' + item.slug} onPress={() => router.push({ pathname: '/market/results',
            params: { category: item.id, title: item.name } })} style={({ pressed }) => [styles.category, pressed && styles.pressed]}>
          <View style={[styles.categoryOrb, { backgroundColor: scheme === 'light' ? '#f8fafc' : '#1e293b', borderColor: colors.border }]}>
            <Image source={lookupCategory(item.slug, item.name)} style={styles.categoryArt} accessible={false} />
          </View>
          <AppText variant="label" numberOfLines={2} style={styles.categoryLabel}>{item.name}</AppText>
          <AppText variant="caption" style={[styles.count, { borderColor: colors.border }]} color={colors.muted}>
            {countFormat.format(item.adCount)} إعلان
          </AppText>
        </Pressable>} /> : categories.isPending ? <Skeleton count={3} /> :
        <AppText variant="caption" color={colors.muted}>تعذّر تحميل الأقسام الآن.</AppText>}
    </View>
    <AdministrativePlacement placement="global.notice" />
    {notice ? <View style={[styles.notice, { backgroundColor: colors.warningSurface }]}>
      <AppIcon name="cloud-offline-outline" size={19} color={colors.warning} />
      <AppText variant="caption" color={colors.warning} accessibilityRole="alert" style={styles.grow}>{notice}</AppText>
    </View> : null}
    <SectionHeading title="أحدث الإعلانات" action="الإعلانات المميزة"
      onPress={() => router.push('/market/results?featured=1')} />
  </View>;
});

const HomeServices = memo(function HomeServices() {
  const router = useRouter();
  const { colors, scheme } = useAppTheme();
  const [servicesOpen, setServicesOpen] = useState(false);
  return <View style={styles.section}>
    <View style={styles.section}>
      <SectionHeading title="خدمات سوقك" subtitle="اكتشف خدمات التسوق والتجارة في سوقك"
        action="عرض الكل" onPress={() => setServicesOpen(true)} />
      <FlatList horizontal data={shortcuts} keyExtractor={(item) => item.icon} contentContainerStyle={styles.rail}
        showsHorizontalScrollIndicator={false} renderItem={({ item }) => {
          return <Pressable accessibilityRole="link" accessibilityLabel={item.name}
            onPress={() => router.push(item.href)}
            style={({ pressed }) => [styles.shortcut, { backgroundColor: pressed ? colors.pressed : colors.surface,
              borderColor: scheme === 'light' ? '#edf1f6' : colors.border }]}>
            <View style={[styles.serviceOrb, { backgroundColor: scheme === 'light' ? item.tint : item.ink + '33' }]}>
              <Image source={serviceIcons[item.icon]} style={[styles.serviceArt, { tintColor: item.ink }]} accessible={false} />
            </View>
            <AppText variant="label" numberOfLines={2} style={styles.serviceLabel}>{item.name}</AppText>
          </Pressable>;
        }} />
    </View>
    {servicesOpen && <AppModal open title="خدمات سوقك" onClose={() => setServicesOpen(false)}>
      {shortcuts.map((item) => <Pressable key={item.icon} accessibilityRole="link" style={styles.serviceOption}
        onPress={() => { setServicesOpen(false); router.push(item.href); }}>
        <AppText color={colors.selected}>{item.name}</AppText>
      </Pressable>)}
    </AppModal>}
  </View>;
});

function Skeleton({ count = 2 }: { count?: number }) {
  const { colors } = useAppTheme();
  return <View style={styles.skeleton} accessibilityLabel="جارٍ التحميل">
    {Array.from({ length: count }, (_, index) =>
      <View key={index} style={[styles.placeholder, { backgroundColor: colors.skeleton }]} />)}
  </View>;
}

const DiscoveryShelf = memo(function DiscoveryShelf({ section, visible = true }: { section: 'stores' | 'auctions'; visible?: boolean }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { verified, auctions, online } = useMarketplaceSections(useScreenFocused(), section);
  if (section === 'auctions') {
    return <EndingAuctions query={auctions} online={online} visible={visible} />;
  }
  return <VerifiedShelf query={verified} online={online} onPress={() => router.push('/market/stores')} colors={colors} />;
});

function VerifiedShelf({ query, online, onPress, colors }: {
  query: ReturnType<typeof useMarketplaceSections>['verified']; online: boolean | null; onPress: () => void;
  colors: ReturnType<typeof useAppTheme>['colors'];
}) {
  const deadline = query.dataUpdatedAt + freshness;
  const fresh = Date.now() < deadline;
  useDeadline(fresh ? deadline : undefined);
  const stores = online !== false && !query.isError && fresh ? query.data?.items.slice(0, 6) ?? [] : [];
  if (!stores.length && !query.isPending && online !== false && !query.isError) return null;
  return <View style={styles.section}>
    <SectionHeading title="المتاجر الموثقة" action="عرض الكل" onPress={onPress} />
    {stores.length ? <FlatList horizontal data={stores} keyExtractor={(item) => item.id}
      showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
      renderItem={({ item }) => <StoreCard store={item} verified compact />} /> : query.isPending && online !== false ? <Skeleton /> :
        <DiscoveryUnavailable message="تعذّر تأكيد المتاجر الموثقة." online={online}
          refreshing={query.isFetching} retry={() => void query.refetch()} />}
  </View>;
}

function EndingAuctions({ query, online, visible }: {
  query: ReturnType<typeof useMarketplaceSections>['auctions']; online: boolean | null; visible: boolean;
}) {
  countRender('auctionShelf');
  const router = useRouter();
  const { colors } = useAppTheme();
  const now = useClock(1000, visible && Boolean(query.data?.some(({ endAt }) => endAt > Date.now())));
  if (query.isError || online === false) return <View style={styles.section}>
    <SectionHeading title="المزادات" action="عرض الكل" onPress={() => router.push('/market/auctions')} />
    <DiscoveryUnavailable message="تعذّر تحديث المزادات." online={online}
      refreshing={query.isFetching} retry={() => void query.refetch()} />
  </View>;
  const ending = now - query.dataUpdatedAt <= freshness ? (query.data ?? []).filter(
    (auction) => auction.status === 'live' && auction.endAt > now && auction.endAt - now < 86_400_000,
  ).slice(0, 4) : [];
  if (!ending.length) return null;
  return <View style={styles.auctions}>
    <Gradient source={homeGradients.auction} />
    <View style={styles.horizontal}>
      <AppIcon name="time-outline" color="#fff" size={21} />
      <View style={styles.grow}>
        <AppText variant="caption" color="#fef3c7">فرصتك قبل انتهاء المزاد</AppText>
        <AppText variant="label" color="#fff">مزادات تنتهي خلال 24 ساعة</AppText>
      </View>
      <Pressable accessibilityRole="link" onPress={() => router.push('/market/auctions')} style={styles.auctionAction}>
        <AppText variant="caption" color="#b91c1c">تصفح كل المزادات</AppText>
        <AppIcon name="arrow-back" size={13} color="#b91c1c" />
      </Pressable>
    </View>
    {ending.map((item) => <AuctionCard key={item.id} auction={item} now={now} inShelf />)}
  </View>;
}

function DiscoveryUnavailable({ message, online, refreshing, retry }: {
  message: string; online: boolean | null; refreshing: boolean; retry: () => void;
}) {
  const { colors } = useAppTheme();
  return <View style={styles.horizontal}>
    <AppText variant="caption" color={colors.muted} style={styles.grow} accessibilityRole="alert">
      {online === false ? 'اتصل بالإنترنت لتحديث هذا القسم.' : message}
    </AppText>
    {online !== false && <Pressable accessibilityRole="button" accessibilityState={{ disabled: refreshing, busy: refreshing }}
      disabled={refreshing} style={styles.inlineAction} onPress={retry}>
      {refreshing ? <ActivityIndicator color={colors.primary} /> : <AppText variant="label" color={colors.selected}>إعادة المحاولة</AppText>}
    </Pressable>}
  </View>;
}

const homeShelves = ['auctions', 'stores', 'services', 'carousel', 'trust'] as const;
const discoveryRows = homeShelves.map((shelf) => ({ key: 'home:' + shelf, shelf }));
const firstPaidIndex = 4;
type Row = { key: string; ad: Ad } | { key: string; position: CampaignPosition }
  | { key: string; promo: 'referral' | 'secure' } | { key: string; searchGuide: true }
  | { key: string; feedHeading: 'featured' | 'continued' }
  | (typeof discoveryRows)[number];
type FeedRow = Row | { key: string; pair: Ad[] };
const rowKey = (item: FeedRow) => item.key;

function FeaturedHomeListings({ items, fresh }: { items: Ad[]; fresh: boolean }) {
  const router = useRouter();
  return <View style={styles.header}>
    <SectionHeading title="الإعلانات المميزة" action="عرض الكل" onPress={() => router.push('/market/results?featured=1')} />
    {items.map((ad) => <AdCard key={ad.id} ad={ad} horizontal fresh={fresh} />)}
  </View>;
}

export function MarketplaceFeed({ home = false, tab = false, category, search, featured, filters, smart, heading, onCorrection, searchGuide, gallery = false }: {
  home?: boolean; category?: string; search?: string; featured?: boolean; heading?: ReactNode;
  searchGuide?: ReactNode; filters?: Record<string, string>; smart?: boolean; onCorrection?: (value: string) => void;
  gallery?: boolean; tab?: boolean;
}) {
  countRender('feed');
  const { colors, scheme } = useAppTheme();
  const [promoVisibility, setPromoVisibility] = useState('');
  const target = { categoryId: category, cityId: filters?.cityId, governorateId: filters?.governorateId };
  const campaigns = useAdministrativeCampaigns(home ? 'home.feed' : category ? 'category.feed' : 'search.feed', home || !!category || !!search || !!smart, target);
  const [firstCampaign, secondCampaign] = campaigns.campaigns;
  const viewability = useRef({ itemVisiblePercentThreshold: 50 });
  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: FeedRow }[] }) => {
    setPromoVisibility(viewableItems.filter(({ item }) => 'promo' in item || 'shelf' in item).map(({ item }) => item.key).join(' '));
  });
  const feed = useAdsFeed({ category, search, featured, filters, smart }, home);
  const homeFeatured = useAdsFeed({ featured: true }, false, home);
  const pages = feed.data?.pages;
  const correction = smart && pages?.[0]?.spellingSuggestion;
  const hasAds = Boolean(pages?.[0]?.items.length);
  useEffect(() => {
    if (!localPerformance || !home) return;
    const frame = requestAnimationFrame(() => {
      markPerformance('home');
      if (hasAds) markPerformance('ads-ready');
    });
    return () => cancelAnimationFrame(frame);
  }, [home, hasAds]);
  const now = Date.now();
  const featuredFresh = homeFeatured.online !== false && homeFeatured.confirmedAt + freshness > now;
  const featuredExpiredThrough = homeFeatured.items.reduce((latest, ad) => ad.expiresAt && ad.expiresAt <= now
    ? Math.max(latest, ad.expiresAt) : latest, 0);
  const featuredItems = useMemo(() => featuredFresh
    ? homeFeatured.items.filter((ad) => !ad.expiresAt || ad.expiresAt > featuredExpiredThrough).slice(0, 3) : [],
  [featuredFresh, homeFeatured.items, featuredExpiredThrough]);
  useDeadline(featuredFresh ? featuredItems.reduce((end, ad) => Math.min(end, ad.expiresAt ?? Infinity),
    homeFeatured.confirmedAt + freshness) : undefined);
  const deadlines = useMemo(() => [
    feed.confirmedAt + freshness,
    ...(pages?.map((page) => page.receivedAt + freshness) ?? []),
    ...feed.items.flatMap(({ expiresAt, sponsoredUntil }) => [expiresAt ?? 0, sponsoredUntil ?? 0]),
  ], [feed.confirmedAt, pages, feed.items]);
  useDeadline(deadlines.reduce<number | undefined>((next, time) =>
    time > now && (next === undefined || time < next) ? time : next, undefined));
  const fresh = feed.online !== false && !feed.isRefetchError && !feed.refreshFailed &&
    feed.confirmedAt > 0 && now - feed.confirmedAt < freshness;
  const notice = feed.online === false ? 'لا يوجد اتصال. الأسعار والتوفر غير مؤكّدين.'
    : (feed.isError && !feed.isFetchNextPageError) || feed.refreshFailed ? 'تعذّر تحديث السوق. الأسعار والتوفر غير مؤكّدين.' : undefined;
  const expiredPageThrough = pages?.reduce((latest, page) => page.receivedAt + freshness <= now
    ? Math.max(latest, page.receivedAt) : latest, -1) ?? -1;
  const freshIds = useMemo(() => new Set(fresh ? pages
    ?.filter((page) => page.receivedAt > expiredPageThrough)
    .flatMap((page) => page.items.map(({ id }) => id)) : []), [pages, fresh, expiredPageThrough]);
  const endedSponsorshipThrough = feed.items.reduce((latest, ad) => ad.sponsoredUntil && ad.sponsoredUntil <= now
    ? Math.max(latest, ad.sponsoredUntil) : latest, 0);
  const expiration = feed.items.reduce((previous, ad) => ad.expiresAt && ad.expiresAt <= now
    ? Math.max(previous, ad.expiresAt) : previous, 0);
  const rows = useMemo(() => {
    const result: Row[] = [];
    const visible = feed.items.filter((item) => !item.expiresAt || item.expiresAt > expiration);
    const previewIds = new Set(featuredItems.map(({ id }) => id));
    const discoveryIndex = Math.min(firstPaidIndex + 1, visible.length);
    const discovery: Row[] = [
      ...(featuredItems.length ? [{ key: 'home:featured', feedHeading: 'featured' as const }] : []),
      ...discoveryRows,
    ];
    visible.forEach((ad, index) => {
      if (home && index === discoveryIndex) {
        result.push(...discovery);
        if (visible.slice(index).some((item) => !previewIds.has(item.id))) {
          result.push({ key: 'home:continued', feedHeading: 'continued' });
        }
      }
      if (index === firstPaidIndex && (home || category)) result.push({ key: 'sponsored:first', position: home ? 'home' : 'category' });
      if (index === 8 && !home && searchGuide) result.push({ key: 'search:guide', searchGuide: true });
      if (index === 10 && (firstCampaign || home && localPerformance)) result.push({ key: 'promo:referral', promo: 'referral' });
      if (index === 12 && home) result.push({ key: 'sponsored:between', position: 'between_ads' });
      if (index === 20 && (secondCampaign || home && localPerformance)) result.push({ key: 'promo:secure', promo: 'secure' });
      if (!previewIds.has(ad.id) || (ad.sponsoredUntil !== null && ad.sponsoredUntil > endedSponsorshipThrough)) result.push({ key: ad.id, ad });
    });
    if (home && visible.length === discoveryIndex && (!feed.isPending || feed.online === false)) {
      result.push(...discovery);
    }
    return result;
  }, [category, expiration, feed.items, feed.isPending, feed.online, home, firstCampaign, secondCampaign, searchGuide, featuredItems, endedSponsorshipThrough]);
  const displayRows = useMemo(() => gallery
    ? galleryRows<Ad, Exclude<Row, { ad: Ad }>>(rows) : rows, [gallery, rows]);
  const renderRow: ListRenderItem<FeedRow> = useCallback(({ item }) => {
    countRender('row');
    if ('pair' in item) return <View style={styles.galleryRow}>
      {item.pair.map((ad) => <View key={ad.id} style={styles.galleryColumn}>
        <AdCard ad={ad} gallery fresh={freshIds.has(ad.id)}
          sponsored={ad.sponsoredUntil !== null && ad.sponsoredUntil > endedSponsorshipThrough} />
      </View>)}
      {item.pair.length === 1 && <View style={styles.galleryColumn} />}
    </View>;
    if ('shelf' in item) {
      const visible = promoVisibility.split(' ').includes(item.key);
      return <View style={styles.cell}>
        {item.shelf === 'carousel' ? <ServiceCarousel visible={visible} /> :
          item.shelf === 'trust' ? <HomeTrustCards visible={visible} /> :
          item.shelf === 'services' ? <HomeServices /> :
          <DiscoveryShelf section={item.shelf} visible={visible} />}
      </View>;
    }
    if ('feedHeading' in item) return item.feedHeading === 'featured' ? <FeaturedHomeListings items={featuredItems} fresh={featuredFresh} />
      : <SectionHeading title="المزيد من أحدث الإعلانات" />;
    return <View style={styles.cell}>
      {'ad' in item ? <AdCard ad={item.ad} horizontal fresh={freshIds.has(item.ad.id)}
        sponsored={item.ad.sponsoredUntil !== null && item.ad.sponsoredUntil > endedSponsorshipThrough} /> :
        'searchGuide' in item ? searchGuide :
        'promo' in item ? <InFeedPromotion kind={item.promo} campaign={item.promo === 'referral' ? firstCampaign : secondCampaign}
          visible={promoVisibility.split(' ').includes(item.key)} event={campaigns.event} /> : <SponsoredSlot position={item.position} />}
    </View>;
  }, [freshIds, endedSponsorshipThrough, firstCampaign, secondCampaign, promoVisibility, campaigns.event, searchGuide, featuredItems, featuredFresh]);
  const next = () => {
    if (feed.hasNextPage && !feed.isFetching && !feed.refreshing && !feed.isFetchNextPageError &&
        feed.online !== false) void feed.fetchNextPage();
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: home
    ? (scheme === 'light' ? '#f4f7fb' : '#0f172a') : colors.background }]}
    edges={home || tab ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}>
    {home && <MarketNav />}
    <FlatList testID="market-feed" data={displayRows} keyExtractor={rowKey} renderItem={renderRow}
      style={styles.screen} contentContainerStyle={styles.content}
      initialNumToRender={4} maxToRenderPerBatch={4} windowSize={5}
      onViewableItemsChanged={onViewable.current} viewabilityConfig={viewability.current}
      onEndReachedThreshold={0.35} onEndReached={next}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={feed.refreshing || feed.isRefetching && !feed.isFetchingNextPage}
        onRefresh={() => void feed.refresh()} tintColor={colors.primary} colors={[colors.primary]} />}
      ListHeaderComponent={home ? <HomeHeader notice={notice} /> : <View style={styles.header}>
        {heading}{notice && <AppText accessibilityRole="alert" color={colors.warning}>{notice}</AppText>}
        <AdministrativePlacement placement="global.notice" target={target} />
        {!!category && <AdministrativePlacement placement={filters?.subCategoryId ? 'category.subcategory' : 'category.top'} target={target} />}
        {!!(category || search || smart) && <AdministrativePlacement placement={category ? 'popup.category' : 'popup.search'} target={target} modal />}
        {correction && correction !== search && onCorrection &&
          <AppButton label={`هل تقصد «${correction}»؟`} tone="secondary" onPress={() => onCorrection(correction)} />}
      </View>}
      ListFooterComponent={<View style={styles.footer}>
        {feed.isFetchingNextPage ? <ActivityIndicator accessibilityLabel="تحميل مزيد من الإعلانات" color={colors.primary} /> : null}
        {!feed.items.length && feed.isPending && feed.online !== false ? <Skeleton /> : null}
        {!feed.items.length && !feed.isPending && !feed.isError ? <AppText color={colors.muted}>لا توجد إعلانات مطابقة الآن.</AppText> : null}
        {!feed.items.length && (feed.isError || feed.online === false) ?
          <AppText accessibilityRole="alert" color={colors.muted}>الإعلانات غير متاحة حاليًا. أعد المحاولة عند عودة الاتصال.</AppText> : null}
        {feed.isFetchNextPageError && <AppText accessibilityRole="alert" color={colors.muted}>تعذّر تحميل المزيد من الإعلانات.</AppText>}
        {feed.isError || feed.refreshFailed || feed.isFetchNextPageError ?
          <Pressable accessibilityRole="button" style={styles.inlineAction} onPress={() => {
            if (feed.isFetchNextPageError) void feed.fetchNextPage(); else void feed.refresh();
          }}><AppText variant="label" color={colors.selected}>إعادة المحاولة</AppText></Pressable> : null}
      </View>} />
  </SafeAreaView>;
}

export function HomeScreen() { return <MarketplaceFeed home />; }

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 },
  header: { gap: 20, marginBottom: 12 },
  homeHeader: { gap: 12, marginBottom: 8 },
  nav: { gap: 9, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 13, backgroundColor: '#0a1a40' },
  navTop: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  brand: { backgroundColor: '#e3e9f5', borderRadius: 16, paddingHorizontal: 9, minHeight: 44, flexDirection: 'row',
    gap: 4, alignItems: 'center', borderColor: '#f1f5f9', borderWidth: 1 },
  logo: { width: 28, height: 28, borderRadius: 9 },
  search: { backgroundColor: '#f5f8ff', borderRadius: 14, flexDirection: 'row',
    alignItems: 'center', paddingHorizontal: 12, minHeight: 48, gap: 8 },
  darkSearch: { backgroundColor: '#213a62' },
  searchPressed: { opacity: 0.8 },
  menu: { width: 44, height: 44, backgroundColor: '#213455', borderWidth: 1, borderColor: '#405374',
    borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  notifications: { alignItems: 'center', justifyContent: 'center', width: 48, height: 48 },
  grow: { flex: 1, minWidth: 0 },
  horizontal: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rail: { gap: 8, paddingVertical: 2 },
  inlineAction: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 3 },
  category: { width: 86, minHeight: 94, alignItems: 'center', gap: 3, paddingHorizontal: 2 },
  categoryOrb: { width: 49, height: 49, borderRadius: 25, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  categoryArt: { width: 39, height: 39 },
  categoryLabel: { textAlign: 'center', fontSize: 12, lineHeight: 17, minHeight: 34 },
  count: { textAlign: 'center', borderWidth: 1, borderRadius: 50, paddingHorizontal: 6, fontSize: 10, lineHeight: 17 },
  pressed: { opacity: 0.72 },
  shortcut: { width: 88, minHeight: 84, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    gap: 4, padding: 4, elevation: 1 },
  serviceOrb: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  serviceArt: { width: 25, height: 25 },
  serviceLabel: { textAlign: 'center', fontSize: 11, lineHeight: 16 },
  serviceOption: { minHeight: 42, justifyContent: 'center' },
  auctions: { overflow: 'hidden', padding: 9, gap: 4, borderRadius: 18, backgroundColor: '#be123c' },
  auctionAction: { minHeight: 37, paddingHorizontal: 7, borderRadius: 11, alignItems: 'center',
    flexDirection: 'row', gap: 3, backgroundColor: '#fff' },
  notice: { padding: 9, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  skeleton: { flexDirection: 'row', gap: 8 },
  placeholder: { flex: 1, height: 86, borderRadius: 16 },
  section: { gap: 6 },
  cell: { marginBottom: 6 },
  galleryRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  galleryColumn: { flex: 1, minWidth: 0 },
  footer: { alignItems: 'center', gap: 8, paddingVertical: 8 },
});
