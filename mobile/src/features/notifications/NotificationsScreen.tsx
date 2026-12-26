import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import type { decodeNotification } from '../../api/notifications';
import { useAuth } from '../../auth/AuthProvider';
import { Badge } from '../../components/Badge';
import { AppButton } from '../../components/AppButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { NativePushPreferences } from './NativePush';

type Item = ReturnType<typeof decodeNotification>;
type Operation = Parameters<typeof api.notificationAction>[0];
const key = (userId: string | null) => ['private', 'native', userId, 'notifications'] as const;

export function NotificationEntry() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const unread = useQuery({
    queryKey: [...key(userId), 'unread'], enabled: !!userId && focused && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.notificationUnreadCount(token, signal)),
  });
  return <AppButton label={unread.data ? 'الإشعارات · ' + unread.data : 'الإشعارات'} icon="notifications-outline"
    tone="secondary" onPress={() => router.push('/market/notifications')} />;
}

export function NotificationsScreen() {
  const router = useRouter();
  const { state } = useAuth();
  if (state.kind === 'checking') return <AppScreen standalone><LoadingState /></AppScreen>;
  if (state.kind !== 'authenticated') return <AppScreen standalone>
    <AppText>سجّل الدخول لعرض الإشعارات.</AppText>
    <AppButton label="الحساب" onPress={() => router.replace('/account')} />
  </AppScreen>;
  return <NotificationList key={state.user.id} userId={state.user.id} />;
}

function NotificationList({ userId }: { userId: string }) {
  const router = useRouter();
  const { session, liveMessages } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const client = useQueryClient();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = useInfiniteQuery({
    queryKey: [...key(userId), 'list'], initialPageParam: 1, enabled: focused && online !== false,
    refetchInterval: focused && !liveMessages ? 30_000 : false,
    queryFn: ({ signal, pageParam }) => session.read((token) => api.notifications(pageParam, token, signal)),
    getNextPageParam: ({ page, pages }) => page < pages ? page + 1 : undefined,
  });
  const items = [...new Map((query.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [item.id, item])).values()];

  async function act(operation: Operation, id: string | null = null) {
    if (pending.current || online === false) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.notificationAction(operation, id, token, signal));
      await client.invalidateQueries({ queryKey: key(userId) });
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذّر تحديث الإشعارات.');
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function open(item: Item) {
    if (!item.read && online !== false && !await act('read', item.id)) return;
    if (item.conversationId) {
      router.push({ pathname: '/market/conversation/[id]', params: { id: item.conversationId } });
    } else if (item.adId) {
      router.push({ pathname: '/market/ad/[id]', params: { id: item.adId } });
    }
  }

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={items} keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      refreshing={query.isRefetching} onRefresh={() => { if (online !== false) void query.refetch(); }}
      onEndReached={() => { if (query.hasNextPage && !query.isFetching && online !== false) void query.fetchNextPage(); }}
      ListFooterComponent={query.isFetchingNextPage ? <LoadingState /> : undefined}
      ListHeaderComponent={<>
        <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
        <AppText variant="title" accessibilityRole="header">الإشعارات</AppText>
        <NativePushPreferences userId={userId} />
        {error && <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText>}
        {items.length > 0 && <>
          <AppButton label="تحديد الكل كمقروء" tone="secondary" disabled={busy || online === false}
            onPress={() => void act('read-all')} />
          <AppButton label="حذف كل الإشعارات" tone="secondary" disabled={busy || online === false}
            onPress={() => Alert.alert('حذف كل الإشعارات؟', 'سيُحذف سجل الإشعارات من حسابك.', [
              { text: 'إلغاء', style: 'cancel' },
              { text: 'حذف', style: 'destructive', onPress: () => void act('clear') },
            ])} />
        </>}
      </>}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="الإشعارات غير متاحة" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <AppText>لا توجد إشعارات.</AppText>}
      renderItem={({ item }) => <View style={[styles.row, { backgroundColor: item.read ? colors.surface : colors.tint }]}>
        <Pressable accessibilityRole="button" onPress={() => void open(item)} style={styles.copy}>
          {!item.read && <Badge label="غير مقروء" />}
          <AppText variant="label">{item.title}</AppText>
          <AppText>{item.body}</AppText>
          {item.created && <AppText variant="caption" color={colors.muted}>{new Date(item.created).toLocaleString('ar')}</AppText>}
        </Pressable>
        {!item.read && <AppButton label="تحديد كمقروء" tone="secondary" disabled={busy || online === false}
          onPress={() => void act('read', item.id)} />}
        <AppButton label="حذف الإشعار" tone="secondary" disabled={busy || online === false}
          onPress={() => Alert.alert('حذف الإشعار؟', item.title, [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'حذف', style: 'destructive', onPress: () => void act('delete', item.id) },
          ])} />
      </View>} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.md, padding: space.lg },
  row: { gap: space.sm, padding: space.md, borderRadius: radius.card },
  copy: { gap: space.xs, paddingVertical: space.sm },
});
