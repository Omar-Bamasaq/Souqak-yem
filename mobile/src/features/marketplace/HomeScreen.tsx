import { useScreenFocused } from '../../navigation/focus';
import { useRouter } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/AppHeader';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { usePublicCategories } from '../../data/public-queries';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import type { Ad, CampaignPosition } from '../../api/marketplace';
import { AdCard, AuctionCard, StoreCard } from './Cards';
import { SponsoredSlot } from './SponsoredSlot';
import { freshness, useAdsFeed, useClock, useMarketplaceSections } from './queries';
import { serviceBanners } from './service-content';

const shortcuts = [
  { name: 'متاجر', icon: 'storefront-outline', href: '/market/stores' },
  { name: 'أسر منتجة', icon: 'home-outline' },
  { name: 'الخدمات الرقمية', icon: 'card-outline' },
  { name: 'تسعيرة', icon: 'pricetag-outline' },
  { name: 'مزادات', icon: 'hammer-outline', href: '/market/auctions' },
  { name: 'حجوزات', icon: 'calendar-outline' },
] as const;

const categoryIcons: { match: RegExp; icon: IconName }[] = [
  { match: /إلكترون|هاتف|جوال|أجهزة|حاسوب/i, icon: 'phone-portrait-outline' },
  { match: /سيار|مركب|نقل/i, icon: 'car-sport-outline' },
  { match: /أثاث|منزل|مفروش/i, icon: 'bed-outline' },
  { match: /عقار|أراض/i, icon: 'home-outline' },
  { match: /أزياء|ملابس/i, icon: 'shirt-outline' },
];

function SectionHeading({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.horizontal}>
      <AppText variant="subtitle" accessibilityRole="header" style={styles.grow}>{title}</AppText>
      {action && onPress && <Pressable accessibilityRole="link" onPress={onPress} style={styles.inlineAction}>
        <AppText variant="caption" color={colors.selected}>{action}</AppText>
        <AppIcon name="chevron-back" size={14} color={colors.selected} />
      </Pressable>}
    </View>
  );
}

