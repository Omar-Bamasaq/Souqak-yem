import { memo, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../api/api';
import type { Ad, Auction, Store } from '../../api/marketplace';
import { AppIcon } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { countRender } from '../../performance/local-profile';
import { auctionTime, marketMoney, marketPriceParts, publicImage } from './presentation';

export const MarketImage = memo(function MarketImage({ image = '', full = false, contain = false }: {
  image?: string; full?: boolean; contain?: boolean;
}) {
  countRender('image');
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(0);
  const original = publicImage(api.origin, image, 'full');
  const preferred = publicImage(api.origin, image, full ? 'full' : 'thumb');
  useEffect(() => { setFailed(0); }, [image, full]);
  const uri = failed > 0 ? (failed === 1 && preferred !== original ? original : null) : preferred;
  return (
    <View style={[styles.image, { backgroundColor: contain ? 'transparent' : colors.tint }]} accessible={false} importantForAccessibility="no">
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode={contain ? 'contain' : 'cover'}
        resizeMethod="resize" fadeDuration={0} onError={() => setFailed((count) => count + 1)} />
        : <AppIcon name="image-outline" color={colors.muted} />}
    </View>
  );
});

function Tag({ label, type = 'accent' }: { label: string; type?: 'accent' | 'success' }) {
  const { colors } = useAppTheme();
  return <View style={[styles.tag, { backgroundColor: type === 'success' ? colors.successSurface : colors.warningSurface }]}>
    <AppText variant="caption" color={type === 'success' ? colors.success : colors.warning}>{label}</AppText>
  </View>;
}

const conditionLabel: Record<string, string> = { new: 'جديد', used: 'مستعمل', like_new: 'كالجديد' };

