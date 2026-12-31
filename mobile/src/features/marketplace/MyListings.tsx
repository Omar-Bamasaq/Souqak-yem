import { displayDate, displayNumber } from '../../design/display-format';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api/api';
import type { decodeOwnAd } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppInput } from '../../components/AppInput';
import { AppNavRow } from '../../components/AppNavRow';
import { AppButton } from '../../components/AppButton';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { EmptyState } from '../../components/ScreenStates';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { AdCard } from './Cards';

type Listing = ReturnType<typeof decodeOwnAd>;
type Status = Parameters<typeof api.ownAds>[0];
type Operation = Parameters<typeof api.ownAdAction>[1];
const labels = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض', sold: 'مباع', expired: 'منتهي' };
const filters: Status[] = ['', 'pending', 'approved', 'rejected', 'sold'];
const actions = { archive: 'أرشفة', republish: 'إعادة النشر', delete: 'حذف', sold: 'تسجيل البيع' };
const statusText = (value: string) => labels[value as keyof typeof labels] ?? value;

export function MyListingsScreen() {
  const { state } = useAuth();
  const router = useRouter();
  if (state.kind === 'checking') return <AppScreen standalone><LoadingState /></AppScreen>;
  if (state.kind !== 'authenticated') return <AppScreen standalone>
    <AppText>سجّل الدخول لإدارة إعلاناتك.</AppText>
    <AppButton label="الحساب" onPress={() => router.replace('/account')} />
  </AppScreen>;
  return <MyListings key={state.user.id} userId={state.user.id} publication={state.user.canManageListingPublication === true} />;
}

