import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

export function BlockedUsersScreen() {
  const { state } = useAuth();
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title" accessibilityRole="header">المستخدمون المحظورون</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated'
      ? <BlockedUsers key={state.user.id} userId={state.user.id} /> : <AppText>سجّل الدخول لعرض المحظورين.</AppText>}
  </AppScreen>;
}

function BlockedUsers({ userId }: { userId: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'blocks'];
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const query = useQuery({ queryKey: key, enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.blockedProfiles(token, signal)) });
  async function unblock(id: string) {
    if (active.current || online === false) return;
    active.current = true;
    setBusy(id);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.setBlocked(id, false, token, signal));
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّر إلغاء الحظر.'); }
    finally { setBusy(''); active.current = false; }
  }
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    {query.isError || online === false ? <ErrorState title="تعذّر تحميل المحظورين" description="تحقق من الاتصال."
      onRetry={online !== false ? () => void query.refetch() : undefined} /> : query.isPending ? <LoadingState />
      : query.data.length ? query.data.map((account) => <AppCard key={account.id}>
        <AppText variant="label">{account.name || 'حساب سوقك'}</AppText>
        <AppButton label="إلغاء الحظر" tone="secondary" loading={busy === account.id} disabled={!!busy}
          onPress={() => Alert.alert('إلغاء الحظر', 'هل تريد السماح بالتواصل مع هذا المستخدم؟', [
            { text: 'رجوع', style: 'cancel' }, { text: 'إلغاء الحظر', onPress: () => void unblock(account.id) },
          ])} />
      </AppCard>) : <AppText>لا يوجد مستخدمون محظورون.</AppText>}
  </>;
}
