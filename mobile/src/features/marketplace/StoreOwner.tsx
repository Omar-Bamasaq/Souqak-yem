import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicSlug, type DirectoryType } from '../../api/marketplace';
import type { decodeOwnerProducts, OwnerQuickEdit } from '../../api/store-owner';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { marketMoney } from './presentation';

const statuses: Record<string, string> = {
  active: 'نشط', inactive: 'غير نشط', pending: 'قيد المراجعة', rejected: 'مرفوض', suspended: 'موقوف',
  available: 'متاح', unavailable: 'غير متاح', expired: 'منتهي', sold: 'مباع', archived: 'مؤرشف',
  low: 'مخزون منخفض', discounts: 'مخفّضة',
};
const filters = ['available', 'unavailable', 'pending', 'rejected', 'expired', 'sold', 'archived'];
type Product = ReturnType<typeof decodeOwnerProducts>['products'][number];

export function StoreOwnerScreen() {
  const router = useRouter();
  const { state, stores } = useAuth();
  if (state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  if (state.kind !== 'authenticated') return <AppScreen>
    <AppText>سجّل الدخول لإدارة نشاطك.</AppText>
    <AppButton label="الحساب" onPress={() => router.push('/account')} />
  </AppScreen>;
  return <OwnerChooser key={state.user.id} userId={state.user.id} initial={stores[0] ?? 'store'}
    canArchive={state.user.canManageListingPublication === true} />;
}

function OwnerChooser({ userId, initial, canArchive }: { userId: string; initial: DirectoryType; canArchive: boolean }) {
  const [type, setType] = useState(initial);
  return <AppScreen>
    <AppCard>
    <AppText variant="title" accessibilityRole="header">إدارة النشاط</AppText>
    <View style={styles.actions}>
      <AppButton label="متجري" tone={type === 'store' ? 'primary' : 'secondary'} onPress={() => setType('store')} />
      <AppButton label="مشروع الأسرة" tone={type === 'family-production' ? 'primary' : 'secondary'}
        onPress={() => setType('family-production')} />
    </View>
    </AppCard>
    <OwnerDashboard key={type} userId={userId} type={type} canArchive={canArchive} />
  </AppScreen>;
}

function OwnerDashboard({ userId, type, canArchive }: { userId: string; type: DirectoryType; canArchive: boolean }) {
  const router = useRouter();
  const { session } = useAuth();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const enabled = focused && online !== false;
  const root = ['private', 'native', userId, 'store-owner', type];
  const [showProducts, setShowProducts] = useState(false);
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Product | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [archiving, setArchiving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const archiveFlight = useRef(false);
  const profile = useQuery({ queryKey: [...root, 'profile'], enabled,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const store = profile.data;
  const summary = useQuery({ queryKey: [...root, 'overview'], enabled: enabled && !!store && !showProducts,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreOverview(type, token, signal)) });
  const products = useQuery({ queryKey: [...root, 'products', page, status, search], enabled: enabled && !!store && showProducts,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProducts(type, page, status, search, token, signal)) });
  if (profile.isError || online === false) return <ErrorState title="تعذّر تحميل النشاط" description="تحقق من الاتصال ثم أعد المحاولة."
    onRetry={online === false ? undefined : () => void profile.refetch()} />;
  if (profile.isPending) return <LoadingState />;
  if (!store) return <AppButton label={type === 'store' ? 'تسجيل متجر' : 'تسجيل أسرة منتجة'} onPress={() => router.push({ pathname: '/market/register-store', params: { type } })} />;
  const storeText = type === 'store' ? 'المتجر' : 'المشروع';
  const statusOptions = [...filters, ...(store.inventory ? ['low'] : []), ...(store.discounts ? ['discounts'] : [])]
    .map((id) => ({ id, name: statuses[id] }));
  const openProducts = (filter = '') => { setStatus(filter); setPage(1); setShowProducts(true); setSelected([]); };
  const marked = products.data?.products.filter((item) => !item.archived && selected.includes(item.id)) ?? [];
  async function archive() {
    if (archiveFlight.current || !enabled || !canArchive || !store?.active || marked.length === 0) return;
    archiveFlight.current = true;
    setArchiving(true);
    setFeedback('');
    const failed: string[] = [];
    try {
      for (const item of marked) {
        try { await session.mutate((token, signal) => api.archiveOwnerProduct(item.id, type, token, signal)); }
        catch { failed.push(item.id); }
      }
      setSelected(failed);
      setFeedback(failed.length ? `أُرشف ${marked.length - failed.length} من ${marked.length} منتجات. حدّث القائمة للتحقق.`
        : `أُرشف ${marked.length} من المنتجات.`);
      await client.invalidateQueries({ queryKey: root });
    } finally {
      setArchiving(false);
      archiveFlight.current = false;
    }
  }
  return <>
    <AppCard>
      <AppText variant="subtitle">{store.name}</AppText>
      <AppText color={colors.muted}>{statuses[store.active ? 'active' : store.status === 'active' ? 'inactive' : store.status] ?? 'حالة النشاط غير متاحة'}</AppText>
      {store.rejection && store.status === 'rejected' && <AppText color={colors.danger}>{store.rejection}</AppText>}
      {store.status === 'rejected' && <AppButton label="إعادة تقديم التسجيل" onPress={() => router.push({ pathname: '/market/register-store', params: { type } })} />}
      {store.renewalPending && <AppText color={colors.warning}>طلب تجديد الاشتراك قيد المراجعة.</AppText>}
    </AppCard>
    <AppCard>
    <AppText variant="subtitle" accessibilityRole="header">إجراءات {storeText}</AppText>
    {store.active && isPublicSlug(store.slug) && <View style={styles.actions}>
      <AppButton label={'عرض ' + storeText} icon="storefront-outline" tone="secondary"
        onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: store.slug } })} />
      <AppButton label="مشاركة" icon="share-social-outline" tone="secondary"
        onPress={() => void Share.share({ message: store.name + '\nhttps://souqak-yem.com/store/' + encodeURIComponent(store.slug) })
          .catch(() => Alert.alert('تعذّرت المشاركة'))} />
    </View>}
    {store.active && <AppButton label="إضافة منتج" icon="add-outline"
      onPress={() => router.push({ pathname: '/market/store-product', params: { type } })} />}
    {store.orders && <AppButton label="الطلبات" icon="receipt-outline" tone="secondary"
      onPress={() => router.push({ pathname: '/market/store-orders', params: { type } })} />}
    <AppButton label="الاشتراك" tone="secondary" onPress={() => router.push({ pathname: '/market/store-subscription', params: { type } })} />
    {store.capabilities.customization && <AppButton label="إعدادات النشاط" tone="secondary"
      onPress={() => router.push({ pathname: '/market/store-settings', params: { type } })} />}
    {store.studio && store.id && <AppButton label="استوديو المتجر" tone="secondary"
      onPress={() => router.push({ pathname: '/market/store-studio', params: { id: store.id!, slug: store.slug, type } })} />}
    </AppCard>
    <View style={styles.actions}>
      <AppButton label="ملخص النشاط" tone={showProducts ? 'secondary' : 'primary'} onPress={() => setShowProducts(false)} />
      <AppButton label="المنتجات" tone={showProducts ? 'primary' : 'secondary'} onPress={() => openProducts()} />
    </View>
    {showProducts ? <>
      <AppInput label="بحث بالاسم أو القسم" value={draft} onChangeText={setDraft} maxLength={100} editable={!archiving}
        onSubmitEditing={() => { setSearch(draft.trim()); setPage(1); }} />
      <AppButton label="بحث" tone="secondary" disabled={archiving} onPress={() => { setSearch(draft.trim()); setPage(1); setSelected([]); }} />
      <AppOptionPicker label="كل الحالات" options={statusOptions} value={status}
        disabled={archiving} change={(id) => { setStatus(id); setPage(1); setSelected([]); }} />
      {!!feedback && <AppText accessibilityRole="alert">{feedback}</AppText>}
      {store.active && canArchive && marked.length > 0 && <AppButton label={`أرشفة المحدد · ${marked.length}`}
        tone="secondary" loading={archiving} onPress={() => Alert.alert('أرشفة المنتجات المحددة', 'هل تريد أرشفة هذه المنتجات؟', [
          { text: 'إلغاء', style: 'cancel' }, { text: 'أرشفة', style: 'destructive', onPress: () => void archive() },
        ])} />}
      {products.isError ? <ErrorState title="تعذّر تحميل المنتجات" description="أعد المحاولة."
        onRetry={() => void products.refetch()} /> : products.isPending ? <LoadingState /> : <>
          {!products.data?.products.length && <AppText>لا توجد منتجات مطابقة.</AppText>}
          {products.data?.products.map((item) => {
            const state = item.archived ? 'archived' : item.sold ? 'sold'
              : item.status !== 'approved' ? item.status
              : item.expiresAt !== null && item.expiresAt > Date.now() ?
                (!item.visible || item.available === false || item.stock === 0 ? 'unavailable' : 'available') : 'expired';
            return <AppCard key={item.id}>
              <AppText variant="label">{item.title}</AppText>
              <AppText color={colors.muted}>{statuses[state] ?? 'حالة المنتج غير متاحة'}</AppText>
              {!!item.category && <AppText>{item.category}</AppText>}
              <AppText>{item.onContact ? 'السعر عند التواصل' : marketMoney(item.price, item.currency)}</AppText>
              {store.inventory && item.stock !== null && <AppText>المخزون · {item.stock}</AppText>}
              {store.active && canArchive && !item.archived && <AppButton
                label={selected.includes(item.id) ? 'إلغاء التحديد' : 'تحديد للأرشفة'} tone="secondary" disabled={archiving}
                onPress={() => setSelected((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])} />}
              {store.active && !item.archived && !!item.updatedAt &&
                <AppButton label="تعديل سريع" tone="secondary" disabled={archiving} onPress={() => setEditing(item)} />}
              {store.active && !item.archived && !item.sold && <AppButton label="تحرير المنتج" tone="secondary" disabled={archiving}
                onPress={() => router.push({ pathname: '/market/store-product', params: { type, id: item.id } })} />}
              {state === 'available' && store.active && <AppButton label="عرض المنتج" tone="secondary"
                onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: item.id } })} />}
            </AppCard>;
          })}
          {products.data && products.data.pages > 1 && <View style={styles.actions}>
            <AppButton label="السابق" tone="secondary" disabled={page <= 1 || archiving}
              onPress={() => { setPage(page - 1); setSelected([]); }} />
            <AppText>{page} / {products.data.pages}</AppText>
            <AppButton label="التالي" tone="secondary" disabled={page >= products.data.pages || archiving}
              onPress={() => { setPage(page + 1); setSelected([]); }} />
          </View>}
        </>}
    </> : summary.isError ? <ErrorState title="تعذّر تحميل الملخص" description="أعد المحاولة."
      onRetry={() => void summary.refetch()} /> : summary.isPending ? <LoadingState /> : summary.data && <>
        <AppButton label={`المنتجات المتاحة · ${summary.data.available} من ${summary.data.products}`}
          tone="secondary" onPress={() => openProducts()} />
        {summary.data.lowStock !== null && summary.data.lowStock > 0 && <AppButton
          label={`مخزون منخفض · ${summary.data.lowStock}`} tone="secondary" onPress={() => openProducts('low')} />}
        {summary.data.needsAction !== null && store.orders && <AppButton label={`طلبات تحتاج إجراءً · ${summary.data.needsAction}`}
          tone="secondary" onPress={() => router.push({ pathname: '/market/store-orders', params: { type, status: 'new' } })} />}
        {summary.data.sales && <AppCard>
          <AppText variant="label">المبيعات المكتملة خلال ٣٠ يومًا</AppText>
          {summary.data.sales.length ? summary.data.sales.map((row) => <AppText key={row.currency}>
            {row.total.toLocaleString('ar')} {row.currency}
          </AppText>) : <AppText>لا توجد مبيعات مكتملة في هذه الفترة.</AppText>}
        </AppCard>}
      </>}
    {editing && <ProductQuickEdit key={editing.id} item={editing} type={type} inventory={store.inventory} discounts={store.discounts}
      close={() => setEditing(null)} saved={() => { setEditing(null); void client.invalidateQueries({ queryKey: root }); }} />}
  </>;
}

