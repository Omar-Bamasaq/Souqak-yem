import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../components/AppIcon';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { MessageComposer } from '../../components/MessageComposer';
import { AppModal } from '../../components/AppModal';
import { AppNavRow } from '../../components/AppNavRow';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { appendImages, type SelectedImage } from '../../storage/upload-images';
import { AdReportForm } from '../marketplace/AdReport';

const listKey = (userId: string) => ['private', 'native', userId, 'conversations'] as const;
const saleCurrencies = [
  { id: 'YER_ADEN', name: 'ريال يمني (عدن)' }, { id: 'YER_SANAA', name: 'ريال يمني (صنعاء)' },
  { id: 'SAR', name: 'ريال سعودي' }, { id: 'USD', name: 'دولار أمريكي' },
];
type ThreadAction = 'mute' | 'unmute' | 'pin' | 'unpin' | 'hide' | 'block' | 'unblock' | 'message';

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
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const query = useQuery({
    queryKey: listKey(userId), enabled: focused && online !== false, refetchInterval: focused && !liveMessages ? 15_000 : false,
    queryFn: ({ signal }) => session.read((token) => api.conversations(token, signal)),
  });
  const term = search.trim().toLocaleLowerCase('ar');
  const visible = (query.data ?? []).filter((item) => (!unreadOnly || item.unread > 0)
    && (!term || [item.title, item.listing, item.preview].some((text) => text?.toLocaleLowerCase('ar').includes(term))));
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={visible} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      refreshing={query.isRefetching} onRefresh={() => { if (online !== false) void query.refetch(); }}
      ListHeaderComponent={<View style={{ gap: space.sm }}>
        <AppText variant="title" accessibilityRole="header">المحادثات</AppText>
        <AppInput hideLabel label="البحث في المحادثات" placeholder="اسم الطرف أو الإعلان" value={search}
          onChangeText={setSearch} icon="search-outline" maxLength={100} />
        <View style={styles.filters}>
        <AppButton layout="compact" label={unreadOnly ? 'الكل' : 'غير المقروءة'} icon="mail-unread-outline"
          tone={unreadOnly ? 'primary' : 'secondary'} onPress={() => setUnreadOnly((current) => !current)} />
        <AppButton layout="compact" label="رسائل الإدارة" tone="secondary" onPress={() => router.push('/market/admin-inbox')} />
        <AppButton layout="compact" label="الدعم الفني" tone="secondary" onPress={() => router.push('/support')} />
        </View>
      </View>}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="تعذّر تحميل المحادثات" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : query.data?.length ? <View style={{ gap: space.sm }}>
          <AppText>لا توجد محادثات مطابقة.</AppText>
          <AppButton label="مسح البحث والفلاتر" tone="secondary" onPress={() => { setSearch(''); setUnreadOnly(false); }} />
        </View> : <AppText>لا توجد محادثات.</AppText>}
      renderItem={({ item }) => <Pressable accessibilityRole="link"
        style={[styles.inboxRow, { borderColor: colors.border }]}
        onPress={() => router.push({ pathname: '/market/conversation/[id]', params: { id: item.id, title: item.title } })}>
        <View style={[styles.avatar, { backgroundColor: colors.tint }]}>
          <AppText variant="label" color={colors.selected}>{(item.title || item.listing || 'م').trim().slice(0, 1)}</AppText>
        </View>
        <View style={styles.threadTitle}>
          <AppText variant="label" numberOfLines={1}>{item.title || item.listing || 'محادثة'}</AppText>
          {item.listing && <AppText variant="caption" color={colors.muted} numberOfLines={1}>{item.listing}</AppText>}
          {item.preview && <AppText variant="caption" color={colors.muted} numberOfLines={1}>{item.preview}</AppText>}
        </View>
        <View style={styles.inboxMeta}>
          {item.updatedAt != null && <AppText variant="caption" color={colors.muted}>
            {new Date(item.updatedAt).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })}
          </AppText>}
          <View style={styles.inboxFlags}>
            {item.pinned && <View accessible accessibilityLabel="مثبتة"><AppIcon name="pin-outline" size={14} color={colors.muted} /></View>}
            {item.muted && <View accessible accessibilityLabel="مكتومة"><AppIcon name="notifications-off-outline" size={14} color={colors.muted} /></View>}
            {item.unread > 0 && <AppText variant="caption" color={colors.selected}
              accessibilityLabel={`غير مقروءة · ${item.unread}`}>{item.unread}</AppText>}
          </View>
        </View>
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
    <AppButton layout="compact" label="مراسلة البائع" icon="chatbubble-outline" tone="secondary"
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
  const blocksKey = ['private', 'native', userId, 'blocks'];
  const [options, setOptions] = useState(false);
  const [sale, setSale] = useState<{ price: string; currency: string } | null>(null);
  const [report, setReport] = useState<{ id: string; seller: boolean } | null>(null);
  const [hiddenMessage, setHiddenMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<SelectedImage[]>([]);
  const [preview, setPreview] = useState('');
  const [picking, setPicking] = useState(false);
  const [failure, setFailure] = useState('');
  const [waiting, setWaiting] = useState(false);
  const inFlight = useRef(false);
  const marked = useRef<string | undefined>(undefined);
  const details = useQuery({
    queryKey: [...messagesKey, 'details'], enabled: focused && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.conversation(id, token, signal)),
  });
  const blocks = useQuery({
    queryKey: blocksKey, enabled: focused && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.blockedProfiles(token, signal)),
  });
  const counterpart = details.data?.counterpart;
  const blocked = counterpart ? blocks.data?.some(({ id }) => id === counterpart) === true : false;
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
    if ((!text && !attachments.length) || inFlight.current || picking || blocked || details.data?.closed || online === false) return;
    inFlight.current = true;
    setWaiting(true);
    setFailure('');
    try {
      if (attachments.length) {
        const form = new FormData();
        if (text) form.append('text', text);
        await appendImages(form, attachments);
        await session.mutate((token, signal) => api.sendMessageImages(id, form, token, signal));
      } else {
        await session.mutate((token, signal) => api.sendMessage(id, text, token, signal));
      }
      setDraft('');
      setAttachments([]);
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

  async function completeSale() {
    if (!sale || inFlight.current || online === false) return;
    const price = Number(sale.price.trim());
    if (!Number.isFinite(price) || price <= 0) { setFailure('أدخل سعرًا نهائيًا صالحًا.'); return; }
    inFlight.current = true;
    setWorking(true);
    setFailure('');
    try {
      await session.mutate((token, signal) => api.closeConversationSale(id, price, sale.currency, token, signal));
      setSale(null);
      await client.invalidateQueries({ queryKey: listKey(userId) });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'تعذّر تأكيد البيع. أعد المحاولة للتحقق من النتيجة.');
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }

  async function act(action: ThreadAction) {
    if (inFlight.current || online === false) return;
    inFlight.current = true;
    setWorking(true);
    setFailure('');
    try {
      if (action === 'block' || action === 'unblock') {
        if (!counterpart) return;
        await session.mutate((token, signal) => api.setBlocked(counterpart, action === 'block', token, signal));
        await client.invalidateQueries({ queryKey: blocksKey });
      } else if (action === 'message') {
        await session.mutate((token, signal) => api.hideConversationMessage(id, hiddenMessage, token, signal));
      } else {
        await session.mutate((token, signal) => api.conversationAction(id, action, token, signal));
      }
      setOptions(false);
      setHiddenMessage('');
      if (action === 'hide') router.replace('/messages');
      await client.invalidateQueries({ queryKey: listKey(userId) });
    } catch (error) {
      setOptions(false);
      setHiddenMessage('');
      setFailure(error instanceof Error ? error.message : 'تعذّر تنفيذ الإجراء.');
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }

  async function pickAttachments() {
    if (picking || inFlight.current || attachments.length >= 5) return;
    setPicking(true);
    setFailure('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 5 - attachments.length,
      });
      if (!result.canceled) setAttachments((current) => [...current, ...result.assets].slice(0, 5));
    } catch {
      setFailure('تعذّر اختيار المرفقات.');
    } finally {
      setPicking(false);
    }
  }

  function openSale() {
    const conversation = details.data;
    if (!conversation?.canCloseSale || waiting || online === false) return;
    setSale({ price: conversation.salePrice > 0 ? String(conversation.salePrice) : '', currency: conversation.saleCurrency });
    setFailure('');
    setOptions(false);
  }

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={styles.content}>
      <View style={styles.threadHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="رجوع" style={styles.threadIcon}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/messages')}>
          <AppIcon name="arrow-forward" color={colors.selected} />
        </Pressable>
        <AppText variant="subtitle" accessibilityRole="header" style={styles.threadTitle}>{details.data?.title || title || 'المحادثة'}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="خيارات المحادثة" style={styles.threadIcon}
          accessibilityState={{ disabled: !details.data || online === false || waiting }}
          disabled={!details.data || online === false || waiting} onPress={() => setOptions(true)}>
          <AppIcon name="ellipsis-horizontal" color={details.data && online !== false && !waiting ? colors.selected : colors.muted} />
        </Pressable>
      </View>
      {details.isError && !details.data && <ErrorState title="تعذّر تحميل خيارات المحادثة"
        description="أعد المحاولة للوصول إلى إجراءات المحادثة." onRetry={online === false ? undefined : () => void details.refetch()} />}
      {details.data?.adId && <View style={[styles.listingContext, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <AppText variant="label" style={styles.threadTitle} numberOfLines={2}>{details.data.listing || 'الإعلان المرتبط'}</AppText>
        <AppButton layout="compact" label="عرض الإعلان" tone="secondary" onPress={() => {
          const adId = details.data?.adId;
          if (adId) router.push({ pathname: '/market/ad/[id]', params: { id: adId } });
        }} />
      </View>}
      {details.data?.canCloseSale && <AppButton layout="compact" label="إتمام البيع" icon="checkmark-circle-outline"
        disabled={online === false || waiting} onPress={openSale} />}
    </View>
    <FlatList inverted data={query.data?.slice().reverse() ?? []} keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.content, !query.data?.length && styles.emptyThread]}
      ListEmptyComponent={online === false || query.isError
        ? <ErrorState title="تعذّر تحميل الرسائل" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : <AppText color={colors.muted} style={styles.emptyCopy}>لا توجد رسائل في هذه المحادثة.</AppText>}
      renderItem={({ item }) => {
        const own = item.sender === userId;
        const canHide = online !== false && !waiting;
        return <Pressable onLongPress={canHide ? () => setHiddenMessage(item.id) : undefined}
          accessibilityActions={canHide ? [{ name: 'hide', label: 'إخفاء الرسالة' }] : undefined}
          onAccessibilityAction={({ nativeEvent }) => { if (canHide && nativeEvent.actionName === 'hide') setHiddenMessage(item.id); }}
          style={[styles.bubble, { alignSelf: own ? 'flex-start' : 'flex-end',
          backgroundColor: own ? colors.tint : colors.surface, maxWidth: '88%' }]}>
          {item.text ? <AppText>{item.text}</AppText> : null}
          {item.images.map((filename, index) => <AppButton key={filename + index} tone="secondary" icon="image-outline"
            label={`عرض الصورة ${index + 1}`} disabled={online === false} onPress={() => setPreview(filename)} />)}
          <AppText variant="caption" color={colors.muted}>
            {new Date(item.at).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })}
            {own && item.read ? ' · مقروءة' : ''}
          </AppText>
        </Pressable>;
      }} />
    <View style={styles.content}>
      {failure && <AppText accessibilityRole="alert" color={colors.danger}>{failure}</AppText>}
      {details.data?.closed ? <AppText>المحادثة مغلقة.</AppText> : blocked ? <AppText>ألغِ حظر هذا المستخدم لإرسال الرسائل.</AppText> : <>
      <View style={styles.attachments}>
        {attachments.map((image, index) => <Pressable key={image.uri + index}
          accessibilityRole="button" accessibilityLabel={`إزالة المرفق ${index + 1}`} disabled={waiting || picking}
          onPress={() => setAttachments((current) => current.filter((_, position) => position !== index))}>
          <Image source={{ uri: image.uri }} style={styles.thumbnail} />
          <AppText variant="caption">إزالة</AppText>
        </Pressable>)}
      </View>
      <MessageComposer text={draft} onChange={setDraft} maxLength={1600} sending={waiting} picking={picking}
        attachmentsDisabled={attachments.length >= 5} attach={() => void pickAttachments()}
        sendDisabled={online === false || (!draft.trim() && !attachments.length) || query.isError}
        send={() => void send()} />
      </>}
    </View>
    </KeyboardAvoidingView>
    {sale && <AppModal open title="إتمام البيع" onClose={() => { if (!working) { setSale(null); setFailure(''); } }}>
      <AppInput label="السعر النهائي المتفق عليه" value={sale.price} keyboardType="decimal-pad" editable={!working}
        onChangeText={(price) => setSale({ ...sale, price })} />
      <AppOptionPicker label="العملة" value={sale.currency} allowEmpty={false} disabled={working}
        options={saleCurrencies} change={(currency) => setSale({ ...sale, currency })} />
      {!!failure && <AppText accessibilityRole="alert" color={colors.danger}>{failure}</AppText>}
      <AppButton label="تأكيد البيع والإغلاق" loading={working} disabled={online === false} onPress={() => void completeSale()} />
    </AppModal>}
    {options && details.data && <AppModal open sheet title="خيارات المحادثة" onClose={() => { if (!working) setOptions(false); }}>
      <AppNavRow action icon="pin-outline" label={details.data.pinned ? 'إلغاء التثبيت' : 'تثبيت المحادثة'} disabled={working}
        onPress={() => void act(details.data?.pinned ? 'unpin' : 'pin')} />
      <AppNavRow action icon="notifications-off-outline" label={details.data.muted ? 'إلغاء الكتم' : 'كتم المحادثة'} disabled={working}
        onPress={() => void act(details.data?.muted ? 'unmute' : 'mute')} />
      {counterpart && blocks.isError && !blocks.data && <ErrorState title="تعذّر التحقق من الحظر"
        description="أعد تحميل حالة الحظر لإدارتها." onRetry={online === false ? undefined : () => void blocks.refetch()} />}
      {counterpart && blocks.data && <AppNavRow action danger={!blocked} icon="ban-outline" label={blocked ? 'إلغاء الحظر' : 'حظر المستخدم'} disabled={working}
        onPress={() => {
          if (blocked) { void act('unblock'); return; }
          Alert.alert('حظر المستخدم', 'هل تريد حظر هذا المستخدم وإيقاف التواصل معه؟', [
            { text: 'إلغاء', style: 'cancel' }, { text: 'حظر', style: 'destructive', onPress: () => void act('block') },
          ]);
        }} />}
      {counterpart && <AppNavRow action danger icon="flag-outline" label="الإبلاغ عن المستخدم" disabled={working}
        onPress={() => { setOptions(false); setReport({ id: counterpart, seller: true }); }} />}
      {details.data.adId &&
        <AppNavRow action danger icon="flag-outline" label="الإبلاغ عن الإعلان" disabled={working}
          onPress={() => { const adId = details.data?.adId; if (adId) { setOptions(false); setReport({ id: adId, seller: false }); } }} />
      }
      <AppNavRow action danger icon="eye-off-outline" label="إخفاء المحادثة من قائمتي" disabled={working} onPress={() => void act('hide')} />
    </AppModal>}
    {report && <AdReportForm id={report.id} seller={report.seller} closeConversationReport={() => setReport(null)} />}
    {hiddenMessage && <AppModal open title="إخفاء الرسالة من المحادثة لديك؟"
      onClose={() => { if (!working) setHiddenMessage(''); }}>
      <AppButton label="إخفاء الرسالة" loading={working} onPress={() => void act('message')} />
    </AppModal>}
    {preview && <AttachmentPreview key={preview} conversationId={id} filename={preview} userId={userId}
      close={() => setPreview('')} />}
  </SafeAreaView>;
}

