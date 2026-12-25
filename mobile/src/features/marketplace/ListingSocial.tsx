import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';

export function ListingSocial({ adId, sellerId, sale }: { adId: string; sellerId: string | null; sale: boolean }) {
  const [section, setSection] = useState<'comments' | 'reviews' | null>(null);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [failure, setFailure] = useState('');
  const active = useRef(false);
  const { state, session } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const { colors } = useAppTheme();
  const commentKey = ['public', api.origin, 'listing-comments', adId];
  const comments = useInfiniteQuery({
    queryKey: commentKey, enabled: section === 'comments',
    initialPageParam: 1, staleTime: 30_000,
    queryFn: ({ pageParam, signal }) => api.listingComments(adId, pageParam, signal),
    getNextPageParam: ({ page, pages }) => page < pages ? page + 1 : undefined,
  });
  const reviews = useQuery({
    queryKey: ['public', api.origin, 'seller-reviews', sellerId], enabled: section === 'reviews' && !!sellerId,
    staleTime: 30_000, queryFn: ({ signal }) => api.sellerReviews(sellerId!, signal),
  });
  const entries = [...new Map(comments.data?.pages.flatMap((page) =>
    page.items.map((item) => [item.id, item] as const))).values()];
  const data = reviews.data;
  const canComment = sale || (state.kind === 'authenticated' && state.user.id === sellerId);
  async function post() {
    if (active.current || !draft.trim() || !canComment || state.kind !== 'authenticated') return;
    active.current = true;
    setPosting(true);
    setFailure('');
    try {
      await session.mutate((token, signal) => api.postListingComment(adId, draft.trim(), token, signal));
      setDraft('');
      await client.invalidateQueries({ queryKey: commentKey });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'تعذّرت إضافة التعليق.');
      void comments.refetch();
    } finally {
      active.current = false;
      setPosting(false);
    }
  }
  const stats = data && [
    ['التقييم العام', data.average], ['الموثوقية', data.reliability],
    ['التواصل', data.communication], ['سرعة التسليم', data.delivery],
  ] as const;
  return <>
    <AppButton label="التعليقات" tone="secondary" onPress={() => setSection(section === 'comments' ? null : 'comments')} />
    {sellerId && <AppButton label="تقييمات البائع" tone="secondary"
      onPress={() => setSection(section === 'reviews' ? null : 'reviews')} />}
    {section === 'comments' && <>
      <AppText variant="subtitle">التعليقات</AppText>
      {canComment && (state.kind === 'authenticated' ? <>
        <AppInput label="تعليقك" value={draft} onChangeText={setDraft} editable={!posting} multiline maxLength={1000} />
        <AppButton label="إضافة تعليق" loading={posting} disabled={!draft.trim()} onPress={() => void post()} />
      </> : state.kind === 'guest' && <AppButton label="سجّل الدخول للتعليق" tone="secondary" onPress={() => router.push('/account')} />)}
      {!!failure && <AppText accessibilityRole="alert" color={colors.danger}>{failure}</AppText>}
      {comments.isPending && <LoadingState />}
      {comments.isError && <ErrorState title="تعذّر تحميل التعليقات" description="حاول مرة أخرى."
        onRetry={() => void comments.refetch()} />}
      {comments.isSuccess && !entries.length && <AppText>لا توجد تعليقات بعد.</AppText>}
      {entries.map((item) => <View key={item.id} style={{ gap: space.xs }}>
        <AppText variant="label">{item.author || 'مستخدم'}</AppText>
        <AppText>{item.text}</AppText>
      </View>)}
      {comments.hasNextPage && <AppButton label="تحميل المزيد" tone="secondary" loading={comments.isFetchingNextPage}
        onPress={() => { if (!comments.isFetching) void comments.fetchNextPage(); }} />}
    </>}
    {section === 'reviews' && <>
      <AppText variant="subtitle">تقييمات البائع</AppText>
      {reviews.isPending && <LoadingState />}
      {reviews.isError && <ErrorState title="تعذّر تحميل التقييمات" description="حاول مرة أخرى."
        onRetry={() => void reviews.refetch()} />}
      {data && (data.items.length ? <>
        {stats?.map(([label, value]) => value !== null && <AppText key={label} color={colors.muted}>
          {label} · {value.toLocaleString('ar', { maximumFractionDigits: 1 })} / ٥
        </AppText>)}
        {data.items.map((item) => <View key={item.id} style={{ gap: space.xs }}>
          <AppText variant="label">{item.buyer || 'مستخدم'}{item.rating !== null ? ` · ${item.rating} / ٥` : ''}</AppText>
          {!!item.comment && <AppText>{item.comment}</AppText>}
        </View>)}
      </> : <AppText>لا توجد تقييمات بعد.</AppText>)}
    </>}
  </>;
}
