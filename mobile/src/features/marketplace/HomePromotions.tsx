import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/api';
import { AppIcon } from '../../components/AppIcon';
import { AppModal } from '../../components/AppModal';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { useScreenFocused } from '../../navigation/focus';
import { homeGradients, serviceBanners } from './service-content';

const amana = require('../../../assets/marketplace/amana.png');
const tmam = require('../../../assets/marketplace/tmam.png');
const partnerCopy = 'أمانة للوساطة، وتمام باي لخدمات الدفع الإلكتروني';

export function Gradient({ source }: { source: ImageSourcePropType }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Image accessible={false} source={source} resizeMode="stretch" fadeDuration={0} style={styles.gradient} />
  </View>;
}

export const ServiceCarousel = memo(function ServiceCarousel({ visible }: { visible: boolean }) {
  const router = useRouter();
  const focused = useScreenFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [reduceMotion, setReduceMotion] = useState(true);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const banner = serviceBanners[index];
  const total = serviceBanners.length;

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduceMotion(value); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const state = AppState.addEventListener('change', (status) => setActive(status === 'active'));
    return () => { mounted = false; motion.remove(); state.remove(); };
  }, []);
  useEffect(() => {
    if (!active || !focused || !visible || open || reduceMotion) return;
    const timer = setTimeout(() => setIndex((value) => (value + 1) % total), 4500);
    return () => clearTimeout(timer);
  }, [active, focused, index, open, reduceMotion, total, visible]);
  useEffect(() => {
    if (reduceMotion) { opacity.setValue(1); return; }
    opacity.setValue(0.62);
    const transition = Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true, isInteraction: false });
    transition.start();
    return () => transition.stop();
  }, [index, opacity, reduceMotion]);

  return <View style={styles.banner} testID="market-service-carousel">
    <Gradient source={banner.gradient} />
    <Animated.View style={[styles.bannerContent, { opacity }]}>
      <Image source={banner.art} accessible={false} resizeMode="contain" fadeDuration={0} style={styles.art} />
      <AppText variant="label" color="#fff" style={styles.heroTitle}>{banner.title}</AppText>
      <AppText variant="caption" color="#fff" style={styles.heroDescription}>{banner.description}</AppText>
      <View style={styles.bannerActions}>
        <Pressable accessibilityRole="button" onPress={() => {
          if (banner.id === 'auctions') router.push('/market/auctions'); else setOpen(true);
        }} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
          <AppText variant="caption" color="#0f172a" style={styles.actionLabel}>{banner.action}</AppText>
          <AppIcon name="arrow-back" size={13} color="#0f172a" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="السابق" style={styles.arrow}
          onPress={() => setIndex((index + total - 1) % total)}><AppIcon name="chevron-back" size={14} color="#fff" /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="التالي" style={styles.arrow}
          onPress={() => setIndex((index + 1) % total)}><AppIcon name="chevron-forward" size={14} color="#fff" /></Pressable>
      </View>
    </Animated.View>
    <View style={styles.dots}>
      {serviceBanners.map((item, i) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title}
        accessibilityState={{ selected: i === index }} style={styles.dotTouch} onPress={() => setIndex(i)}>
        <View style={[styles.dot, i === index && styles.dotActive]} />
      </Pressable>)}
    </View>
    {open && <AppModal open title={banner.detailHeading} onClose={() => setOpen(false)}>
      {banner.details.map((line) => <AppText key={line}>{line}</AppText>)}
      <AppText variant="caption">إجراءات هذه الخدمة غير متاحة في هذا الإصدار من التطبيق.</AppText>
    </AppModal>}
  </View>;
});

