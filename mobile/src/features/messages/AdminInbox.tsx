import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppModal } from '../../components/AppModal';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

type Message = Awaited<ReturnType<typeof api.adminInbox>>[number];

export function AdminInboxScreen() {
  const { state } = useAuth();
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/messages')} />
    <AppText variant="title" accessibilityRole="header">رسائل الإدارة</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated'
      ? <Inbox key={state.user.id} userId={state.user.id} /> : <AppText>سجّل الدخول لعرض الرسائل.</AppText>}
  </AppScreen>;
}

function Inbox({ userId }: { userId: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const [selected, setSelected] = useState<Message | null>(null);
  const [error, setError] = useState('');
  const key = ['private', 'native', userId, 'admin-inbox'];
  const query = useQuery({ queryKey: key, enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.adminInbox(token, signal)) });
  function open(message: Message) {
    setError('');
    setSelected(message);
    if (message.read || online === false) return;
    void session.mutate((token, signal) => api.readAdminMessage(message.id, token, signal)).then(() =>
      client.setQueryData<Message[]>(key, (items) => items?.map((item) => item.id === message.id ? { ...item, read: true } : item)),
    ).catch(() => setError('تعذّر تحديث حالة القراءة.'));
  }
  return <>
    {query.isError || online === false ? <ErrorState title="تعذّر تحميل رسائل الإدارة" description="تحقق من الاتصال."
      onRetry={online !== false ? () => void query.refetch() : undefined} /> : query.isPending ? <LoadingState />
      : query.data.length ? query.data.map((message) => <AppButton key={message.id} tone="secondary"
        label={message.title + (message.pinned ? ' · مثبتة' : '') + (message.read ? '' : ' · غير مقروءة')}
        onPress={() => open(message)} />) : <AppText>لا توجد رسائل من الإدارة.</AppText>}
    {selected && <AppModal open title={selected.title} onClose={() => setSelected(null)}>
      <AppText>{selected.content}</AppText>
      {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
    </AppModal>}
  </>;
}
