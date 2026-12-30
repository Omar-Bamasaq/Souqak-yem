import { memo, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { CampaignPosition } from '../../api/marketplace';
import { AppText } from '../../components/AppText';
import { AppIcon } from '../../components/AppIcon';
import { useAppTheme } from '../../design/theme';
import { useScreenFocused } from '../../navigation/focus';
import { countRender } from '../../performance/local-profile';
import { radius, size, space } from '../../design/tokens';
import { MarketImage } from './Cards';
import { freshness, useCampaign, useDeadline } from './queries';

export const SponsoredSlot = memo(function SponsoredSlot({ position }: { position: CampaignPosition }) {
  countRender('sponsored');
  const router = useRouter();
  const { colors } = useAppTheme();
  const focused = useScreenFocused();
  const { data, dataUpdatedAt, isError } = useCampaign(position, focused);
  const now = Date.now();
  const [selected, select] = useState<string>();
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduceMotion(value); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; listener.remove(); };
  }, []);
  const active = !isError && now - dataUpdatedAt <= freshness
    ? (data ?? []).filter((candidate) => candidate.endsAt > now && candidate.image) : [];
  const nextExpiry = active.reduce((deadline, item) => Math.min(deadline, item.endsAt), dataUpdatedAt + freshness);
  useDeadline(active.length ? nextExpiry : undefined);
  const selectedIndex = Math.max(0, active.findIndex(({ id }) => id === selected));
  const campaign = active[selectedIndex];
  const next = active[(selectedIndex + 1) % active.length];
  const previous = active[(selectedIndex - 1 + active.length) % active.length];
  useEffect(() => {
    if (reduceMotion || !focused || !campaign || !next || next.id === campaign.id) return;
    const timer = setTimeout(() => select(next.id), campaign.delay);
    return () => clearTimeout(timer);
  }, [reduceMotion, campaign, focused, next]);
  if (!campaign) return null;
  return (
    <View testID={`market-campaign-${position}`} style={[styles.slot, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`إعلان ممول، ${campaign.title}`}
        onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: campaign.adId } })}
        style={({ pressed }) => [styles.link, pressed && { backgroundColor: colors.pressed }]}>
        <View style={styles.photo}>
          <MarketImage image={campaign.image} />
          <View style={styles.badge}><AppText variant="caption" color="#fff">إعلان ممول</AppText></View>
        </View>
        <View style={styles.copy}>
          <AppText variant="label" numberOfLines={2}>{campaign.title}</AppText>
          <AppText variant="caption" color={colors.muted}>شاهد تفاصيل الإعلان</AppText>
        </View>
      </Pressable>
      {next?.id !== campaign.id && previous && <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="الإعلان الممول السابق" onPress={() => select(previous.id)} style={styles.control}>
          <AppIcon name="chevron-forward" size={16} />
        </Pressable>
        {active.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`إعلان ${index + 1}`}
          accessibilityState={{ selected: item.id === campaign.id }} onPress={() => select(item.id)} style={styles.dotTouch}>
          <View style={[styles.dot, { backgroundColor: item.id === campaign.id ? colors.selected : colors.border }]} />
        </Pressable>)}
        <Pressable accessibilityRole="button" accessibilityLabel="الإعلان الممول التالي" onPress={() => select(next.id)} style={styles.control}>
          <AppIcon name="chevron-back" size={16} />
        </Pressable>
      </View>}
    </View>
  );
});

const styles = StyleSheet.create({
  slot: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  link: { alignSelf: 'stretch' },
  photo: { aspectRatio: 1.6, overflow: 'hidden' },
  badge: { position: 'absolute', top: 8, start: 8, borderRadius: 20, paddingHorizontal: 7, backgroundColor: '#020617bf' },
  copy: { padding: space.sm, gap: space.xs },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  dotTouch: { width: 22, height: 38, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 5 },
  control: { minHeight: size.touch, minWidth: 42, justifyContent: 'center', alignItems: 'center' },
});