function MyListings({ userId, publication }: { userId: string; publication: boolean }) {
  const router = useRouter();
  const client = useQueryClient();
  const { session } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const [titleSearch, setTitleSearch] = useState('');
  const [status, selectStatus] = useState<Status>('');
  const [pending, setPending] = useState<string>();
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [sale, setSale] = useState<Listing | null>(null);
  const [buyerId, setBuyerId] = useState('');
  const queryKey = ['private', 'native', userId, 'own-listings'];
  const query = useQuery({
    queryKey: [...queryKey, status], enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownAds(status, token, signal)),
  });
  const buyers = useQuery({
    queryKey: [...queryKey, 'sale-buyers', sale?.id], enabled: !!sale && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownAdSaleBuyers(sale?.id ?? '', token, signal)),
  });

  async function change(item: Listing, operation: Operation, buyer?: string) {
    if (submitting.current || online === false) return;
    submitting.current = true;
    setPending(item.id);
    setError('');
    try {
      await session.mutate((token, signal) => api.ownAdAction(item.id, operation, token, signal, buyer));
      if (operation === 'sold') setSale(null);
      await client.invalidateQueries({ queryKey });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذّر تحديث الإعلان.');
    } finally {
      submitting.current = false;
      setPending(undefined);
    }
  }
  function confirm(item: Listing, operation: Operation) {
    if (operation === 'archive' && !item.sold) { void change(item, operation); return; }
    Alert.alert(actions[operation] + ' الإعلان؟', item.title, [
      { text: 'إلغاء', style: 'cancel' },
      { text: actions[operation], style: operation === 'delete' ? 'destructive' : 'default',
        onPress: () => void change(item, operation) },
    ]);
  }

  const searchTerm = titleSearch.trim().toLocaleLowerCase('ar');
  const listings = (query.data ?? []).filter((item) => !searchTerm || item.title.toLocaleLowerCase('ar').includes(searchTerm));
  const selected = listings.find((item) => item.id === menuId);
  const actionsDisabled = online === false || !!pending || query.isError;
  function runAction(action: () => void) {
    setMenuId(null);
    action();
  }
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <FlatList data={listings} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      refreshing={query.isRefetching} onRefresh={() => { if (online !== false) void query.refetch(); }}
      ListHeaderComponent={<>
        <AppSubpageHeading title="إعلاناتي" fallback="/account" />
        <AppButton layout="compact" label="إضافة إعلان" icon="add-outline" onPress={() => router.push('/add')} />
        <AppInput hideLabel label="ابحث في إعلاناتك" placeholder="ابحث في إعلاناتك" icon="search-outline" value={titleSearch}
          onChangeText={setTitleSearch} maxLength={120} />
        <View style={styles.actions}>
          {filters.map((filter) => <AppButton layout="compact" key={filter} label={filter ? statusText(filter) : 'الكل'}
            tone={status === filter ? 'primary' : 'secondary'} onPress={() => selectStatus(filter)} />)}
        </View>
        {error && <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText>}
      </>}
      ListEmptyComponent={query.isError || online === false
        ? <ErrorState title="تعذّر تحميل إعلاناتك" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={online === false ? undefined : () => void query.refetch()} />
        : query.isPending ? <LoadingState /> : searchTerm && query.data?.length ? <View style={styles.actions}>
          <AppText>لا توجد إعلانات بهذا العنوان.</AppText>
          <AppButton label="مسح البحث" tone="secondary" onPress={() => setTitleSearch('')} />
        </View> : <EmptyState title="لا توجد إعلانات في هذه القائمة" description={status ? 'جرّب عرض جميع الحالات.' : 'تظهر إعلاناتك هنا بعد إضافتها.'} icon="pricetags-outline" />}
      renderItem={({ item }) => {
        return <View style={[styles.listing, { backgroundColor: colors.surface }]}>
          {item.status === 'approved' && !item.archived && !item.sold && (item.expiresAt === null || item.expiresAt > Date.now())
            ? <AdCard ad={item} fresh={online !== false && !query.isError} />
            : <AppText variant="subtitle">{item.title}</AppText>}
          <AppText variant="label">{item.archived ? 'مؤرشف' : statusText(item.status)}</AppText>
          {item.publishedAt && <AppText variant="caption">النشر · {displayDate(item.publishedAt, false)}</AppText>}
          {item.expiresAt && <AppText variant="caption">الانتهاء · {displayDate(item.expiresAt, false)}</AppText>}
          {item.views !== null && <AppText variant="caption">المشاهدات · {displayNumber(item.views)}</AppText>}
          <AppButton layout="compact" label="إدارة الإعلان" icon="ellipsis-horizontal" tone="secondary"
            disabled={actionsDisabled} onPress={() => setMenuId(item.id)} />
        </View>;
      }} />
    {selected && <AppModal open sheet title={selected.title} onClose={() => setMenuId(null)}>
      {!selected.sold && !selected.archived && <AppNavRow action label="تعديل" icon="create-outline" disabled={actionsDisabled}
        onPress={() => runAction(() => router.push({ pathname: '/market/edit-listing/[id]', params: { id: selected.id } }))} />}
      {!selected.sold && !selected.archived && selected.status === 'approved' && <AppNavRow action label="ترويج الإعلان"
        icon="megaphone-outline" disabled={actionsDisabled}
        onPress={() => runAction(() => router.push({ pathname: '/market/promotions', params: { ad: selected.id } }))} />}
      {publication && selected.adType === 'sell' && selected.status === 'approved' && !selected.archived && !selected.sold &&
        <AppNavRow action label="تم البيع" icon="checkmark-circle-outline" disabled={actionsDisabled} onPress={() => runAction(() => {
          setError('');
          setBuyerId('');
          setSale(selected);
        })} />}
      {publication && !selected.archived && (selected.status === 'approved' || selected.sold) &&
        <AppNavRow action label={actions.archive} icon="archive-outline" disabled={actionsDisabled}
          onPress={() => runAction(() => confirm(selected, 'archive'))} />}
      {publication && ['rejected', 'expired'].includes(selected.status) &&
        <AppNavRow action label={actions.republish} icon="refresh-outline" disabled={actionsDisabled}
          onPress={() => runAction(() => confirm(selected, 'republish'))} />}
      <AppNavRow action danger label={actions.delete} icon="trash-outline" disabled={actionsDisabled}
        onPress={() => runAction(() => confirm(selected, 'delete'))} />
    </AppModal>}
    {sale && <AppModal open title="تسجيل البيع" onClose={() => { if (!pending) { setSale(null); setError(''); } }}>
      <AppText variant="subtitle">{sale.title}</AppText>
      {online === false ? <AppText>اتصل بالإنترنت للتحقق من المشترين.</AppText>
        : buyers.isError ? <ErrorState title="تعذّر تحميل المشترين" description="أعد المحاولة قبل تسجيل البيع."
          onRetry={() => void buyers.refetch()} />
        : buyers.isPending ? <LoadingState />
        : buyers.data.length > 0 ? <AppOptionPicker label="اختر المشتري" options={buyers.data} value={buyerId}
          allowEmpty={false} disabled={!!pending} change={setBuyerId} />
        : <AppText>لا توجد محادثات مع مشترين لهذا الإعلان. يمكنك تسجيل البيع دون تحديد مشترٍ.</AppText>}
      {!!error && <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText>}
      <AppButton label="تأكيد البيع" loading={!!pending}
        disabled={online === false || !buyers.isSuccess || (buyers.data.length > 0 && !buyerId)}
        onPress={() => void change(sale, 'sold', buyerId || undefined)} />
    </AppModal>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  listing: { padding: space.md, gap: space.sm, borderRadius: radius.card },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
