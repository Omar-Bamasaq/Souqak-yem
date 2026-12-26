import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/api';
import { AppIcon } from '../../components/AppIcon';
import { AppModal } from '../../components/AppModal';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { useScreenFocused } from '../../navigation/focus';
import { homeGradients, serviceBanners } from './service-content';
import { localPerformance } from '../../performance/local-profile';
import type { AdministrativeCampaign, CampaignEvent, CampaignPlacement } from '../../api/administrative-campaigns';
import { AppCard } from '../../components/AppCard';
import { AppButton } from '../../components/AppButton';
import { useAdministrativeCampaigns } from './administrative-campaigns';

const amana = require('../../../assets/marketplace/amana.png');
const tmam = require('../../../assets/marketplace/tmam.png');
const partnerCopy = 'أمانة للوساطة، وتمام باي لخدمات الدفع الإلكتروني';
const routes = new Map<string, Href>([
  ['/secure-deal-explanation', '/refund-escrow'], ['/seller/store/create', '/market/register-store'],
  ['/family-production/register', '/market/register-store?type=family-production'], ['/wallet-services', '/market/digital-services'],
  ['/seller/verification', '/market/seller-verification'], ['/seller/subscriptions', '/market/subscriptions'],
  ['/wallet', '/market/wallet'], ['/referrals', '/market/referrals'], ['/auctions', '/market/auctions'],
  ['/quote-requests', '/market/quotes'], ['/partners', '/partners'], ['/how-it-works', '/how-it-works'], ['/refund-escrow', '/refund-escrow'],
]);
type CampaignAction = (campaign: AdministrativeCampaign, event: CampaignEvent) => Promise<boolean>;

type CampaignTarget = { categoryId?: string; cityId?: string; governorateId?: string };

export function AdministrativePlacement({ placement, target, modal = false, enabled = true }: {
  placement: CampaignPlacement; target?: CampaignTarget; modal?: boolean; enabled?: boolean;
}) {
  const focused = useScreenFocused();
  const slots = useAdministrativeCampaigns(placement, enabled, target);
  return enabled && focused && <>
    {(modal ? slots.campaigns.slice(0, 1) : slots.campaigns).map((campaign) => <AdministrativeCard key={`${placement}:${campaign.id}:${campaign.revision}`} campaign={campaign} modal={modal} event={slots.event} />)}
  </>;
}

export function HomeCampaignPopup() {
  const focused = useScreenFocused();
  const launch = useAdministrativeCampaigns('app.launch');
  const launchCard = launch.campaigns[0];
  if (!focused || !launch.ready) return null;
  return launchCard
    ? <AdministrativeCard key={launchCard.id} campaign={launchCard} modal event={launch.event} />
    : <AdministrativePlacement placement="popup.home" modal />;
}

function AdministrativeCard({ campaign, modal, event }: { campaign: AdministrativeCampaign; modal: boolean; event: CampaignAction }) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  useImpression(campaign, !dismissed, event);
  const destination = routes.get(campaign.url);
  const close = () => {
    setDismissed(true);
    void event(campaign, 'impression').then(() => event(campaign, 'dismiss')).catch(() => {});
  };
  if (dismissed) return null;
  const content = <>
    {campaign.media && <Image source={{ uri: api.origin + campaign.media }} resizeMode="contain" style={{ width: '100%', height: 96 }} />}
    {!modal && <AppText variant="subtitle">{campaign.title}</AppText>}
    <AppText>{campaign.description}</AppText>
    {modal && campaign.details.map((line, index) => <AppText key={index}>{line}</AppText>)}
    {destination && <AppButton label={campaign.action || 'عرض التفاصيل'} tone="secondary" onPress={() => {
      void event(campaign, 'impression').then(() => event(campaign, 'click')).catch(() => {});
      if (modal) setDismissed(true);
      router.push(destination);
    }} />}
  </>;
  return modal ? <AppModal open title={campaign.title} onClose={close}>{content}</AppModal> : <AppCard>{content}</AppCard>;
}