function ProductQuickEdit({ item, type, inventory, discounts, close, saved }: {
  item: Product; type: DirectoryType; inventory: boolean; discounts: boolean; close: () => void; saved: () => void;
}) {
  const { session } = useAuth();
  const { online } = useDataState();
  const [price, setPrice] = useState(item.rawPrice === null ? '' : String(item.rawPrice));
  const [available, setAvailable] = useState(item.available !== false);
  const [stock, setStock] = useState(item.stock === null ? '' : String(item.stock));
  const [discount, setDiscount] = useState(item.discountEnabled);
  const [discountType, setDiscountType] = useState(item.discountType);
  const [discountValue, setDiscountValue] = useState(item.discountValue === null ? '' : String(item.discountValue));
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const inFlight = useRef(false);
  const canStock = inventory && item.stock !== null;
  const canDiscount = discounts && !item.onContact;
  async function save() {
    if (inFlight.current || online === false) return;
    const changes: OwnerQuickEdit = { ownerStoreType: type, expectedProductUpdate: item.updatedAt };
    if (!item.onContact && price !== (item.rawPrice === null ? '' : String(item.rawPrice))) {
      if (!price.trim() || !Number.isFinite(Number(price)) || Number(price) < 0) { setError('أدخل سعرًا صحيحًا.'); return; }
      changes.price = Number(price);
    }
    if (available !== (item.available !== false)) changes.isAvailable = available;
    if (canStock && stock !== String(item.stock)) {
      if (!/^\d+$/.test(stock) || !Number.isSafeInteger(Number(stock))) { setError('أدخل كمية صحيحة.'); return; }
      changes.inventoryEnabled = true;
      changes.stockQuantity = Number(stock);
    }
    if (canDiscount && (discount !== item.discountEnabled ||
        (discount && (discountType !== item.discountType || Number(discountValue) !== item.discountValue)))) {
      changes.discountEnabled = discount;
      if (discount) {
        if (!(Number(discountValue) > 0)) { setError('أدخل قيمة خصم صحيحة.'); return; }
        changes.discountType = discountType;
        changes.discountValue = Number(discountValue);
      }
    }
    if (Object.keys(changes).length === 2) { close(); return; }
    inFlight.current = true;
    setWorking(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.updateOwnerProduct(item.id, changes, token, signal));
      saved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذّر حفظ التعديلات.');
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }
  return <AppModal open title="تعديل سريع" onClose={() => { if (!inFlight.current) close(); }}>
    <AppText variant="label">{item.title}</AppText>
    {!item.onContact && <AppInput label="السعر" value={price} onChangeText={setPrice} editable={!working} keyboardType="decimal-pad" />}
    <AppButton label={available ? 'متاح للبيع' : 'غير متاح للبيع'} tone={available ? 'primary' : 'secondary'}
      disabled={working} onPress={() => setAvailable(!available)} />
    {canStock && <AppInput label="الكمية في المخزون" value={stock} onChangeText={setStock} editable={!working} keyboardType="number-pad" />}
    {canDiscount && <>
      <AppButton label={discount ? 'خصم مفعّل' : 'خصم متوقف'} tone={discount ? 'primary' : 'secondary'}
        disabled={working} onPress={() => setDiscount(!discount)} />
      {discount && <>
        <AppOptionPicker label="نوع الخصم" value={discountType} allowEmpty={false} disabled={working}
          options={[{ id: 'percentage', name: 'نسبة' }, { id: 'fixed', name: 'مبلغ' }]}
          change={(value) => setDiscountType(value === 'fixed' ? 'fixed' : 'percentage')} />
        <AppInput label="قيمة الخصم" value={discountValue} onChangeText={setDiscountValue} editable={!working} keyboardType="decimal-pad" />
      </>}
    </>}
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
    <AppButton label="حفظ" loading={working} disabled={online === false} onPress={() => void save()} />
  </AppModal>;
}

const styles = StyleSheet.create({ actions: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm } });
