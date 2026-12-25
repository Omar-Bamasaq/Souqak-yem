import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { AdCard } from './Cards';
import { AdReport } from './AdReport';

export function SellerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
    {isPublicId(id) ? <SellerProfile key={id} id={id} />
      : <AppText>ملف البائع غير متاح.</AppText>}
  </AppScreen>;
}

function SellerProfile({ id }: { id: string }) {
  const router = useRouter();
  const { state, session } = useAuth();
  const client = useQueryClient();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const [page, setPage] = useState(1);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState('');
  const active = useRef(false);
  const enabled = focused && online !== false;
  const rootKey = ['public', api.origin, 'seller', id] as const;
  const profile = useQuery({ queryKey: [...rootKey, page], enabled, staleTime: 30_000,
    queryFn: ({ signal }) => api.sellerProfile(id, page, signal) });
  const followers = useQuery({ queryKey: [...rootKey, 'followers'], enabled: enabled && !!profile.data,
    staleTime: 30_000, queryFn: ({ signal }) => api.sellerFollowers(id, signal) });
  const viewer = state.kind === 'authenticated' ? state.user.id : null;
  const followKey = ['private', 'native', viewer, 'seller-follow', id];
  const follow = useQuery({ queryKey: followKey, enabled: enabled && !!profile.data && !!viewer && viewer !== id,
    queryFn: ({ signal }) => session.read((token) => api.sellerFollow(id, token, false, signal)) });
  const reviews = useQuery({ queryKey: ['public', api.origin, 'seller-reviews', id], enabled: enabled && reviewsOpen,
    staleTime: 30_000, queryFn: ({ signal }) => api.sellerReviews(id, signal) });
  const seller = profile.data;
  if (!seller) return online === false || profile.isError
    ? <ErrorState title="ملف البائع غير متاح" description="تحقق من الاتصال ثم أعد المحاولة."
      onRetry={online === false ? undefined : () => void profile.refetch()} />
    : <LoadingState />;
  const own = state.kind === 'authenticated' && state.user.id === id;
  async function toggle() {
    if (active.current || !viewer || viewer === id || !enabled || follow.data === undefined) return;
    active.current = true;
    setWorking(true);
    setFailure('');
    try {
      const following = await session.mutate((token, signal) => api.sellerFollow(id, token, true, signal));
      client.setQueryData(followKey, following);
      await client.invalidateQueries({ queryKey: [...rootKey, 'followers'] });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'تعذّر تحديث المتابعة.');
      void follow.refetch();
    } finally {
      active.current = false;
      setWorking(false);
    }
  }
  return <>
    <AppText variant="title" accessibilityRole="header">{seller.name}</AppText>
    <AppText color={colors.muted}>@{seller.id.slice(-6).toUpperCase()}</AppText>
    {seller.verified && <AppText color={colors.selected}>بائع موثّق</AppText>}
    {followers.data !== undefined && <AppText>{followers.data.toLocaleString('ar')} متابع</AppText>}
    {own && <AppText color={colors.muted}>هذا ملفك الشخصي العام.</AppText>}
    {!own && (viewer ? <>
      <AppButton label={follow.data ? 'إلغاء المتابعة' : 'متابعة'} loading={working} disabled={!enabled || follow.data === undefined}
        onPress={() => void toggle()} />
      {follow.isError && enabled && <AppButton label="إعادة تحميل حالة المتابعة" tone="secondary" onPress={() => void follow.refetch()} />}
    </> : <AppButton label="سجّل الدخول للمتابعة" tone="secondary" onPress={() => router.push('/account')} />)}
    {!!failure && <AppText accessibilityRole="alert" color={colors.danger}>{failure}</AppText>}
    {!own && <AdReport id={id} seller />}
    <View style={styles.actions}>
      <AppButton label="الإعلانات" tone={reviewsOpen ? 'secondary' : 'primary'} onPress={() => setReviewsOpen(false)} />
      <AppButton label="التقييمات" tone={reviewsOpen ? 'primary' : 'secondary'} onPress={() => setReviewsOpen(true)} />
    </View>
    {reviewsOpen ? <>
      {reviews.isError || (online === false && !reviews.data)
        ? <ErrorState title="التقييمات غير متاحة" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void reviews.refetch()} />
        : reviews.isPending ? <LoadingState /> : reviews.data?.items.length ? <>
          {reviews.data.average !== null && <AppText variant="subtitle">التقييم العام · {reviews.data.average.toLocaleString('ar', { maximumFractionDigits: 1 })} / ٥</AppText>}
          {reviews.data.items.map((review) => <View key={review.id} style={[styles.review, { borderColor: colors.border }]}>
            <AppText variant="label">{review.buyer || 'مستخدم'}{review.rating !== null ? ` · ${review.rating} / ٥` : ''}</AppText>
            {!!review.comment && <AppText>{review.comment}</AppText>}
            {review.adId && <AppButton label="عرض الإعلان" tone="secondary"
              onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: review.adId! } })} />}
          </View>)}
        </> : <AppText>لا توجد تقييمات بعد.</AppText>}
    </> : <>
      {!seller.items.length && <AppText>لا توجد إعلانات نشطة.</AppText>}
      <View style={styles.grid}>
        {seller.items.map((ad) => <View key={ad.id} style={styles.item}>
          <AdCard ad={ad} fresh={online !== false && !profile.isError} />
        </View>)}
      </View>
      {seller.pages > 1 && <View style={styles.actions}>
        <AppButton label="السابق" tone="secondary" disabled={page <= 1 || online === false} onPress={() => setPage(page - 1)} />
        <AppText>{page} / {seller.pages}</AppText>
        <AppButton label="التالي" tone="secondary" disabled={page >= seller.pages || online === false} onPress={() => setPage(page + 1)} />
      </View>}
    </>}
  </>;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  review: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  item: { width: '48%' },
});