function HomeHeader({ notice }: { notice?: string }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const categories = usePublicCategories(useScreenFocused());
  return (
    <View style={styles.header}>
      <AppHeader />
      <Pressable accessibilityRole="link" accessibilityLabel="ابحث في سوقك" testID="market-search"
        onPress={() => router.navigate('/search')} style={({ pressed }) => [styles.search,
          { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
        <AppIcon name="search-outline" color={colors.selected} />
        <AppText color={colors.muted} style={styles.grow}>عن ماذا تبحث؟</AppText>
        <AppIcon name="chevron-back" size={16} color={colors.muted} />
      </Pressable>
      <FlatList horizontal data={serviceBanners} keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}
        renderItem={({ item }) => <View style={[styles.hero, { backgroundColor: item.color }]}>
          <AppText variant="subtitle" color="#fff" accessibilityRole="header">{item.title}</AppText>
          <AppText variant="caption" color="#fff">{item.description}</AppText>
        </View>} />
      <DiscoveryShelf section="auctions" />
      <View style={styles.section}>
        <SectionHeading title="أقسام السوق" action="عرض الكل" onPress={() => router.push('/market/categories')} />
        {categories.data?.length ? (
          <FlatList horizontal data={categories.data} keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/market/results',
                params: { category: item.id, title: item.name } })} style={({ pressed }) => [styles.category,
                  { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
                <View style={[styles.categoryIcon, { backgroundColor: colors.tint }]}>
                  <AppIcon name={categoryIcons.find(({ match }) => match.test(item.name))?.icon ?? 'grid-outline'}
                    color={colors.selected} size={21} />
                </View>
                <AppText variant="caption" numberOfLines={2} style={styles.center}>{item.name}</AppText>
              </Pressable>
            )} />
        ) : categories.isPending ? <Skeleton count={3} /> :
          <AppText variant="caption" color={colors.muted}>تعذّر تحميل الأقسام الآن.</AppText>}
      </View>
      <SectionHeading title="خدمات سوقك" />
      <FlatList horizontal data={shortcuts} keyExtractor={(item) => item.name}
        showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}
        renderItem={({ item }) => {
          const href = 'href' in item ? item.href : undefined;
          return <Pressable disabled={!href} accessibilityRole={href ? 'link' : undefined}
            accessibilityLabel={href ? item.name : `${item.name}، غير متاحة في هذا الإصدار`}
            onPress={() => { if (href) router.push(href); }}
            style={({ pressed }) => [styles.category, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
            <View style={[styles.categoryIcon, { backgroundColor: colors.tint }]}>
              <AppIcon name={item.icon} color={colors.selected} />
            </View>
            <AppText variant="caption" style={styles.center}>{item.name}</AppText>
            {!href && <AppText variant="caption" color={colors.muted}>قريبًا</AppText>}
          </Pressable>;
        }} />
      <DiscoveryShelf section="stores" />
      <SectionHeading title="إعلانات السوق" action="المميزة أولًا" onPress={() => router.push('/market/results?featured=1')} />
      {notice ? <View style={[styles.notice, { backgroundColor: colors.warningSurface }]}>
        <AppIcon name="cloud-offline-outline" size={19} color={colors.warning} />
        <AppText variant="caption" color={colors.warning} accessibilityRole="alert" style={styles.grow}>{notice}</AppText>
      </View> : null}
    </View>
  );
}

function Skeleton({ count = 2 }: { count?: number }) {
  const { colors } = useAppTheme();
  return <View style={styles.row} accessibilityLabel="جارٍ التحميل">
    {Array.from({ length: count }, (_, index) =>
      <View key={index} style={[styles.placeholder, { backgroundColor: colors.skeleton }]} />)}
  </View>;
}

function DiscoveryShelf({ section }: { section: 'stores' | 'auctions' }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const focused = useScreenFocused();
  const now = useClock(1000);
  const { verified, auctions, online } = useMarketplaceSections(focused);
  const stores = online !== false && !verified.isError && now - verified.dataUpdatedAt <= freshness
    ? verified.data?.items.slice(0, 6) ?? [] : [];
  const ending = online !== false && !auctions.isError && now - auctions.dataUpdatedAt <= freshness
    ? (auctions.data ?? []).filter((auction) => auction.status === 'live' && auction.endAt > now &&
      auction.endAt - now < 86_400_000).slice(0, 2) : [];
  return (
    <View style={styles.shelf}>
      {section === 'stores' && <View style={styles.section}>
        <SectionHeading title="المتاجر الموثّقة" action="كل المتاجر" onPress={() => router.push('/market/stores')} />
        {stores.length ? <FlatList horizontal data={stores} keyExtractor={(item) => item.id}
          showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}
          renderItem={({ item }) => <StoreCard store={item} verified />} />
          : verified.isPending && online !== false ? <Skeleton /> :
            <AppText variant="caption" color={colors.muted}>{verified.isError || online === false
              ? 'تعذّر تأكيد المتاجر الموثّقة. حاول عند عودة الاتصال.' : 'لا توجد متاجر موثّقة متاحة الآن.'}</AppText>}
      </View>}
      {section === 'auctions' && <View style={styles.section}>
        <SectionHeading title="مزادات تقترب من الانتهاء" action="المزادات" onPress={() => router.push('/market/auctions')} />
        {ending.length ? ending.map((item) => <AuctionCard key={item.id} auction={item} now={now} />)
          : auctions.isPending && online !== false ? <Skeleton /> :
            <AppText variant="caption" color={colors.muted}>{auctions.isError || online === false
              ? 'تعذّر تحديث المزادات.' : 'لا توجد مزادات تنتهي خلال 24 ساعة.'}</AppText>}
      </View>}
    </View>
  );
}

type Row = { key: string; items: Ad[] } | { key: string; position: CampaignPosition };

