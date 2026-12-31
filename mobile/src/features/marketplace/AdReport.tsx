import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppText } from '../../components/AppText';
import { useDataState } from '../../data/DataProvider';

const categories = [
  { label: 'محتوى الإعلان', reasons: ['لغة غير لائقة', 'قسم خاطئ', 'إعلان مكرر'] },
  { label: 'مخالفات', reasons: ['سلعة ممنوعة', 'محتوى غير قانوني'] },
  { label: 'احتيال', reasons: ['إعلان وهمي', 'سعر مضلل'] },
  { label: 'الصور', reasons: ['جودة رديئة', 'صور غير متعلقة بالسلعة', 'صور مخلة'] },
];
const sellerCategories = [
  { id: 'treatment', label: 'سوء تعامل', reasons: ['إهانات', 'قلة أدب'] },
  { id: 'fraud', label: 'احتيال', reasons: ['نصب', 'حساب وهمي'] },
  { id: 'violations', label: 'مخالفات', reasons: ['مخالفة سياسة المنصة'] },
  { id: 'behavior', label: 'سلوك غير مرغوب', reasons: ['سبام (إزعاج)', 'تحرش'] },
];

export function AdReport({ id, seller = false }: { id: string; seller?: boolean }) {
  const { state } = useAuth();
  return <AdReportForm key={state.kind === 'authenticated' ? state.user.id : state.kind} id={id} seller={seller} />;
}

export function AdReportForm({ id, seller, closeConversationReport }: {
  id: string; seller: boolean; closeConversationReport?: () => void;
}) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const sending = useRef(false);
  const title = seller ? closeConversationReport ? 'الإبلاغ عن المستخدم' : 'الإبلاغ عن البائع' : 'الإبلاغ عن الإعلان';
  const options = seller ? sellerCategories : categories.map((item) => ({ ...item, id: item.label }));

  const submit = async () => {
    if (sending.current || online === false || !category || !reason) return;
    sending.current = true;
    setWaiting(true);
    setMessage('');
    try {
      const submitReport = seller ? api.reportSeller : api.reportAd;
      const reportedCategory = closeConversationReport ? options.find((item) => item.id === category)?.label : category;
      if (!reportedCategory) return;
      await session.mutate((token, signal) => submitReport(id, { category: reportedCategory, reason, details: details.trim() }, token, signal));
      setDone(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذّر إرسال البلاغ.');
    } finally {
      setWaiting(false);
      sending.current = false;
    }
  };

  return <>
    {!closeConversationReport && <AppButton layout="compact" label={title} icon="flag-outline" tone="secondary" onPress={() => {
      if (state.kind !== 'authenticated') { router.push('/account'); return; }
      setOpen(true);
    }} />}
    {(open || closeConversationReport) && state.kind === 'authenticated' && <AppModal open title={title}
      onClose={() => { if (!sending.current) { if (closeConversationReport) closeConversationReport(); else setOpen(false); } }}>
      {done ? <AppText accessibilityRole="alert">تم إرسال البلاغ.</AppText> : <>
        <AppText variant="label">سبب البلاغ</AppText>
        {options.map((item) => <AppButton key={item.id} label={item.label} disabled={waiting}
          tone={category === item.id ? 'primary' : 'secondary'} onPress={() => { setCategory(item.id); setReason(''); }} />)}
        {options.filter((item) => item.id === category)
          .flatMap((item) => !seller || closeConversationReport ? [...item.reasons, 'أخرى'] : item.reasons).map((item) =>
          <AppButton key={item} label={item} disabled={waiting}
            tone={reason === item ? 'primary' : 'secondary'} onPress={() => setReason(item)} />)}
        {reason && <AppInput label="تفاصيل إضافية" multiline maxLength={1000}
          value={details} onChangeText={setDetails} editable={!waiting} />}
        {message && <AppText accessibilityRole="alert">{message}</AppText>}
        <AppButton label="إرسال البلاغ" onPress={() => void submit()} loading={waiting}
          disabled={!reason || online === false} />
      </>}
    </AppModal>}
  </>;
}
