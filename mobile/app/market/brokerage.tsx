import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Share } from 'react-native';
import { api } from '../../src/api/api';
import { ApiError } from '../../src/api/errors';
import { useAuth } from '../../src/auth/AuthProvider';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppInput } from '../../src/components/AppInput';
import { AppModal } from '../../src/components/AppModal';
import { AppOptionPicker } from '../../src/components/AppOptionPicker';
import { AppScreen } from '../../src/components/AppScreen';
import { AppText } from '../../src/components/AppText';
import { LoadingState } from '../../src/components/ScreenStates';
import { useBrokerageAvailability } from '../../src/features/marketplace/brokerageAvailability';

const tabs = {
  'campaigns': 'حملات الوساطة', 'memberships/my': 'عضوياتي', 'deals/my': 'صفقاتي',
  'achievements/my': 'إنجازاتي', 'badges/my': 'شاراتي', 'profiles/me': 'ملف الوسيط', 'complaints/my': 'الشكاوى',
} as const;
type Tab = keyof typeof tabs;
type Row = Record<string, unknown>;
type Feedback = { kind: 'complaints' | 'reviews'; dealId: string; parties: { id: string; name: string; userId: string }[] };
const object = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const label = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const stateLabels: Record<string, string> = {
  ACTIVE: 'نشط', INACTIVE: 'غير نشط', APPROVED: 'مقبول', AUTO_ACTIVE: 'نشط تلقائيًا', REQUEST_SENT: 'قيد المراجعة',
  REJECTED: 'مرفوض', WITHDRAWN: 'منسحب', CREATED: 'جديدة', COMPLETED: 'مكتملة', CANCELLED: 'ملغاة',
  BROKER_CONFIRMED: 'أكد الوسيط', BUYER_CONFIRMED: 'أكد المشتري',
  PENDING_BROKER_CONFIRM: 'بانتظار تأكيد الوسيط', PENDING_BUYER_CONFIRM: 'بانتظار تأكيد المشتري', CONFIRMED: 'مؤكدة',
};

