import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { amount, label } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const categories = Object.entries({ GENERAL: 'عام', UI_UX: 'سهولة الاستخدام', PERFORMANCE: 'الأداء', FEATURE_REQUEST: 'اقتراح ميزة', BUG_REPORT: 'الإبلاغ عن خطأ', SUPPORT: 'الدعم' }).map(([id, name]) => ({ id, name }));

export function PlatformReviews() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const [form, setForm] = useState({ rating: 0, comment: '', category: 'GENERAL', isAnonymous: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const enabled = online !== false;
  const reviews = useQuery({ queryKey: ['public', api.origin, 'platform-review-list'], enabled, queryFn: ({ signal }) => api.platformReviews(signal) });
  const stats = useQuery({ queryKey: ['public', api.origin, 'platform-review-stats'], enabled, queryFn: ({ signal }) => api.platformRating(signal) });
  async function submit() {
    if (active.current || !enabled || state.kind !== 'authenticated' || !form.rating) return;
    active.current = true; setBusy(true); setMessage('');
    try {
      await session.mutate((token, signal) => api.submitPlatformReview(form, token, signal));
      setForm({ rating: 0, comment: '', category: 'GENERAL', isAnonymous: false });
      setMessage('أُرسل تقييمك.');
      await Promise.all([reviews.refetch(), stats.refetch()]);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر إرسال التقييم.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title">تقييمات سوقك</AppText>
    {!enabled ? <AppText>يلزم الاتصال لعرض التقييمات وإرسالها.</AppText> : <>
      {stats.data ? <AppText>{amount(stats.data.average)} / 5 · {amount(stats.data.count)} تقييم</AppText> : null}
      {state.kind === 'authenticated' ? <AppCard>
        <AppOptionPicker label="النجوم" value={String(form.rating)} options={[1, 2, 3, 4, 5].map((value) => ({ id: String(value), name: `${value} / 5` }))} disabled={busy} allowEmpty={false} change={(value) => setForm({ ...form, rating: Number(value) })} />
        <AppOptionPicker label="الفئة" options={categories} value={form.category} disabled={busy} allowEmpty={false} change={(category) => setForm({ ...form, category })} />
        <AppInput label="التعليق" multiline maxLength={1000} value={form.comment} editable={!busy} onChangeText={(comment) => setForm({ ...form, comment })} />
        <AppButton label={form.isAnonymous ? '✓ نشر دون الاسم' : 'نشر دون الاسم'} tone="secondary" disabled={busy} onPress={() => setForm({ ...form, isAnonymous: !form.isAnonymous })} />
        <AppButton label="إرسال التقييم" disabled={!form.rating} loading={busy} onPress={() => void submit()} />
      </AppCard> : <AppButton label="سجّل الدخول للتقييم" onPress={() => router.push('/account')} />}
      {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
      {reviews.isError || stats.isError ? <ErrorState title="تعذر تحميل التقييمات" description="حاول مرة أخرى." onRetry={() => void Promise.all([reviews.refetch(), stats.refetch()])} /> : reviews.isPending ? <LoadingState /> : !reviews.data.length ? <AppText>لا توجد تقييمات منشورة.</AppText> : null}
      {reviews.data?.map((row) => <AppCard key={label(row._id)}>
        <AppText variant="subtitle">{label(asRecord(row.userId)?.name)} · {amount(row.rating)} / 5</AppText>
        <AppText>{label(row.comment)}</AppText>
        {row.adminReply ? <AppText>رد سوقك · {label(row.adminReply)}</AppText> : null}
      </AppCard>)}
    </>}
  </AppScreen>;
}
