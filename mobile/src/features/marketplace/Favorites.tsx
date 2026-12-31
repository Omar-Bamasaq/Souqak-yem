import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { displayNumber } from '../../design/display-format';
import { useRef } from 'react';
import { Alert, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { AdCard } from './Cards';
import { freshness } from './queries';

const favoritesKey = (userId: string | null) => ['private', 'native', userId, 'favorites'] as const;

export function FavoriteButton({ adId }: { adId: string }) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const client = useQueryClient();
  const submitting = useRef(false);
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const listKey = favoritesKey(userId);
  const statusKey = [...listKey, adId];
  const status = useQuery({ queryKey: statusKey, enabled: !!userId && online !== false, retry: false,
    queryFn: ({ signal }) => session.read((token) => api.favorite(adId, token, signal)) });
  const toggle = useMutation({
    retry: false,
    mutationFn: () => session.mutate((token, signal) => api.favorite(adId, token, signal, true)),
    onSuccess: (favorited) => { client.setQueryData(statusKey, favorited); },
    onSettled: () => { void client.invalidateQueries({ queryKey: listKey }); },
  });
  if (status.isError && userId) return <AppButton label="إعادة تحميل حالة المفضلة" tone="secondary"
    disabled={online === false} onPress={() => void status.refetch()} />;
  return <AppButton layout="compact" label={status.data ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
    icon={status.data ? 'heart' : 'heart-outline'} tone="secondary"
    disabled={online === false || (!!userId && status.data === undefined)} loading={toggle.isPending}
    onPress={() => {
      if (!userId) { router.push('/account'); return; }
      if (submitting.current) return;
      submitting.current = true;
      void toggle.mutateAsync().catch((error: unknown) => {
        if (error instanceof Error) Alert.alert('تعذّر تحديث المفضلة', error.message);
      }).finally(() => { submitting.current = false; });
    }} />;
}

export function FavoritesScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({ queryKey: favoritesKey(userId), enabled: !!userId && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.favorites(token, signal)) });
  if (state.kind === 'checking') return <AppScreen standalone><LoadingState /></AppScreen>;
  if (!userId) return <AppScreen standalone>
    <AppText>سجّل الدخول لعرض الإعلانات المفضلة.</AppText>
    <AppButton label="الحساب" onPress={() => router.replace('/account')} />
  </AppScreen>;
  const now = Date.now();
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={query.data ?? []} keyExtractor={(ad) => ad.id} contentContainerStyle={styles.content}
      onRefresh={() => { if (online !== false) void query.refetch(); }} refreshing={query.isRefetching}
      ListHeaderComponent={<>
        <AppSubpageHeading fallback="/account" title="المفضلة" />
        {!!query.data?.length && <AppText variant="caption" color={colors.muted}>{displayNumber(query.data.length)} إعلان محفوظ</AppText>}
      </>}
      renderItem={({ item }) => <AdCard ad={item} fresh={online !== false && !query.isError && now - query.dataUpdatedAt <= freshness} />}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="المفضلة غير متاحة" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <>
          <EmptyState title="لا توجد إعلانات مفضلة" description="احفظ الإعلانات التي تهمك لتعود إليها هنا." icon="heart-outline" />
          <AppButton layout="compact" label="تصفّح الإعلانات" icon="search-outline" onPress={() => router.push('/search')} />
        </>} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.md, padding: space.lg },
});
