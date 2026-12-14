import { memo, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../api/api';
import type { Ad, Auction, Store } from '../../api/marketplace';
import { AppIcon } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { auctionTime, marketMoney, publicImage } from './presentation';

export const MarketImage = memo(function MarketImage({ image = '', full = false }: { image?: string; full?: boolean }) {
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(0);
  const original = publicImage(api.origin, image, 'full');
  const preferred = publicImage(api.origin, image, full ? 'full' : 'thumb');
  useEffect(() => { setFailed(0); }, [image, full]);
  const uri = failed > 0 ? (failed === 1 && preferred !== original ? original : null) : preferred;
  return (
    <View style={[styles.image, { backgroundColor: colors.tint }]} accessible={false} importantForAccessibility="no">
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover"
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

export const AdCard = memo(function AdCard({ ad, fresh, sponsored = false }: { ad: Ad; fresh: boolean; sponsored?: boolean }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const price = fresh ? (ad.onContact ? 'السعر عند التواصل' : marketMoney(ad.price, ad.currency)) : '';
  const original = fresh && !ad.onContact ? marketMoney(ad.originalPrice, ad.currency) : '';
  const availability = !fresh ? '' : ad.available === false || ad.stock === 0 ? 'غير متوفر'
    : ad.stock !== null && ad.stock > 0 ? `المخزون ${ad.stock}` : '';
  const condition = conditionLabel[ad.condition];
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={[ad.title, price, ad.location].filter(Boolean).join('، ')}
      testID={`market-ad-${ad.id}`}
      onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: ad.id } })}
      style={({ pressed }) => [styles.adCard, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
      <View style={styles.adPhoto}>
        <MarketImage image={ad.images[0]} />
        {fresh && (sponsored || ad.featured || ad.welcome || ad.adType === 'order') &&
          <View style={styles.badge}><Tag label={sponsored ? 'إعلان ممول' : ad.welcome ? 'هدية ترحيبية' : ad.featured ? 'مميز' : 'مطلوب'} /></View>}
      </View>
      <View style={styles.adCopy}>
        {price ? <AppText variant="label" color={colors.selected} numberOfLines={1}>{price}</AppText>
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
      </View>
    </Pressable>
  );
});

export function StoreCard({ store, verified }: { store: Store; verified: boolean }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={verified ? `${store.name}، متجر موثّق` : store.name}
      style={({ pressed }) => [styles.storeCard, { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : colors.surface }]}
      onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: store.slug } })}>
      <View style={styles.storePhoto}><MarketImage image={store.image} /></View>
      <View style={styles.flex}>
        <AppText variant="label" numberOfLines={1}>{store.name}</AppText>
        {verified && <View style={styles.withIcon}>
          <AppIcon name="checkmark-circle" size={15} color={colors.success} />
          <AppText variant="caption" color={colors.success}>متجر موثّق</AppText>
        </View>}
      </View>
    </Pressable>
  );
}

export function AuctionCard({ auction, now }: { auction: Auction; now: number }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={auction.title}
      onPress={() => router.push({ pathname: '/market/auction/[id]', params: { id: auction.id } })}
      style={({ pressed }) => [styles.auction, { borderColor: colors.border, backgroundColor: pressed ? colors.pressed : colors.surface }]}>
      <View style={styles.storePhoto}><MarketImage image={auction.images[0]} /></View>
      <View style={styles.flex}>
        <AppText variant="label" numberOfLines={2}>{auction.title}</AppText>
        <AppText variant="caption" color={colors.muted}>{marketMoney(auction.amount, auction.currency)}</AppText>
      </View>
      <Tag label={auctionTime(auction.endAt, now)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: { flex: 1, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  adCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  adPhoto: { aspectRatio: 1.25 },
  adCopy: { padding: space.sm, gap: space.xs },
  badge: { position: 'absolute', top: 8, start: 8 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.round },
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
  strike: { textDecorationLine: 'line-through' },
  storeCard: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm,
    width: 190, minHeight: 76, borderWidth: 1, borderRadius: radius.card },
  storePhoto: { width: 48, height: 48, borderRadius: radius.control, overflow: 'hidden' },
  auction: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm,
    borderWidth: 1, borderRadius: radius.card },
});