export const AdCard = memo(function AdCard({ ad, fresh, sponsored = false, horizontal = false, horizontalTheme = false, gallery = false }: {
  ad: Ad; fresh: boolean; sponsored?: boolean; horizontal?: boolean; horizontalTheme?: boolean; gallery?: boolean;
}) {
  countRender('ad');
  const router = useRouter();
  const { colors, scheme } = useAppTheme();
  const price = fresh ? (ad.onContact ? 'السعر عند التواصل' : marketMoney(ad.price, ad.currency)) : '';
  const original = fresh && !ad.onContact ? marketMoney(ad.originalPrice, ad.currency) : '';
  const availability = !fresh ? '' : ad.available === false || ad.stock === 0 ? 'غير متوفر'
    : ad.stock !== null && ad.stock > 0 ? `المخزون ${ad.stock}` : '';
  const condition = conditionLabel[ad.condition];
  const shop = ad.sellerStore;
  const amounts = fresh && !ad.onContact && ad.price !== null && ad.currency ? marketPriceParts(ad.price, ad.currency) : null;
  const crossed = amounts && ad.originalPrice !== null && ad.currency ? marketPriceParts(ad.originalPrice, ad.currency).amount : '';
  const blue = horizontalTheme ? colors.text : scheme === 'light' ? '#1d4ed8' : '#93c5fd';
  const green = horizontalTheme ? colors.text : scheme === 'light' ? '#047857' : '#6ee7b7';
  const photo = <View style={horizontal ? styles.horizontalPhoto : styles.adPhoto}>
    <MarketImage image={ad.images[0]} />
    {fresh && (sponsored || ad.featured || ad.welcome || ad.adType === 'order') &&
      <View style={styles.badge}><Tag label={sponsored ? 'إعلان ممول' : ad.welcome ? 'هدية ترحيبية' : ad.featured ? 'مميز' : 'مطلوب'} /></View>}
    {horizontal && fresh && ad.delivery && <View style={styles.delivery} accessibilityLabel="التوصيل متاح">
      <AppIcon name="car-outline" size={15} color="#78350f" />
    </View>}
  </View>;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={[ad.title, price, crossed && original ? `السعر السابق ${original}` : '', ad.location].filter(Boolean).join('، ')}
      testID={`market-ad-${ad.id}`}
      onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: ad.id } })}
      style={({ pressed }) => [styles.adCard, horizontal && styles.horizontalCard,
        { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: scheme === 'light' && horizontal ? '#edf1f6' : colors.border }]}>
      {!horizontal && photo}
      {horizontal ? <View style={[styles.adCopy, styles.flex]}>
        <View style={styles.titleAndPrice}>
          <AppText variant="label" color={green} style={styles.flex} numberOfLines={2}>{ad.title}</AppText>
          {amounts ? <View style={styles.amountGroup}>
            <AppText variant="label" color={blue} style={styles.amount} numberOfLines={1}
              adjustsFontSizeToFit minimumFontScale={0.75}>{amounts.amount}</AppText>
            <AppText variant="caption" color={colors.muted} style={styles.currency}>{amounts.currency}</AppText>
            {crossed ? <AppText variant="caption" color={colors.muted} style={styles.strike}>{crossed}</AppText> : null}
          </View> : <AppText variant="caption" color={colors.muted} style={styles.contactPrice}>
            {price || (fresh ? 'السعر غير منشور' : 'السعر غير مؤكد')}
          </AppText>}
        </View>
        {fresh && ((shop && ad.available !== null) || (!shop && condition) || availability) ?
          <View style={[styles.tag, { backgroundColor: shop ? colors.successSurface : colors.tint }]}>
            <AppText variant="caption" color={shop ? green : blue} numberOfLines={1} style={styles.micro}>
              {shop ? (ad.stock !== null && ad.stock > 0 && ad.available !== false
                ? `متوفر · المتبقي: ${ad.stock}` : availability || (ad.available ? 'متوفر' : 'غير متوفر')) : condition || availability}
            </AppText>
          </View> : null}
        {ad.sellerName ? <View style={styles.withIcon}>
          <View style={[styles.avatar, { backgroundColor: colors.tint }]}>
            {ad.sellerImage ? <MarketImage image={ad.sellerImage} /> : <AppText variant="caption" style={styles.micro}>{ad.sellerName[0]}</AppText>}
          </View>
          <AppText variant="caption" color={shop ? green : colors.muted} numberOfLines={1} style={styles.seller}>
            {ad.sellerName}{shop ? ` ${shop}` : ''}
          </AppText>
          {fresh && ad.sellerVerified && <AppIcon name="shield-checkmark" size={13} color={blue} />}
        </View> : null}
        <View style={styles.withIcon}>
          <AppIcon name="location-outline" size={14} color={colors.muted} />
          <AppText variant="caption" color={colors.muted} numberOfLines={1} style={[styles.flex, styles.micro]}>
            {ad.location.replace(' · ', ' * ') || 'الموقع غير محدد'}
          </AppText>
          {fresh && ad.contacts !== null ? <>
            <AppIcon name="chatbubble-ellipses-outline" size={13} color={colors.muted} />
            <AppText variant="caption" color={colors.muted} style={styles.micro}>تواصل {ad.contacts}</AppText>
          </> : null}
        </View>
      </View> :
      <View style={styles.adCopy}>
        {gallery && amounts ? <View style={styles.galleryPrice} accessible accessibilityLabel={price}>
          <AppText variant="subtitle" color={colors.selected} numberOfLines={1}
            adjustsFontSizeToFit minimumFontScale={0.75}>{amounts.amount}</AppText>
          <AppText variant="caption" color={colors.muted}>{amounts.currency}</AppText>
        </View> : price ? <AppText variant="label" color={colors.selected} numberOfLines={gallery ? 2 : 1}>{price}</AppText>
          : <AppText variant="caption" color={colors.muted} numberOfLines={1}>{fresh ? 'السعر غير منشور' : 'تحقق من السعر عند الاتصال'}</AppText>}
        {original ? <AppText variant="caption" style={styles.strike} color={colors.muted} numberOfLines={1}>{original}</AppText> : null}
        <AppText variant="label" numberOfLines={2}>{ad.title}</AppText>
        <View style={styles.withIcon}>
          <AppIcon name="location-outline" size={13} color={colors.muted} />
          <AppText variant="caption" color={colors.muted} style={styles.flex} numberOfLines={1}>{ad.location || 'الموقع غير محدد'}</AppText>
        </View>
        {fresh && (condition || availability || ad.delivery || ad.sellerVerified) ? <AppText variant="caption" color={colors.muted} numberOfLines={2}>
          {[condition, availability, ad.delivery ? 'توصيل' : '', ad.sellerVerified ? 'بائع موثّق' : ''].filter(Boolean).join(' · ')}
        </AppText> : null}
        {gallery && ad.sellerName ? <AppText variant="caption" color={colors.muted} numberOfLines={2}>
          {[ad.sellerName, shop].filter(Boolean).join(' · ')}
        </AppText> : null}
        {gallery && fresh && ad.contacts !== null ? <AppText variant="caption" color={colors.muted}>تواصل {ad.contacts}</AppText> : null}
      </View>}
      {horizontal && photo}
    </Pressable>
  );
});