export default function BrokerageScreen() {
  const router = useRouter();
  const { state } = useAuth();
  const status = useBrokerageAvailability();
  if (status.offline) return <AppScreen><AppText>اتصل بالإنترنت للتحقق من إتاحة الوساطة.</AppText></AppScreen>;
  if (status.isPending || state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  if (status.isError) return <AppScreen><AppButton label="أعد التحقق من إتاحة الوساطة" onPress={() => void status.refetch()} /></AppScreen>;
  if (!status.data) return <AppScreen><AppText>الوساطة غير متاحة حاليًا.</AppText></AppScreen>;
  if (state.kind !== 'authenticated') return <AppScreen><AppButton label="سجّل الدخول إلى حسابك" onPress={() => router.push('/account')} /></AppScreen>;
  return <BrokerageAccount key={state.user.id} userId={state.user.id} seller={state.user.canManageListingPublication === true} />;
}

function BrokerageAccount({ userId, seller }: { userId: string; seller: boolean }) {
  const { session } = useAuth();
  const router = useRouter();
  const cache = useQueryClient();
  const [tab, setTab] = useState<Tab>('campaigns');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [feedback, setFeedback] = useState<Feedback>();
  const [partyId, setPartyId] = useState('');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState('5');
  const lock = useRef(false);
  const scope = ['private', 'native', userId, 'brokerage'] as const;
  const paginated = ['campaigns', 'memberships/my', 'deals/my', 'complaints/my'].includes(tab);
  const path = tab === 'campaigns' ? `campaigns?state=ACTIVE&page=${page}` : paginated ? `${tab}?page=${page}` : tab;
  const query = useQuery({ queryKey: [...scope, path], queryFn: ({ signal }) => session.read((token) => api.brokerageRead(path, token, signal)) });
  const rows = Array.isArray(query.data) ? query.data : tab === 'campaigns'
    ? (Array.isArray(query.data?.items) ? query.data.items.map(object) : []) : query.data ? [query.data] : [];

  async function act(path: string, body: object = {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.brokerageAction(path, body, token, signal));
      if (path.endsWith('/join')) { setTab('memberships/my'); setPage(1); }
      if (path === 'evidence') { setReferralCode(''); Alert.alert('تم تسجيل رمز الإحالة'); }
      if (path === 'complaints' || path === 'reviews') { setFeedback(undefined); Alert.alert('تم الإرسال للمراجعة'); }
      await cache.invalidateQueries({ queryKey: scope });
    } catch (failure) { setError(failure instanceof ApiError ? failure.message : 'تعذّر تنفيذ الإجراء.'); }
    finally { lock.current = false; setBusy(false); }
  }

  function openFeedback(kind: Feedback['kind'], dealId: string, row: Row) {
    const parties = [
      { id: 'SELLER', name: 'البائع', userId: label(object(row.sellerId)._id) },
      { id: 'BROKER', name: 'الوسيط', userId: label(object(object(row.brokerProfileId).userId)._id) },
      { id: 'BUYER', name: 'المشتري', userId: label(object(row.buyerId)._id) },
    ].filter((party) => party.userId && party.userId !== userId && (kind === 'complaints' || party.id !== 'BUYER'));
    setPartyId(parties[0]?.id ?? ''); setComment(''); setRating('5'); setError('');
    setFeedback({ kind, dealId, parties });
  }

  return <AppScreen>
    <AppText variant="title" accessibilityRole="header">الوساطة</AppText>
    {seller && <AppButton label="إدارة حملاتي" tone="secondary" onPress={() => router.push('/market/brokerage-seller')} />}
    {(Object.keys(tabs) as Tab[]).map((section) => <AppButton key={section} label={tabs[section]} tone={tab === section ? 'primary' : 'secondary'}
      disabled={busy} onPress={() => { setTab(section); setPage(1); setError(''); }} />)}
    {query.isPending && <LoadingState />}
    {query.isError && <AppButton label="إعادة تحميل البيانات" onPress={() => void query.refetch()} />}
    {error !== '' && <AppText accessibilityRole="alert">{error}</AppText>}
    {tab === 'campaigns' && <AppInput label="رمز إحالة الوسيط (اختياري)" value={referralCode} onChangeText={setReferralCode} maxLength={24} editable={!busy} />}
    {query.isSuccess && !rows.length && <AppText>لا توجد نتائج.</AppText>}
    {rows.map((row, index) => {
      const campaign = tab === 'campaigns' ? row : object(row.campaignId);
      const ad = object(tab === 'deals/my' ? row.adId : campaign.adId);
      const adId = label(ad._id);
      const id = label(row._id);
      const status = label(row.state);
      const code = ['APPROVED', 'AUTO_ACTIVE', 'ACTIVE'].includes(status) ? label(row.referralCode) : '';
      const link = code ? label(row.referralLink) : '';
      const isBroker = object(object(row.brokerProfileId).userId)._id === userId;
      const isBuyer = object(row.buyerId)._id === userId;
      const isSeller = object(row.sellerId)._id === userId;
      return <AppCard key={id || index}>
        <AppText variant="subtitle">{label(ad.title) || label(row.name) || label(row.title) || tabs[tab]}</AppText>
        {status !== '' && <AppText>{stateLabels[status] ?? status}</AppText>}
        {tab === 'complaints/my' && <AppText>{label(row.reason)}</AppText>}
        {typeof campaign.rewardValue === 'number' && <AppText>المكافأة {campaign.rewardValue}{campaign.rewardType === 'PERCENTAGE' ? '%' : ` ${label(campaign.rewardCurrency)}`}</AppText>}
        {code !== '' && <AppText selectable>{code}</AppText>}
        {code !== '' && <AppButton label="مشاركة الإحالة" tone="secondary" onPress={() => void Share.share({ message: link || code }).catch(() => setError('تعذّرت المشاركة.'))} />}
        {/^[a-f\d]{24}$/i.test(adId) && <AppButton label="عرض الإعلان" tone="secondary" onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: adId } })} />}
        {tab === 'campaigns' && status === 'ACTIVE' && id && <AppButton label="الانضمام" disabled={busy} onPress={() => void act(`campaigns/${id}/join`)} />}
        {tab === 'campaigns' && adId && /^[a-z\d]{1,24}$/i.test(referralCode.trim()) && <AppButton label="تسجيل الرمز لهذا الإعلان" tone="secondary" disabled={busy}
          onPress={() => void act('evidence', { adId, type: 'REFERRAL_CODE_ENTERED', referralCode: referralCode.trim() })} />}
        {tab === 'memberships/my' && id && ['APPROVED', 'ACTIVE', 'AUTO_ACTIVE', 'REQUEST_SENT'].includes(status) && <AppButton label="انسحاب" tone="secondary" disabled={busy}
          onPress={() => Alert.alert('الانسحاب من الحملة', 'هل تريد الانسحاب؟', [{ text: 'إلغاء', style: 'cancel' }, { text: 'انسحاب', onPress: () => void act(`memberships/${id}/withdraw`) }])} />}
        {tab === 'profiles/me' && status === 'INACTIVE' && <AppButton label="تفعيل ملف الوسيط" disabled={busy} onPress={() => void act('profiles/me/activate')} />}
        {tab === 'deals/my' && typeof row.finalAdPrice === 'number' && <AppText>السعر النهائي {row.finalAdPrice} {label(row.finalAdCurrency)}</AppText>}
        {tab === 'deals/my' && isBroker && status === 'PENDING_BROKER_CONFIRM' && <AppButton label="تأكيد الوسيط" disabled={busy} onPress={() => void act(`deals/${id}/confirm-broker`)} />}
        {tab === 'deals/my' && isBuyer && status === 'PENDING_BUYER_CONFIRM' && <AppButton label="تأكيد المشتري" disabled={busy}
          onPress={() => Alert.alert('تأكيد الصفقة', 'هل تؤكد إتمام الصفقة؟', [{ text: 'إلغاء', style: 'cancel' }, { text: 'تأكيد', onPress: () => void act(`deals/${id}/confirm-buyer`) }])} />}
        {tab === 'deals/my' && (isBuyer || isSeller || isBroker) && <AppButton label="تقديم شكوى" tone="secondary" disabled={busy} onPress={() => openFeedback('complaints', id, row)} />}
        {tab === 'deals/my' && (isBuyer || isSeller) && status === 'CONFIRMED' && <AppButton label="إرسال تقييم" tone="secondary" disabled={busy} onPress={() => openFeedback('reviews', id, row)} />}
      </AppCard>;
    })}
    {page > 1 && <AppButton label="الصفحة السابقة" tone="secondary" disabled={busy} onPress={() => setPage(page - 1)} />}
    {paginated && rows.length === 20 && <AppButton label="الصفحة التالية" tone="secondary" disabled={busy} onPress={() => setPage(page + 1)} />}
    {feedback && <AppModal open title={feedback.kind === 'complaints' ? 'تقديم شكوى' : 'تقييم الصفقة'} onClose={() => { if (!busy) setFeedback(undefined); }}>
      <AppOptionPicker label="اختر الطرف" options={feedback.parties} value={partyId} change={setPartyId} disabled={busy} allowEmpty={false} />
      {feedback.kind === 'reviews' && <AppOptionPicker label="التقييم" options={['1', '2', '3', '4', '5'].map((id) => ({ id, name: `${id} من 5` }))} value={rating} change={setRating} disabled={busy} allowEmpty={false} />}
      <AppInput label={feedback.kind === 'complaints' ? 'سبب الشكوى' : 'نص التقييم'} value={comment} onChangeText={setComment} maxLength={1000} multiline editable={!busy} />
      {error !== '' && <AppText accessibilityRole="alert">{error}</AppText>}
      <AppButton label="إرسال" disabled={busy || !partyId || comment.trim().length < 10} onPress={() => {
        const party = feedback.parties.find(({ id }) => id === partyId);
        if (!party) return;
        void act(feedback.kind, feedback.kind === 'complaints'
          ? { dealId: feedback.dealId, againstUserId: party.userId, againstParty: party.id, reason: comment.trim() }
          : { dealId: feedback.dealId, subjectId: party.userId, subjectType: party.id, rating: Number(rating), text: comment.trim() });
      }} />
    </AppModal>}
  </AppScreen>;
}