function useImpression(campaign: AdministrativeCampaign | undefined, visible: boolean, event: CampaignAction) {
  const action = useRef(event);
  action.current = event;
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!campaign || !visible || sent.current.has(campaign.token)) return;
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      sent.current.add(campaign.token);
      void action.current(campaign, 'impression').catch(() => sent.current.delete(campaign.token));
    }, 500);
    return () => clearTimeout(timer);
  }, [campaign, visible]);
}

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
  const slots = useAdministrativeCampaigns('home.services');
  const total = localPerformance ? serviceBanners.length : slots.campaigns.length;
  const current = total ? index % total : 0;
  const campaign = slots.campaigns[current];
  const legacy = serviceBanners[current];
  const artwork = campaign && serviceBanners.find((item) => item.action === campaign.action);
  const banner = localPerformance ? legacy : campaign ? { ...campaign, art: campaign.media ? { uri: api.origin + campaign.media } : artwork?.art,
    gradient: artwork?.gradient ?? homeGradients.secure, detailHeading: campaign.heading || campaign.title } : undefined;
  useImpression(campaign, visible && focused && active, slots.event);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduceMotion(value); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const state = AppState.addEventListener('change', (status) => setActive(status === 'active'));
    return () => { mounted = false; motion.remove(); state.remove(); };
  }, []);
  useEffect(() => {
    if (!active || !focused || !visible || open || reduceMotion || total < 2) return;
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

  if (!banner) return null;
  return <View style={styles.banner} testID="market-service-carousel">
    <Gradient source={banner.gradient} />
    <Animated.View style={[styles.bannerContent, { opacity }]}>
      {banner.art && <Image source={banner.art} accessible={false} resizeMode="contain" fadeDuration={0} style={styles.art} />}
      <AppText variant="label" color="#fff" style={styles.heroTitle}>{banner.title}</AppText>
      <AppText variant="caption" color="#fff" style={styles.heroDescription}>{banner.description}</AppText>
      <View style={styles.bannerActions}>
        {(banner.action || banner.details.length > 0) && <Pressable accessibilityRole="button" onPress={() => {
          if (campaign) {
            const destination = routes.get(campaign.url);
            void slots.event(campaign, 'impression').then(() => slots.event(campaign, 'click')).catch(() => {});
            if (destination) router.push(destination); else if (campaign.details.length) setOpen(true);
          } else if (legacy?.id === 'auctions') router.push('/market/auctions'); else setOpen(true);
        }} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
          <AppText variant="caption" color="#0f172a" style={styles.actionLabel}>{banner.action}</AppText>
          <AppIcon name="arrow-back" size={13} color="#0f172a" />
        </Pressable>}
        {total > 1 && <><Pressable accessibilityRole="button" accessibilityLabel="السابق" style={styles.arrow}
          onPress={() => setIndex((current + total - 1) % total)}><AppIcon name="chevron-back" size={14} color="#fff" /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="التالي" style={styles.arrow}
          onPress={() => setIndex((current + 1) % total)}><AppIcon name="chevron-forward" size={14} color="#fff" /></Pressable></>}
      </View>
    </Animated.View>
    <View style={styles.dots}>
      {(localPerformance ? serviceBanners : slots.campaigns).map((item, i) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title}
        accessibilityState={{ selected: i === current }} style={styles.dotTouch} onPress={() => setIndex(i)}>
        <View style={[styles.dot, i === current && styles.dotActive]} />
      </Pressable>)}
    </View>
    {open && <AppModal open title={banner.detailHeading} onClose={() => { setOpen(false); if (campaign) void slots.event(campaign, 'close').catch(() => {}); }}>
      {banner.details.map((line) => <AppText key={line}>{line}</AppText>)}
    </AppModal>}
  </View>;
});

