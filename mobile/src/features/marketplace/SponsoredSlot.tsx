import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { CampaignPosition } from '../../api/marketplace';
import { AppText } from '../../components/AppText';
import { AppIcon } from '../../components/AppIcon';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { MarketImage } from './Cards';
import { freshness, useCampaign, useClock } from './queries';

export function SponsoredSlot({ position }: { position: CampaignPosition }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { data, dataUpdatedAt, isError } = useCampaign(position, true);
  const now = useClock(1000);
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
  const selectedIndex = Math.max(0, active.findIndex(({ id }) => id === selected));
  const campaign = active[selectedIndex];
  const next = active[(selectedIndex + 1) % active.length];
  const previous = active[(selectedIndex - 1 + active.length) % active.length];
  useEffect(() => {
    if (reduceMotion || !campaign || !next || next.id === campaign.id) return;
    const timer = setTimeout(() => select(next.id), campaign.delay);
    return () => clearTimeout(timer);
  }, [reduceMotion, campaign, next]);
  if (!campaign) return null;
  return (
    <View style={[styles.slot, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`إعلان ممول، ${campaign.title}`}
        onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: campaign.adId } })}
        style={({ pressed }) => [styles.link, pressed && { backgroundColor: colors.pressed }]}>
        <View style={styles.photo}><MarketImage image={campaign.image} /></View>
        <View style={styles.copy}>
          <AppText variant="caption" color={colors.warning}>إعلان ممول</AppText>
          <AppText variant="label" numberOfLines={2}>{campaign.title}</AppText>
        </View>
      </Pressable>
      {next?.id !== campaign.id && previous && <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="الإعلان الممول السابق" onPress={() => select(previous.id)} style={styles.control}>
          <AppIcon name="chevron-forward" size={16} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="الإعلان الممول التالي" onPress={() => select(next.id)} style={styles.control}>
          <AppIcon name="chevron-back" size={16} />
        </Pressable>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm },
  photo: { width: 72, height: 60, borderRadius: radius.control, overflow: 'hidden' },
  copy: { flex: 1, gap: space.xs },
  controls: { flexDirection: 'row' },
  control: { minHeight: size.touch, minWidth: 42, justifyContent: 'center', alignItems: 'center' },
});
