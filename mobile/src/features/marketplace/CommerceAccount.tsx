import { currencyName } from '../../design/display-format';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { amount, label } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppModal } from '../../components/AppModal';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { AppScreen } from '../../components/AppScreen';
import { AppSegmented } from '../../components/AppSegmented';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { WalletWithdrawal } from './WalletWithdrawal';

const status: Record<string, string> = { PENDING: 'قيد الانتظار', COMPLETED: 'مكتملة', FAILED: 'فشلت', AVAILABLE: 'متاحة', FROZEN: 'مجمّدة', PAID: 'مدفوعة', REVERSED: 'مستردة', TOTAL: 'الإجمالي' };

export function CommerceAccount({ referrals = false }: { referrals?: boolean }) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const [page, setPage] = useState(1);
  const [shareError, setShareError] = useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [withdrawalSent, setWithdrawalSent] = useState(false);
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const key = ['private', 'native', userId, referrals ? 'referrals' : 'wallet'];
  const enabled = online !== false && !!userId;
  const checkReferralAvailability = enabled && focused && referrals;
  const referralAvailability = useQuery({
    queryKey: ['public', api.origin, 'referral-program-availability'],
    enabled: checkReferralAvailability,
    queryFn: ({ signal }) => api.referralProgramEnabled(signal),
    refetchInterval: checkReferralAvailability ? 30_000 : false,
  });
  const wallet = useQuery({ queryKey: [...key, 'balance'], enabled: enabled && !referrals,
    queryFn: ({ signal }) => session.read((bearer) => api.wallet(bearer, signal)) });
  const summary = useQuery({ queryKey: [...key, 'summary'], enabled: enabled && referrals,
    queryFn: ({ signal }) => session.read((bearer) => api.referralSummary(bearer, signal)) });
  const history = useQuery({ queryKey: [...key, 'history', page], enabled,
    queryFn: ({ signal }) => session.read((bearer) => referrals ? api.referralCommissions(page, bearer, signal) : api.walletHistory(bearer, signal)) });
  const overview = referrals ? summary : wallet;
  const [showInvitees, setShowInvitees] = useState(false);
  const [walletView, setWalletView] = useState<'history' | 'withdrawals'>('history');
  const invitees = useQuery({ queryKey: [...key, 'invitees'], enabled: enabled && referrals && showInvitees,
    queryFn: ({ signal }) => session.read((token) => api.referralRelationships(token, signal)) });
  const withdrawals = useQuery({ queryKey: [...key, 'withdrawals'], enabled: enabled && !referrals,
    queryFn: ({ signal }) => session.read((bearer) => api.withdrawals(bearer, signal)) });
  const code = label(asRecord(summary.data?.profile)?.referralCode);
  const url = label(summary.data?.referralLink);
  const shareable = referralAvailability.isSuccess && referralAvailability.data &&
    /^https:\/\/souqak-yem\.com\/r\/[A-Za-z0-9_-]+$/.test(url);
  return <AppScreen standalone header={<AppSubpageHeading title={referrals ? 'سفراء سوقك' : 'المحفظة'} fallback="/account" />}>
    {!userId ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : online === false ? <AppText>يلزم الاتصال لعرض بيانات حسابك.</AppText> : <>
      {overview.isPending ? <LoadingState /> : overview.isError ? <ErrorState title="تعذر التحميل" description="حاول مرة أخرى." onRetry={() => void overview.refetch()} /> : null}
      {referrals && summary.data ? <AppCard>
        {referralAvailability.isSuccess && !referralAvailability.data && <AppText>برنامج الإحالات متوقف حاليًا. يمكنك مراجعة سجلك السابق.</AppText>}
        {referralAvailability.isError && <ErrorState title="تعذر التحقق من إتاحة المشاركة"
          description="أعد المحاولة لتحميل إعداد البرنامج." onRetry={() => void referralAvailability.refetch()} />}
        <AppText>رمز الإحالة {code}</AppText>
        <AppText>الإحالات {amount(summary.data.totalReferredUsers)}</AppText>
        <AppText>نسبة العمولة {amount(summary.data.ambassadorCommissionRate)}٪</AppText>
        {Object.entries(asRecord(summary.data.totalsByCurrency) ?? {}).map(([currency, totals]) => <AppText key={currency}>
          {currencyName(currency)} · {Object.entries(asRecord(totals) ?? {}).map(([key, value]) => `${status[key] ?? key} ${amount(value)}`).join(' · ')}
        </AppText>)}
        {shareable ? <AppButton label="مشاركة رابط الإحالة" onPress={() => { setShareError(false); void Share.share({ message: url }).catch(() => setShareError(true)); }} /> : null}
        {shareError ? <AppText accessibilityRole="alert">تعذرت المشاركة.</AppText> : null}
      </AppCard> : null}
      {referrals ? <>
        <AppButton label={showInvitees ? 'إخفاء سجل المدعوين' : 'سجل المدعوين'} tone="secondary" onPress={() => setShowInvitees(!showInvitees)} />
        {showInvitees ? invitees.isPending ? <LoadingState /> : invitees.isError ? <ErrorState title="تعذر تحميل المدعوين" description="حاول مرة أخرى." onRetry={() => void invitees.refetch()} /> : invitees.data.length ? invitees.data.map((row) => <AppCard key={label(row._id)}>
          <AppText>{label(asRecord(row.referredUserId)?.name) || 'حساب مدعو'}</AppText>
          <AppText>{label(row.createdAt).slice(0, 10)} · {label(row.status) === 'ACTIVE' ? 'نشط' : label(row.status)}</AppText>
        </AppCard>) : <AppText>لا توجد إحالات مسجلة.</AppText> : null}
      </> : null}
      {!referrals && <AppText variant="subtitle" accessibilityRole="header">الأرصدة حسب العملة</AppText>}
      {wallet.data?.map((balance) => <AppCard key={label(balance.currency)} style={{ backgroundColor: colors.tint }}>
        <AppText variant="label" color={colors.selected}>{currencyName(label(balance.currency))}</AppText>
        <View style={styles.balances}>
          <View style={styles.metric}>
            <AppText variant="caption" color={colors.muted}>المتاح</AppText>
            <AppText variant="title" color={colors.selected}>{amount(balance.availableBalance)}</AppText>
          </View>
          <View style={styles.metric}>
            <AppText variant="caption" color={colors.muted}>المعلق</AppText>
            <AppText variant="subtitle">{amount(balance.pendingBalance)}</AppText>
          </View>
        </View>
      </AppCard>)}
      {!referrals ? <>
        <AppButton label="طلب سحب" onPress={() => { setWithdrawalOpen(true); setWithdrawalSent(false); setWalletView('withdrawals'); }} />
        {withdrawalSent ? <AppText accessibilityRole="alert">تم تسجيل طلب السحب.</AppText> : null}
        <AppSegmented label="سجل المحفظة" value={walletView} onChange={setWalletView} options={[
          { value: 'history', label: 'سجل العمليات' }, { value: 'withdrawals', label: 'طلبات السحب' },
        ]} />
        {walletView === 'withdrawals' && <>
          {withdrawals.isPending && <LoadingState />}
          {withdrawals.isError && <ErrorState title="تعذر تحميل طلبات السحب" description="حاول مرة أخرى."
            onRetry={() => void withdrawals.refetch()} />}
          {withdrawals.isSuccess && !withdrawals.data.length && <AppText>لا توجد طلبات سحب.</AppText>}
          {withdrawals.data?.map((row) => <AppCard key={label(row._id)}>
            <AppText variant="subtitle">{amount(row.amount)} {currencyName(label(row.currency))}</AppText>
            <AppText variant="label" color={colors.selected}>{status[label(row.status)] ?? label(row.status)}</AppText>
            <AppText>{label(row.createdAt).slice(0, 10)} {label(row.adminNotes)}</AppText>
          </AppCard>)}
        </>}
        {withdrawalOpen && userId ? <AppModal open title="طلب سحب" onClose={() => setWithdrawalOpen(false)}>
          <WalletWithdrawal userId={userId} balances={wallet.data ?? []} completed={() => {
            setWithdrawalOpen(false); setWithdrawalSent(true);
            void Promise.all([wallet.refetch(), withdrawals.refetch(), history.refetch()]);
          }} />
        </AppModal> : null}
      </> : null}
      {(referrals || walletView === 'history') && <>
      <AppText variant="subtitle" accessibilityRole="header">{referrals ? 'سجل العمولات' : 'سجل العمليات'}</AppText>
      {history.isPending ? <LoadingState /> : history.isError ? <ErrorState title="تعذر تحميل السجل" description="حاول مرة أخرى." onRetry={() => void history.refetch()} /> : history.data?.length === 0 ? <AppText>لا توجد عمليات في هذه الصفحة.</AppText> : null}
      {history.data?.map((row) => <AppCard key={label(row._id)}>
        <AppText variant="subtitle">{amount(referrals ? row.commissionAmount : row.amount)} {currencyName(label(row.currency))}</AppText>
        <AppText>{label(row.description) || label(row.platformRevenueType) || label(row.type)}</AppText>
        <AppText>{status[label(row.status)] ?? label(row.status)} · {label(row.createdAt).slice(0, 10)}</AppText>
      </AppCard>)}
      </>}
      {referrals && page > 1 ? <AppButton label="السابق" tone="secondary" onPress={() => setPage(page - 1)} /> : null}
      {referrals && history.data?.length === 20 ? <AppButton label="التالي" tone="secondary" onPress={() => setPage(page + 1)} /> : null}
    </>}
  </AppScreen>;
}

const styles = StyleSheet.create({
  balances: { flexDirection: 'row', gap: space.md },
  metric: { flex: 1, minWidth: 0 },
});
