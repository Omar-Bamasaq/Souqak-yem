import { displayDate } from '../../design/display-format';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import type { decodeAuctionDetail } from '../../api/marketplace';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppText } from '../../components/AppText';
import { useDataState } from '../../data/DataProvider';
import { marketMoney } from './presentation';

export function AuctionDetails({ auction, fresh, now, refresh }: {
  auction: ReturnType<typeof decodeAuctionDetail>; fresh: boolean; now: number; refresh: () => Promise<unknown>;
}) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [verification, setVerification] = useState(false);
  const active = useRef(false);
  const attempt = useRef<{ amount: string; key: string } | null>(null);
  const open = fresh && auction.status === 'live' && now < auction.endAt;
  const valid = /^\d{1,18}(\.\d{1,8})?$/.test(amount.trim());
  async function submit() {
    if (active.current || online === false || Date.now() >= auction.endAt || !open || !valid || state.kind !== 'authenticated') return;
    active.current = true;
    setBusy(true);
    setMessage('');
    setVerification(false);
    const value = amount.trim();
    if (attempt.current?.amount !== value) {
      attempt.current = { amount: value, key: `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` };
    }
    try {
      const key = attempt.current.key;
      await session.mutate((token, signal) => api.placeAuctionBid(auction.id, value, key, token, signal));
      attempt.current = null;
      setAmount('');
      setMessage('سُجل عرضك.');
    } catch (error) {
      setVerification(error instanceof ApiError && error.code === 'AUCTION_VERIFICATION_REQUIRED');
      setMessage(error instanceof Error ? error.message : 'تعذّر تسجيل العرض.');
    } finally { await refresh(); active.current = false; setBusy(false); }
  }
  return <>
    <AppCard>
      {[['السعر الابتدائي', marketMoney(auction.starting, auction.currency)],
        ['الحد الأدنى للزيادة', marketMoney(auction.increment, auction.currency)],
        ['بداية المزاد', auction.startsAt === null ? '' : displayDate(auction.startsAt)],
        ['نهاية المزاد', displayDate(auction.endAt)],
        ['الفئة', auction.category], ['البائع', auction.seller], ['حالة السلعة', auction.condition],
        ['العيوب والملاحظات', auction.defects], ['تفاصيل التسليم', auction.delivery]]
        .map(([label, value]) => value ? <AppText key={label}>{label} · {value}</AppText> : null)}
      {!!auction.winner && <AppText>{auction.winner} · {marketMoney(auction.amount, auction.currency)}</AppText>}
    </AppCard>
    <AppCard>
      <AppText variant="subtitle">سجل العروض{auction.bidCount !== null ? ' · ' + auction.bidCount : ''}</AppText>
      {!auction.bids.length && <AppText>لا توجد عروض.</AppText>}
      {auction.bids.map((bid) => <AppText key={bid.sequence}>
        {bid.label} · {marketMoney(bid.amount, auction.currency)}{bid.at !== null ? ' · ' + displayDate(bid.at) : ''}
      </AppText>)}
    </AppCard>
    {open && <AppCard>
      <AppText>الحد الأدنى للعرض التالي · {marketMoney(auction.minimumBid, auction.currency)}</AppText>
      {state.kind === 'authenticated' ? <>
        <AppInput label="قيمة العرض" value={amount} onChangeText={setAmount} editable={!busy} keyboardType="decimal-pad" maxLength={27} />
        <AppButton label="تقديم عرض" loading={busy} disabled={!valid || online === false} onPress={() =>
          Alert.alert('تأكيد المزايدة', `تقديم عرض بقيمة ${amount.trim()} ${auction.currency ?? ''}؟`, [
            { text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => void submit() },
          ])} />
      </> : <AppButton label="سجّل الدخول للمزايدة" onPress={() => router.push('/account')} />}
    </AppCard>}
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    {verification && <AppButton label="الحساب" tone="secondary" onPress={() => router.push('/account')} />}
  </>;
}