export const StoreCard = memo(function StoreCard({ store, verified, compact = false, embedded = false }: { store: Store; verified: boolean; compact?: boolean; embedded?: boolean }) {
  const { colors, scheme } = useAppTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={verified ? `${store.name}، متجر موثّق` : store.name}
      style={({ pressed }) => [styles.storeCard, compact && styles.compactStore, embedded && styles.embeddedStore,
        { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : colors.surface }]}
      onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: store.slug } })}>
      <View style={compact ? styles.compactStorePhoto : styles.storePhoto}><MarketImage image={store.image} /></View>
      <View style={styles.flex}>
        <AppText variant="label" numberOfLines={1}>{store.name}</AppText>
        {verified && !compact && <View style={styles.withIcon}>
          <AppIcon name="checkmark-circle" size={15} color={colors.success} />
          <AppText variant="caption" color={colors.success}>متجر موثّق</AppText>
        </View>}
      </View>
      {verified && compact && <AppIcon name="shield-checkmark" size={15} color={scheme === 'light' ? '#2563eb' : '#60a5fa'} />}
    </Pressable>
  );
});

export function AuctionCard({ auction, now, inShelf = false }: { auction: Auction; now: number; inShelf?: boolean }) {
  countRender('auctionCard');
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={auction.title}
      onPress={() => router.push({ pathname: '/market/auction/[id]', params: { id: auction.id } })}
      style={({ pressed }) => [styles.auction, inShelf && styles.auctionShelf,
        { borderColor: inShelf ? '#ffffff38' : colors.border,
          backgroundColor: inShelf ? (pressed ? '#ffffff44' : '#ffffff22') : pressed ? colors.pressed : colors.surface }]}>
      <View style={inShelf ? styles.auctionPhoto : styles.storePhoto}><MarketImage image={auction.images[0]} /></View>
      <View style={styles.flex}>
        <AppText variant="label" color={inShelf ? '#fff' : colors.text} numberOfLines={2}>{auction.title}</AppText>
        <AppText variant="caption" color={inShelf ? '#fef3c7' : colors.muted}>{marketMoney(auction.amount, auction.currency)}</AppText>
        {inShelf && <View style={styles.auctionTimer}>
          <AppText variant="caption" color="#ffe4e6">ينتهي خلال</AppText>
          <AppText variant="label" color="#fff" style={styles.timerDigits}>{auctionTime(auction.endAt, now)}</AppText>
        </View>}
      </View>
      {inShelf ? <AppIcon name="arrow-back" color="#fff" size={15} /> : <Tag label={auctionTime(auction.endAt, now)} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: { flex: 1, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  adCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  adPhoto: { aspectRatio: 1.25 },
  horizontalCard: { flexDirection: 'row', minHeight: 108, borderRadius: 17 },
  horizontalPhoto: { width: '29%', minWidth: 78 },
  adCopy: { padding: space.sm, gap: space.xs },
  galleryPrice: { gap: 1 },
  titleAndPrice: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  amountGroup: { flexShrink: 0, maxWidth: '52%' },
  amount: { fontSize: 16, lineHeight: 23 },
  currency: { fontSize: 10 },
  contactPrice: { maxWidth: '43%' },
  micro: { fontSize: 11, lineHeight: 15 },
  avatar: { width: 18, height: 18, borderRadius: 9, overflow: 'hidden', alignItems: 'stretch', justifyContent: 'center' },
  seller: { flexShrink: 1, fontSize: 11, lineHeight: 15 },
  delivery: { position: 'absolute', start: 5, bottom: 5, borderRadius: 16, width: 25, height: 25,
    backgroundColor: '#fde047', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 8, start: 8 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.round },
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
  strike: { textDecorationLine: 'line-through' },
  storeCard: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm,
    width: 190, minHeight: 76, borderWidth: 1, borderRadius: radius.card },
  embeddedStore: { width: '100%', minHeight: 48, borderWidth: 0, padding: 0 },
  storePhoto: { width: 48, height: 48, borderRadius: radius.control, overflow: 'hidden' },
  compactStore: { width: 151, minHeight: 53, borderRadius: 14, padding: 7 },
  compactStorePhoto: { width: 35, height: 35, borderRadius: 8, overflow: 'hidden' },
  auction: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm,
    borderWidth: 1, borderRadius: radius.card },
  auctionShelf: { padding: 0, paddingEnd: 8, overflow: 'hidden', gap: 9 },
  auctionPhoto: { width: 78, minHeight: 94, alignSelf: 'stretch' },
  auctionTimer: { alignSelf: 'flex-start', paddingHorizontal: 7, marginVertical: 4,
    borderRadius: 9, backgroundColor: '#0f172a44' },
  timerDigits: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
});
