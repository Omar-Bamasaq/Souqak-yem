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

export function AdReport({ id }: { id: string }) {
  const { state } = useAuth();
  return <AdReportForm key={state.kind === 'authenticated' ? state.user.id : state.kind} id={id} />;
}

function AdReportForm({ id }: { id: string }) {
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

  const submit = async () => {
    if (sending.current || online === false || !category || !reason) return;
    sending.current = true;
    setWaiting(true);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.reportAd(id, { category, reason, details: details.trim() }, token, signal));
      setDone(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذّر إرسال البلاغ.');
    } finally {
      setWaiting(false);
      sending.current = false;
    }
  };

  return <>
    <AppButton label="الإبلاغ عن الإعلان" icon="flag-outline" tone="secondary" onPress={() => {
      if (state.kind !== 'authenticated') { router.push('/account'); return; }
      setOpen(true);
    }} />
    {open && state.kind === 'authenticated' && <AppModal open title="الإبلاغ عن الإعلان"
      onClose={() => { if (!sending.current) setOpen(false); }}>
      {done ? <AppText accessibilityRole="alert">تم إرسال البلاغ.</AppText> : <>
        <AppText variant="label">سبب البلاغ</AppText>
        {categories.map((item) => <AppButton key={item.label} label={item.label} disabled={waiting}
          tone={category === item.label ? 'primary' : 'secondary'} onPress={() => { setCategory(item.label); setReason(''); }} />)}
        {categories.find((item) => item.label === category)?.reasons.map((item) =>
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
