import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api } from '../../api/api';
import { amount, label } from '../../api/commerce';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

export function AccountStatistics() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const id = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({ queryKey: ['private', 'native', id, 'account-statistics'], enabled: !!id && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.accountStatistics(token, signal)) });
  const { ads, orders, wallet, followers, currencyTotals } = query.data ?? {};
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title">الإحصائيات</AppText>
    {!id ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : online === false ? <AppText>يلزم الاتصال لعرض إحصائيات الحساب.</AppText> :
      query.isPending ? <LoadingState /> : query.isError ? <ErrorState title="تعذّر تحميل إحصائيات الحساب" description="تحقق من الاتصال وحاول مرة أخرى." onRetry={() => void query.refetch()} /> : <>
        <AppCard>
          <AppText variant="subtitle">الرصيد المتاح</AppText>
          <AppText>{amount(wallet?.availableBalance)} {label(wallet?.currency)}</AppText>
          <AppText>الرصيد المعلق {amount(wallet?.pendingBalance)} {label(wallet?.currency)}</AppText>
          <AppButton label="المحفظة" tone="secondary" onPress={() => router.push('/market/wallet')} />
        </AppCard>
        <AppCard>
          <AppText variant="subtitle">المبيعات والطلبات</AppText>
          <AppText>الطلبات المكتملة {amount(orders?.completed)} · طلبات الشحن {amount(orders?.escrow)}</AppText>
          {currencyTotals?.map((item) => <AppText key={label(item.currency)}>
            {label(item.currency)} · المبيعات {amount(item.revenue)} · قيد المعالجة {amount(item.pendingRevenue)}
          </AppText>)}
          <AppButton label="طلبات الشراء الآمن" tone="secondary" onPress={() => router.push('/market/secure-orders')} />
        </AppCard>
        <AppCard>
          <AppText variant="subtitle">حالة إعلاناتي</AppText>
          <AppText>المشاهدات {amount(ads?.totalViews)} · المتابعون {amount(followers)}</AppText>
          <AppText>الإجمالي {amount(ads?.total)} · مقبولة {amount(ads?.approved)} · قيد المراجعة {amount(ads?.pending)}</AppText>
          <AppText>مباعة {amount(ads?.sold)} · مرفوضة {amount(ads?.rejected)}</AppText>
          <AppButton label="إدارة الإعلانات" tone="secondary" onPress={() => router.push('/market/my-listings')} />
        </AppCard>
      </>}
  </AppScreen>;
}
