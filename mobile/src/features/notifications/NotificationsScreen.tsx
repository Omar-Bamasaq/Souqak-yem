import { displayDate, displayNumber } from '../../design/display-format';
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
import { AppNavRow } from '../../components/AppNavRow';
import { AppIcon } from '../../components/AppIcon';
import { AppModal } from '../../components/AppModal';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { NativePushPreferences } from './NativePush';

type Item = ReturnType<typeof decodeNotification>;
type Operation = Parameters<typeof api.notificationAction>[0];
const key = (userId: string | null) => ['private', 'native', userId, 'notifications'] as const;

export function NotificationEntry({ row = false }: { row?: boolean }) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const unread = useQuery({
    queryKey: [...key(userId), 'unread'], enabled: !!userId && focused && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.notificationUnreadCount(token, signal)),
  });
  const label = unread.data ? 'الإشعارات · ' + displayNumber(unread.data) : 'الإشعارات';
  const onPress = () => router.push('/market/notifications');
  return row ? <AppNavRow label={label} icon="notifications-outline" onPress={onPress} />
    : <AppButton label={label} icon="notifications-outline" tone="secondary" onPress={onPress} />;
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
  const [menu, setMenu] = useState<'all' | { id: string } | null>(null);
  const query = useInfiniteQuery({
    queryKey: [...key(userId), 'list'], initialPageParam: 1, enabled: focused && online !== false,
    refetchInterval: focused && !liveMessages ? 30_000 : false,
    queryFn: ({ signal, pageParam }) => session.read((token) => api.notifications(pageParam, token, signal)),
    getNextPageParam: ({ page, pages }) => page < pages ? page + 1 : undefined,
  });
  const items = [...new Map((query.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [item.id, item])).values()];
  const selected = menu && menu !== 'all' ? items.find((item) => item.id === menu.id) : undefined;
  const actionsDisabled = busy || online === false;

  function remove(item?: Item) {
    setMenu(null);
    Alert.alert(item ? 'حذف الإشعار؟' : 'حذف كل الإشعارات؟', item?.title || 'سيُحذف سجل الإشعارات من حسابك.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => void act(item ? 'delete' : 'clear', item?.id ?? null) },
    ]);
  }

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
    if (!item.read && online !== false) void act('read', item.id);
    if (item.conversationId) {
      router.push({ pathname: '/market/conversation/[id]', params: { id: item.conversationId } });
    } else if (item.type === 'admin_message') {
      router.push('/messages');
    } else if (item.type === 'order' && item.orderId) {
      router.push({ pathname: '/market/secure-orders', params: { order: item.orderId } });
    } else if (item.type === 'store_order') {
      router.push({ pathname: '/market/store-orders', params: { type: item.storeType } });
    } else if (item.type === 'wallet') {
      router.push('/market/wallet');
    } else if (item.type === 'wallet_service') {
      router.push({ pathname: '/market/digital-services', params: { view: 'orders', ...(item.digitalOrderId ? { order: item.digitalOrderId } : {}) } });
    } else if (item.adId) {
      router.push({ pathname: '/market/ad/[id]', params: { id: item.adId } });
    }
  }

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={items} keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      refreshing={query.isRefetching} onRefresh={() => { if (online !== false) void query.refetch(); }}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError && online !== false) void query.fetchNextPage();
      }}
      ListFooterComponent={query.isFetchingNextPage ? <LoadingState /> : query.isFetchNextPageError
        ? <ErrorState title="تعذّر تحميل مزيد من الإشعارات" description="الإشعارات الحالية ما زالت متاحة."
          onRetry={online === false ? undefined : () => void query.fetchNextPage()} /> : undefined}
      ListHeaderComponent={<>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="رجوع" style={styles.icon}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/account')}>
            <AppIcon name="arrow-forward" color={colors.selected} />
          </Pressable>
          <AppText variant="title" accessibilityRole="header" style={styles.title}>الإشعارات</AppText>
          {items.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="خيارات كل الإشعارات"
            style={styles.icon} onPress={() => setMenu('all')}>
            <AppIcon name="ellipsis-horizontal" color={colors.selected} />
          </Pressable>}
        </View>
        <NativePushPreferences userId={userId} />
        {error && <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText>}
      </>}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="الإشعارات غير متاحة" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <EmptyState title="لا توجد إشعارات" description="ستظهر هنا تحديثات الرسائل والإعلانات والطلبات." icon="notifications-outline" />}
      renderItem={({ item }) => <View style={[styles.row, { backgroundColor: item.read ? colors.surface : colors.tint }]}>
        <Pressable accessibilityRole="button" onPress={() => void open(item)} style={styles.copy}>
          {!item.read && <Badge label="غير مقروء" />}
          <AppText variant="label">{item.title}</AppText>
          <AppText>{item.body}</AppText>
          {item.created && <AppText variant="caption" color={colors.muted}>{displayDate(item.created)}</AppText>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`خيارات إشعار: ${item.title}`}
          style={styles.icon} onPress={() => setMenu({ id: item.id })}>
          <AppIcon name="ellipsis-horizontal" color={colors.selected} />
        </Pressable>
      </View>} />
    {(menu === 'all' || selected) && <AppModal open sheet title={selected?.title || 'خيارات الإشعارات'}
      onClose={() => setMenu(null)}>
      {online === false && <AppText>أعد الاتصال لتحديث الإشعارات.</AppText>}
      {menu === 'all' ? <>
        <AppNavRow action label="تحديد الكل كمقروء" icon="checkmark-done-outline" disabled={actionsDisabled}
          onPress={() => { setMenu(null); void act('read-all'); }} />
        <AppNavRow action danger label="حذف كل الإشعارات" icon="trash-outline" disabled={actionsDisabled} onPress={() => remove()} />
      </> : selected && <>
        {!selected.read && <AppNavRow action label="تحديد كمقروء" icon="checkmark-outline" disabled={actionsDisabled}
          onPress={() => { setMenu(null); void act('read', selected.id); }} />}
        <AppNavRow action danger label="حذف الإشعار" icon="trash-outline" disabled={actionsDisabled} onPress={() => remove(selected)} />
      </>}
    </AppModal>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.md, padding: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
  icon: { minWidth: size.touch, minHeight: size.touch, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.md, borderRadius: radius.card },
  copy: { flex: 1, minWidth: 0, gap: space.xs, paddingVertical: space.sm },
});