export function MarketplaceFeed({ home = false, category, search, featured, heading }: {
  home?: boolean; category?: string; search?: string; featured?: boolean; heading?: ReactNode;
}) {
  const { colors } = useAppTheme();
  const { fontScale, width } = useWindowDimensions();
  const now = useClock(5000);
  const feed = useAdsFeed({ category, search, featured }, home);
  const fresh = feed.online !== false && !feed.isRefetchError && !feed.refreshFailed &&
    feed.confirmedAt > 0 && now - feed.confirmedAt <= freshness;
  const notice = feed.online === false ? 'لا يوجد اتصال. الأسعار والتوفر غير مؤكّدين.'
    : feed.isError || feed.refreshFailed ? 'تعذّر تحديث السوق. الأسعار والتوفر غير مؤكّدين.' : undefined;
  const columns = width < 330 || fontScale > 1.4 ? 1 : 2;
  const freshIds = new Set(fresh ? feed.data?.pages
    .filter((page) => now - page.receivedAt <= freshness)
    .flatMap((page) => page.items.map(({ id }) => id)) : []);
  const rows = useMemo(() => {
    const result: Row[] = [];
    const visible = feed.items.filter((item) => !item.expiresAt || item.expiresAt > now);
    for (let index = 0; index < visible.length; index += columns) {
      if (index === 4 && (home || category)) result.push({ key: 'sponsored:first', position: home ? 'home' : 'category' });
      if (index === 12 && home) result.push({ key: 'sponsored:between', position: 'between_ads' });
      result.push({ key: visible[index].id, items: visible.slice(index, index + columns) });
    }
    return result;
  }, [category, columns, feed.items, home, now]);
  const next = () => {
    if (feed.hasNextPage && !feed.isFetching && !feed.refreshing && !feed.isFetchNextPageError &&
        feed.online !== false) void feed.fetchNextPage();
  };
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={home ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}>
      <FlatList testID="market-feed" data={rows} keyExtractor={(row) => row.key}
        style={styles.screen} contentContainerStyle={styles.content}
        initialNumToRender={5} maxToRenderPerBatch={4} windowSize={5}
        onEndReachedThreshold={0.35} onEndReached={next}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={feed.refreshing || feed.isRefetching && !feed.isFetchingNextPage}
          onRefresh={() => void feed.refresh()} tintColor={colors.primary} colors={[colors.primary]} />}
        ListHeaderComponent={home ? <HomeHeader notice={notice} /> : <View style={styles.header}>
          {heading}{notice && <AppText accessibilityRole="alert" color={colors.warning}>{notice}</AppText>}
        </View>}
        renderItem={({ item }) => <View style={styles.cell}>
          {'items' in item ? <View style={styles.row}>{item.items.map((ad) => <AdCard key={ad.id} ad={ad}
            fresh={freshIds.has(ad.id)} sponsored={ad.sponsoredUntil !== null && ad.sponsoredUntil > now} />)}
            {item.items.length < columns && <View style={styles.grow} />}</View>
            : <SponsoredSlot position={item.position} />}
        </View>}
        ListFooterComponent={<View style={styles.footer}>
          {feed.isFetchingNextPage ? <ActivityIndicator accessibilityLabel="تحميل مزيد من الإعلانات" color={colors.primary} /> : null}
          {!feed.items.length && feed.isPending && feed.online !== false ? <Skeleton /> : null}
          {!feed.items.length && !feed.isPending && !feed.isError ? <AppText color={colors.muted}>لا توجد إعلانات مطابقة الآن.</AppText> : null}
          {!feed.items.length && (feed.isError || feed.online === false) ?
            <AppText accessibilityRole="alert" color={colors.muted}>الإعلانات غير متاحة حاليًا. أعد المحاولة عند عودة الاتصال.</AppText> : null}
          {feed.isError || feed.refreshFailed ?
            <Pressable accessibilityRole="button" style={styles.inlineAction} onPress={() => {
              if (feed.isFetchNextPageError) void feed.fetchNextPage(); else void feed.refresh();
            }}><AppText variant="label" color={colors.selected}>إعادة المحاولة</AppText></Pressable> : null}
        </View>}
      />
    </SafeAreaView>
  );
}

export function HomeScreen() { return <MarketplaceFeed home />; }

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl },
  header: { gap: space.md, marginBottom: space.md },
  hero: { width: 272, borderRadius: radius.card, padding: space.md, gap: space.sm, overflow: 'hidden' },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md,
    minHeight: size.touch, borderRadius: radius.control, borderWidth: 1 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'stretch' },
  center: { textAlign: 'center' },
  horizontal: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  horizontalList: { gap: space.sm },
  inlineAction: { minHeight: size.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  category: { width: 88, minHeight: 86, alignItems: 'center', justifyContent: 'center', gap: space.xs,
    borderWidth: 1, borderRadius: radius.card, padding: space.xs },
  categoryIcon: { height: 35, width: 35, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  notice: { padding: space.sm, borderRadius: radius.control, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  placeholder: { flex: 1, height: 86, borderRadius: radius.card },
  section: { gap: space.xs },
  shelf: { gap: space.md, paddingVertical: space.sm },
  cell: { marginBottom: space.sm },
  footer: { alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
});