function AttachmentPreview({ conversationId, filename, userId, close }: {
  conversationId: string; filename: string; userId: string; close: () => void;
}) {
  const { session } = useAuth();
  const image = useQuery({
    queryKey: ['private', 'native', userId, 'attachment', conversationId, filename],
    retry: false, gcTime: 0, queryFn: ({ signal }) => session.read((token) => api.conversationImage(conversationId, filename, token, signal)),
  });
  return <AppModal open title="مرفق المحادثة" onClose={close}>
    {image.data ? <Image source={{ uri: image.data }} style={styles.preview} resizeMode="contain" accessible
      accessibilityLabel="صورة مرفقة بالمحادثة" /> : image.isPending ? <LoadingState />
      : <ErrorState title="المرفق غير متاح" description="تحقق من الاتصال ثم أعد المحاولة." onRetry={() => void image.refetch()} />}
  </AppModal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.sm, padding: space.lg },
  filters: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  inboxRow: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  inboxMeta: { alignItems: 'flex-end', gap: space.xs },
  inboxFlags: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  threadHeader: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  listingContext: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.sm,
    paddingHorizontal: space.sm, borderWidth: 1, borderRadius: radius.control },
  emptyThread: { flexGrow: 1, justifyContent: 'center' },
  emptyCopy: { textAlign: 'center' },
  threadTitle: { flex: 1 },
  threadIcon: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  bubble: { gap: space.xs, padding: space.md, borderRadius: radius.card },
  attachments: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumbnail: { width: 52, height: 42, borderRadius: radius.control },
  preview: { width: '100%', height: 280 },
});