export const HomeTrustCards = memo(function HomeTrustCards() {
  const { colors, scheme } = useAppTheme();
  const focused = useScreenFocused();
  const [details, setDetails] = useState<'rating' | 'partners'>();
  const rating = useQuery({ queryKey: ['public', api.origin, 'marketplace', 'platform-rating'],
    queryFn: ({ signal }) => api.platformRating(signal), staleTime: 90_000, enabled: focused });
  const average = rating.data?.average ?? 0;
  const display = rating.data?.count ? average.toFixed(1) : '—';
  const title = details === 'rating' ? 'تقييم منصة سوقك' : 'تعرّف على شركائنا';
  const blue = scheme === 'light' ? '#2563eb' : '#60a5fa';
  return <View style={styles.trustCards}>
    <Pressable accessibilityRole="button" accessibilityLabel={`تقييم منصة سوقك، ${display}`} testID="market-rating"
      onPress={() => setDetails('rating')} style={({ pressed }) => [styles.trust, styles.rating,
        { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
      <View style={styles.stars}>{[1, 2, 3, 4, 5].map((star) =>
        <AppIcon key={star} name="star" size={14} color={star <= average ? '#fbbf24' : colors.border} />)}</View>
      <AppText variant="label" style={styles.fill} numberOfLines={1}>تقييم منصة سوقك</AppText>
      <AppText variant="subtitle" color={blue}>{display}</AppText>
      <AppIcon name="chevron-back" size={16} color={blue} />
    </Pressable>
    <Pressable accessibilityRole="button" testID="market-partners" onPress={() => setDetails('partners')}
      style={({ pressed }) => [styles.trust, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
      <View style={[styles.logos, { backgroundColor: scheme === 'light' ? '#f8fafc' : '#1e293b' }]}>
        <Image source={amana} style={styles.amana} resizeMode="contain" accessible={false} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Image source={tmam} style={styles.tmam} resizeMode="contain" accessible={false} />
      </View>
      <View style={styles.fill}>
        <AppText variant="label">تعرّف على شركائنا</AppText>
        <AppText variant="caption" color={colors.muted}>{partnerCopy}</AppText>
      </View>
      <AppIcon name="arrow-back" size={15} color={blue} />
    </Pressable>
    {details && <AppModal open title={title} onClose={() => setDetails(undefined)}>
      <AppText>{details === 'rating' ? `${display} · ${rating.data?.count ?? 0} تقييم` : partnerCopy}</AppText>
    </AppModal>}
  </View>;
});

export const InFeedPromotion = memo(function InFeedPromotion({ kind }: { kind: 'referral' | 'secure' }) {
  const [open, setOpen] = useState(false);
  const referral = kind === 'referral';
  const banner = referral ? serviceBanners.find(({ id }) => id === 'referrals') : serviceBanners.find(({ id }) => id === 'secure-deal');
  return <View style={[styles.banner, styles.inFeed]} testID={`market-promo-${kind}`}>
    <Gradient source={homeGradients[kind]} />
    <View style={styles.stars}>
      <View style={styles.inFeedIcon}><AppIcon name={referral ? 'person-add-outline' : 'shield-checkmark-outline'} color="#fff" size={26} /></View>
      <View style={styles.fill}>
        <AppText variant="subtitle" color="#fff">{referral ? 'كن سفيرًا لسوقك واربح من دعواتك' : 'وجدت منتجًا خارج سوقك؟ اشتره بأمان'}</AppText>
        <AppText variant="caption" color="#e0f2fe">{referral ? 'شارك رابطك الخاص واحصل على 10% من العمولات والرسوم المؤهلة' : 'اطلب من البائع إضافته إلى سوقك وأكمل الصفقة مع حماية الشراء الآمن'}</AppText>
      </View>
    </View>
    <Pressable accessibilityRole="button" onPress={() => setOpen(true)}
      style={({ pressed }) => [styles.pill, styles.inFeedAction, pressed && styles.pressed]}>
      <AppText variant="label" color={referral ? '#047857' : '#1d4ed8'}>{referral ? 'اكتشف سفراء سوقك' : 'تعرّف على الشراء الآمن'}</AppText>
    </Pressable>
    {open && banner && <AppModal open title={banner.detailHeading} onClose={() => setOpen(false)}>
      {banner.details.map((line) => <AppText key={line}>{line}</AppText>)}
    </AppModal>}
  </View>;
});

const styles = StyleSheet.create({
  gradient: { width: '100%', height: '100%' },
  banner: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#3730a3', padding: 12, gap: 6 },
  bannerContent: { minHeight: 98, gap: 4 },
  heroTitle: { fontSize: 14, lineHeight: 21 },
  heroDescription: { lineHeight: 17 },
  art: { position: 'absolute', end: 0, bottom: 2, width: 56, height: 51, opacity: 0.95 },
  bannerActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginEnd: 52, marginTop: 3 },
  pill: { backgroundColor: '#fff', borderRadius: 28, paddingHorizontal: 10, minHeight: 44,
    flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionLabel: { flexShrink: 1 },
  pressed: { opacity: 0.78 },
  arrow: { minHeight: 44, minWidth: 29, borderWidth: 1, borderColor: '#ffffff46', borderRadius: 28,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff14' },
  dots: { alignSelf: 'center', flexDirection: 'row', justifyContent: 'center' },
  dotTouch: { minWidth: 17, height: 31, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 6, backgroundColor: '#ffffff66' },
  dotActive: { width: 11, height: 11, borderRadius: 8, borderWidth: 2, borderColor: '#ffffff70', backgroundColor: '#fff' },
  trustCards: { gap: 16 },
  trust: { flexDirection: 'row', alignItems: 'center', borderRadius: 17, borderWidth: 1, gap: 10, padding: 13 },
  rating: { minHeight: 53 },
  fill: { flex: 1, minWidth: 0 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  logos: { flexDirection: 'row', alignItems: 'center', padding: 7, gap: 7, borderRadius: 12 },
  amana: { width: 29, height: 29 },
  tmam: { width: 47, height: 29 },
  divider: { width: 1, height: 25 },
  inFeed: { gap: 14, padding: 16 },
  inFeedIcon: { backgroundColor: '#ffffff38', borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    width: 48, height: 48, marginEnd: 8 },
  inFeedAction: { borderRadius: 13 },
});
