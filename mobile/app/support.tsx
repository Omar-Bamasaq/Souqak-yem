import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { api } from '../src/api/api';
import { useAuth } from '../src/auth/AuthProvider';
import { AppButton } from '../src/components/AppButton';
import { AppCard } from '../src/components/AppCard';
import { MessageComposer } from '../src/components/MessageComposer';
import { AppModal } from '../src/components/AppModal';
import { AppScreen } from '../src/components/AppScreen';
import { AppSubpageHeading } from '../src/components/AppSubpageHeading';
import { AppText } from '../src/components/AppText';
import { LoadingState } from '../src/components/ScreenStates';
import { useAppTheme } from '../src/design/theme';
import { radius, size, space } from '../src/design/tokens';
import { supportMessagesKey } from '../src/features/messages/realtime';
import { appendImages, type SelectedImage } from '../src/storage/upload-images';

export default function SupportScreen() {
  const { state } = useAuth();
  const router = useRouter();
  if (state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  if (state.kind === 'authenticated') return <SupportConversation key={state.user.id} userId={state.user.id} />;
  return <AppScreen><AppText>سجّل الدخول للتواصل مع الدعم.</AppText><AppButton label="الحساب" onPress={() => router.replace('/account')} /></AppScreen>;
}

function SupportConversation({ userId }: { userId: string }) {
  const { session, liveMessages } = useAuth();
  const { colors } = useAppTheme();
  const cache = useQueryClient();
  const [text, setText] = useState('');
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [active, setActive] = useState(true);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showFaqs, setShowFaqs] = useState(false);
  const lock = useRef(false);
  const key = supportMessagesKey(userId);
  const faqs = useQuery({ queryKey: ['private', 'native', userId, 'support', 'faqs'], queryFn: ({ signal }) => session.read((token) => api.supportFaqs(token, signal)) });
  const messages = useQuery({ queryKey: key, enabled: active, refetchInterval: liveMessages ? false : 15_000, queryFn: ({ signal }) => session.read((token) => api.supportMessages(token, signal)) });

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch { setError('تعذّر تنفيذ الطلب. حاول مرة أخرى.'); }
    finally { lock.current = false; setBusy(false); }
  }

  const composer = active ? <View style={styles.composer}>
    {error !== '' && <AppText accessibilityRole="alert">{error}</AppText>}
    {images.length > 0 && <AppButton layout="compact" label="إزالة الصور المختارة" tone="secondary" disabled={busy} onPress={() => setImages([])} />}
    <MessageComposer text={text} onChange={setText} maxLength={2000} sending={busy}
      attachmentLabel={`اختيار الصور (${images.length}/5)`}
      sendDisabled={!text.trim() && !images.length} attach={() => void run(async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 5 });
        if (!result.canceled) setImages(result.assets.slice(0, 5));
      })} send={() => void run(async () => {
        const form = new FormData();
        form.append('text', text.trim());
        await appendImages(form, images);
        await session.mutate((token, signal) => api.sendSupportMessage(form, token, signal));
        setText(''); setImages([]);
        await cache.invalidateQueries({ queryKey: key, exact: true });
      })} />
  </View> : null;

  return (
    <AppScreen compact standalone footer={composer} header={<AppSubpageHeading title="الدعم الفني" fallback="/messages" />}>
      <AppButton layout="compact" label="الأسئلة الشائعة" icon="help-circle-outline" tone="secondary" onPress={() => setShowFaqs(true)} />
      {showFaqs && <AppModal open title="الأسئلة الشائعة" onClose={() => setShowFaqs(false)}>
        {faqs.isPending && <LoadingState />}
        {faqs.isSuccess && !faqs.data.length && <AppText>لا توجد أسئلة شائعة حاليًا.</AppText>}
        {faqs.data?.map((faq) => <AppCard key={String(faq._id)}><AppText variant="label">{String(faq.question ?? '')}</AppText><AppText>{String(faq.answer ?? '')}</AppText></AppCard>)}
        {faqs.isError && <AppButton label="إعادة تحميل الأسئلة الشائعة" onPress={() => void faqs.refetch()} />}
      </AppModal>}
      {active && messages.isPending && <LoadingState />}
      {active && messages.isError && <AppButton label="إعادة تحميل المحادثة" onPress={() => void messages.refetch()} />}
      {active && messages.isSuccess && !messages.data.length && <AppText color={colors.muted}>أرسل رسالة لبدء المحادثة مع الدعم.</AppText>}
      {active && messages.data?.map((message) => <View key={String(message._id)} style={[styles.bubble, {
        alignSelf: message.senderRole === 'user' ? 'flex-start' : 'flex-end',
        backgroundColor: message.senderRole === 'user' ? colors.tint : colors.surface, borderColor: colors.border,
      }]}>
        <AppText variant="caption" color={colors.muted}>{message.senderRole === 'user' ? 'أنت' : 'الدعم الفني'}</AppText>
        <AppText>{String(message.text ?? '')}</AppText>
        {Array.isArray(message.images) && message.images.filter((image): image is string => typeof image === 'string').map((image, index) => (
          <AppButton key={image} label={`عرض الصورة ${index + 1}`} tone="secondary" disabled={busy} onPress={() => void run(async () => {
            const filename = image.split('/').pop();
            if (filename) setPreview(await session.read((token) => api.supportAttachment(filename, token)));
          })} />
        ))}
      </View>)}
      {preview !== '' && <AppCard><Image source={{ uri: preview }} resizeMode="contain" style={{ width: '100%', height: 240 }} /><AppButton label="إغلاق الصورة" onPress={() => setPreview('')} /></AppCard>}
      {!active && error !== '' && <AppText accessibilityRole="alert">{error}</AppText>}
      {active ? <>
        <AppButton layout="compact" label="حذف المحادثة" tone="secondary" disabled={busy || !messages.data} onPress={() => Alert.alert('حذف المحادثة', 'هل تريد حذف المحادثة من واجهتك؟', [
          { text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => void run(async () => {
            await cache.cancelQueries({ queryKey: key, exact: true });
            await session.mutate((token, signal) => api.deleteSupportConversation(token, signal));
            setActive(false); setPreview(''); setText(''); setImages([]);
          }) },
        ])} />
      </> : <AppButton label="فتح محادثة الدعم" onPress={() => setActive(true)} />}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  composer: { width: '100%', maxWidth: size.page, gap: space.xs },
  bubble: { maxWidth: '88%', borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: space.xs },
});