export const HomeTrustCards = memo(function HomeTrustCards({ visible }: { visible: boolean }) {
  const router = useRouter();
  const { colors, scheme } = useAppTheme();
  const focused = useScreenFocused();
  const slots = useAdministrativeCampaigns('home.partner');
  const partner = slots.campaigns[0];
  useImpression(partner, visible && focused, slots.event);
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
    {(localPerformance || partner) && <Pressable accessibilityRole="button" testID="market-partners" onPress={() => {
      if (partner) {
        void slots.event(partner, 'impression').then(() => slots.event(partner, 'click')).catch(() => {});
        const destination = routes.get(partner.url);
        if (destination) { router.push(destination); return; }
      }
      setDetails('partners');
    }}
      style={({ pressed }) => [styles.trust, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
      <View style={[styles.logos, { backgroundColor: scheme === 'light' ? '#f8fafc' : '#1e293b' }]}>
        <Image source={amana} style={styles.amana} resizeMode="contain" accessible={false} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Image source={tmam} style={styles.tmam} resizeMode="contain" accessible={false} />
      </View>
      <View style={styles.fill}>
        <AppText variant="label">{partner?.title ?? 'تعرّف على شركائنا'}</AppText>
        <AppText variant="caption" color={colors.muted}>{partner?.description ?? partnerCopy}</AppText>
      </View>
      <AppIcon name="arrow-back" size={15} color={blue} />
    </Pressable>}
    {details && <AppModal open title={title} onClose={() => setDetails(undefined)}>
      <AppText>{details === 'rating' ? `${display} · ${rating.data?.count ?? 0} تقييم` : partner?.description ?? partnerCopy}</AppText>
    </AppModal>}
  </View>;
});

export const InFeedPromotion = memo(function InFeedPromotion({ kind, campaign, visible, event }: { kind: 'referral' | 'secure'; campaign?: AdministrativeCampaign; visible: boolean; event: CampaignAction }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const focused = useScreenFocused();
  useImpression(campaign, visible && focused, event);
  const referral = kind === 'referral';
  const banner = referral ? serviceBanners.find(({ id }) => id === 'referrals') : serviceBanners.find(({ id }) => id === 'secure-deal');
  if (!campaign && !localPerformance) return null;
  return <View style={[styles.banner, styles.inFeed]} testID={`market-promo-${kind}`}>
    <Gradient source={homeGradients[kind]} />
    <View style={styles.stars}>
      <View style={styles.inFeedIcon}><AppIcon name={referral ? 'person-add-outline' : 'shield-checkmark-outline'} color="#fff" size={26} /></View>
      <View style={styles.fill}>
        <AppText variant="subtitle" color="#fff">{campaign?.title ?? (referral ? 'كن سفيرًا لسوقك واربح من دعواتك' : 'وجدت منتجًا خارج سوقك؟ اشتره بأمان')}</AppText>
        <AppText variant="caption" color="#e0f2fe">{campaign?.description ?? (referral ? 'شارك رابطك الخاص واحصل على 10% من العمولات والرسوم المؤهلة' : 'اطلب من البائع إضافته إلى سوقك وأكمل الصفقة مع حماية الشراء الآمن')}</AppText>
      </View>
    </View>
    {(!campaign || routes.has(campaign.url) || campaign.details.length > 0) && <Pressable accessibilityRole="button" onPress={() => {
      if (campaign) {
        void event(campaign, 'impression').then(() => event(campaign, 'click')).catch(() => {});
        const destination = routes.get(campaign.url);
        if (destination) { router.push(destination); return; }
      }
      setOpen(true);
    }}
      style={({ pressed }) => [styles.pill, styles.inFeedAction, pressed && styles.pressed]}>
      <AppText variant="label" color={referral ? '#047857' : '#1d4ed8'}>{campaign ? campaign.action || 'التفاصيل' : referral ? 'اكتشف سفراء سوقك' : 'تعرّف على الشراء الآمن'}</AppText>
    </Pressable>}
    {open && (campaign || banner) && <AppModal open title={campaign?.heading || campaign?.title || banner?.detailHeading || ''} onClose={() => { setOpen(false); if (campaign) void event(campaign, 'close').catch(() => {}); }}>
      {(campaign?.details ?? banner?.details ?? []).map((line, index) => <AppText key={index}>{line}</AppText>)}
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
