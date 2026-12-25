import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';

const listKey = (userId: string) => ['private', 'native', userId, 'conversations'] as const;

function GuestMessages() {
  const router = useRouter();
  return <AppScreen standalone>
    <AppText>سجّل الدخول لعرض المحادثات.</AppText>
    <AppButton label="الحساب" onPress={() => router.replace('/account')} />
  </AppScreen>;
}

export function ConversationsScreen() {
  const { state } = useAuth();
  if (state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  return state.kind === 'authenticated' ? <ConversationList key={state.user.id} userId={state.user.id} /> : <GuestMessages />;
}

function ConversationList({ userId }: { userId: string }) {
  const router = useRouter();
  const { session, liveMessages } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const query = useQuery({
    queryKey: listKey(userId), enabled: focused && online !== false, refetchInterval: focused && !liveMessages ? 15_000 : false,
    queryFn: ({ signal }) => session.read((token) => api.conversations(token, signal)),
  });
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={query.data ?? []} keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      refreshing={query.isRefetching} onRefresh={() => { if (online !== false) void query.refetch(); }}
      ListHeaderComponent={<AppText variant="title" accessibilityRole="header">المحادثات</AppText>}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="تعذّر تحميل المحادثات" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <AppText>لا توجد محادثات.</AppText>}
      renderItem={({ item }) => <Pressable accessibilityRole="link"
        style={[styles.bubble, { backgroundColor: colors.surface }]}
        onPress={() => router.push({ pathname: '/market/conversation/[id]', params: { id: item.id, title: item.title } })}>
        <AppText variant="label">{item.title || item.listing || 'محادثة'}</AppText>
        {item.listing && <AppText variant="caption">{item.listing}</AppText>}
        {item.preview && <AppText color={colors.muted} numberOfLines={2}>{item.preview}</AppText>}
        {item.unread > 0 && <AppText variant="caption" color={colors.selected}>غير مقروءة · {item.unread}</AppText>}
      </Pressable>} />
  </SafeAreaView>;
}

export function ConversationScreen() {
  const { state } = useAuth();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  if (state.kind !== 'authenticated') return state.kind === 'checking'
    ? <AppScreen standalone><LoadingState /></AppScreen> : <GuestMessages />;
  if (!isPublicId(id)) return <AppScreen standalone><AppText>المحادثة غير متاحة.</AppText></AppScreen>;
  return <Thread key={state.user.id + ':' + id} userId={state.user.id} id={id} title={title} />;
}

export function OpenListingConversation({ adId, sellerId, sellerName }: {
  adId: string; sellerId: string | null; sellerName: string;
}) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const [waiting, setWaiting] = useState(false);
  const [failure, setFailure] = useState('');
  const inFlight = useRef(false);
  if (!sellerId || (state.kind === 'authenticated' && state.user.id === sellerId)) return null;

  async function open() {
    if (state.kind !== 'authenticated') { router.push('/account'); return; }
    if (inFlight.current || online === false) return;
    inFlight.current = true;
    setWaiting(true);
    setFailure('');
    try {
      const id = await session.mutate((token, signal) => api.openConversation(adId, token, signal));
      router.push({ pathname: '/market/conversation/[id]', params: { id, title: sellerName } });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'تعذّر فتح المحادثة.');
    } finally {
      setWaiting(false);
      inFlight.current = false;
    }
  }

  return <>
    <AppButton label="مراسلة البائع" icon="chatbubble-outline" tone="secondary"
      disabled={online === false} loading={waiting} onPress={() => void open()} />
    {failure && <AppText accessibilityRole="alert">{failure}</AppText>}
  </>;
}

function Thread({ userId, id, title }: { userId: string; id: string; title?: string }) {
  const router = useRouter();
  const { session, liveMessages } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const client = useQueryClient();
  const messagesKey = [...listKey(userId), id];
  const [draft, setDraft] = useState('');
  const [failure, setFailure] = useState('');
  const [waiting, setWaiting] = useState(false);
  const inFlight = useRef(false);
  const marked = useRef<string | undefined>(undefined);
  const query = useQuery({
    queryKey: messagesKey, enabled: focused && online !== false, refetchInterval: focused && !liveMessages ? 10_000 : false,
    queryFn: ({ signal }) => session.read((token) => api.messages(id, token, signal)),
  });
  const unread = query.data?.findLast((message) => message.sender && message.sender !== userId && !message.read)?.id;
  useEffect(() => {
    if (!focused || online === false || !unread || marked.current === unread) return;
    marked.current = unread;
    void session.mutate((token, signal) => api.markConversationRead(id, token, signal))
      .then(() => client.invalidateQueries({ queryKey: listKey(userId) }))
      .catch(() => { marked.current = undefined; });
  }, [client, focused, id, online, session, unread, userId]);

  async function send() {
    const text = draft.trim();
    if (!text || inFlight.current || online === false) return;
    inFlight.current = true;
    setWaiting(true);
    setFailure('');
    try {
      await session.mutate((token, signal) => api.sendMessage(id, text, token, signal));
      setDraft('');
      await client.invalidateQueries({ queryKey: listKey(userId) });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'تعذّر إرسال الرسالة.');
      // A failed response may follow a committed send. Refresh before any manual retry.
      void query.refetch();
    } finally {
      inFlight.current = false;
      setWaiting(false);
    }
  }

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <View style={styles.content}>
      <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/messages')} />
      <AppText variant="title" accessibilityRole="header">{title || 'المحادثة'}</AppText>
    </View>
    <FlatList inverted data={query.data?.slice().reverse() ?? []} keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="تعذّر تحميل الرسائل" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <AppText>لا توجد رسائل في هذه المحادثة.</AppText>}
      renderItem={({ item }) => {
        const own = item.sender === userId;
        return <View style={[styles.bubble, { alignSelf: own ? 'flex-start' : 'flex-end',
          backgroundColor: own ? colors.tint : colors.surface, maxWidth: '88%' }]}>
          {item.text ? <AppText>{item.text}</AppText> : null}
          {item.hasImages && <AppText variant="caption">مرفق صورة</AppText>}
          <AppText variant="caption" color={colors.muted}>
            {new Date(item.at).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })}
            {own && item.read ? ' · مقروءة' : ''}
          </AppText>
        </View>;
      }} />
    <View style={styles.content}>
      {failure && <AppText accessibilityRole="alert" color={colors.danger}>{failure}</AppText>}
      <AppInput label="الرسالة" value={draft} onChangeText={setDraft} multiline maxLength={1600} editable={!waiting} />
      <AppButton label="إرسال" icon="send-outline" loading={waiting} disabled={online === false || !draft.trim() || query.isError}
        onPress={() => void send()} />
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.sm, padding: space.lg },
  bubble: { gap: space.xs, padding: space.md, borderRadius: radius.card },
});
