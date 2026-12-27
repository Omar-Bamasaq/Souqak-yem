import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { api } from '../../api/api';
import { label } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const statuses: Record<string, string> = { draft: 'مسودة', rejected: 'مرفوض', pending_review: 'قيد المراجعة', scheduled: 'مجدول',
  live: 'جارٍ', ended: 'منتهٍ', cancelled: 'ملغى', awaiting_confirmation: 'بانتظار تأكيد الطرفين', completed: 'تمت الصفقة', disputed: 'بلاغ قيد المراجعة' };
const translate = (status: unknown) => statuses[label(status)] ?? label(status);

export function MyAuctions() {
  const router = useRouter();
  const { online } = useDataState();
  const { state, session } = useAuth();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const enabled = online !== false && !!user;
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState('');
  const [report, setReport] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const active = useRef(false);
  const listing = useQuery({ queryKey: ['private', 'native', user, 'auctions', page], enabled,
    queryFn: ({ signal }) => session.read((token) => api.ownAuctions(page, token, signal)) });
  async function mutate(id: string, action: 'cancel' | 'confirm' | 'report', detail = '') {
    if (active.current || !enabled) return;
    active.current = true;
    setBusy(id);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.actOnAuction(id, action, detail, token, signal));
      setReport(''); setReason('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء.'); }
    finally { await listing.refetch(); active.current = false; setBusy(''); }
  }
  function confirm(id: string, action: 'cancel' | 'confirm', title: string) {
    Alert.alert(title, 'هل تريد المتابعة؟', [{ text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => void mutate(id, action) }]);
  }
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title" accessibilityRole="header">مزاداتي</AppText>
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : !enabled ? <AppText>يلزم الاتصال ببيانات المزادات.</AppText> : <>
      {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
      <AppButton label="إنشاء مزاد" onPress={() => router.push('/market/auction-editor')} />
      {listing.isPending ? <LoadingState /> : listing.isError ? <ErrorState title="تعذر تحميل مزاداتك" description="حاول مرة أخرى." onRetry={() => void listing.refetch()} /> : !listing.data.items.length ? <AppText>لا توجد مزادات في هذه الصفحة.</AppText> : null}
      {listing.data?.items.map((item) => {
        const id = label(item.id);
        const seller = item.participantRole === 'seller';
        const winner = asRecord(item.winner);
        const ended = item.status === 'ended' && !!winner;
        const contact = label(seller ? winner?.phone : item.sellerContact);
        const phone = /^\+?[0-9 ()-]{6,24}$/.test(contact) ? contact.replace(/[^+\d]/g, '') : '';
        const confirmed = seller ? item.sellerConfirmedAt : item.winnerConfirmedAt;
        const pending = ended && item.saleStatus === 'awaiting_confirmation';
        const disabled = !!busy || listing.isError;
        return <AppCard key={id}>
          <AppText variant="subtitle">{label(item.title)}</AppText>
          <AppText>{translate(item.status)} · {label(item.currentPrice)} {label(item.currency)} · العروض {String(item.bidCount ?? 0)}</AppText>
          {label(item.rejectionReason) ? <AppText>{label(item.rejectionReason)}</AppText> : null}
          {seller && <AppButton label={['draft', 'rejected'].includes(label(item.reviewStatus)) ? 'تعديل بيانات المزاد' : 'عرض بيانات المراجعة'} tone="secondary" disabled={disabled}
            onPress={() => router.push({ pathname: '/market/auction-editor', params: { id } })} />}
          {item.status === 'scheduled' || item.status === 'live' ? <AppButton label="عرض المزاد" tone="secondary" onPress={() => router.push({ pathname: '/market/auction/[id]', params: { id } })} /> : null}
          {seller && (item.status === 'draft' || (item.status === 'scheduled' && Date.parse(label(item.startAt)) > Date.now())) ?
            <AppButton label="إلغاء المزاد" tone="secondary" disabled={disabled} onPress={() => confirm(id, 'cancel', 'إلغاء المزاد')} /> : null}
          {ended ? <>
            <AppText>{seller ? `الفائز ${label(winner?.name)}` : 'أنت الفائز بالمزاد.'}</AppText>
            <AppText>{translate(item.saleStatus)}</AppText>
            {confirmed ? <AppText>سُجّل تأكيدك للصفقة.</AppText> : null}
            {phone ? <AppButton label={seller ? 'الاتصال بالفائز' : 'الاتصال بالبائع'} tone="secondary" onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => setMessage('تعذر فتح الاتصال.'))} /> : null}
            {pending && !confirmed ? <AppButton label="تأكيد إتمام الصفقة" disabled={disabled} onPress={() => confirm(id, 'confirm', 'تأكيد إتمام الصفقة')} /> : null}
            {pending && report !== id ? <AppButton label="الإبلاغ عن مشكلة" tone="secondary" disabled={disabled} onPress={() => { setReason(''); setReport(id); }} /> : null}
            {pending && report === id ? <>
              <AppInput label="تفاصيل المشكلة" value={reason} maxLength={1000} onChangeText={setReason} />
              <AppButton label="إلغاء كتابة البلاغ" tone="secondary" disabled={disabled}
                onPress={() => { setReport(''); setReason(''); }} />
              <AppButton label="إرسال البلاغ" disabled={disabled || reason.trim().length < 3} loading={busy === id} onPress={() => void mutate(id, 'report', reason.trim())} />
            </> : null}
            {label(item.disputeReason) ? <AppText>{label(item.disputeReason)}</AppText> : null}
          </> : null}
        </AppCard>;
      })}
      {page > 1 ? <AppButton label="السابق" tone="secondary" disabled={!!busy} onPress={() => setPage(page - 1)} /> : null}
      {typeof listing.data?.totalPages === 'number' && page < listing.data.totalPages ? <AppButton label="التالي" tone="secondary" disabled={!!busy} onPress={() => setPage(page + 1)} /> : null}
    </>}
  </AppScreen>;
}
