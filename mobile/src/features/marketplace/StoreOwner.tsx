import { displayMoney, displayNumber } from '../../design/display-format';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicSlug, type DirectoryType } from '../../api/marketplace';
import type { decodeOwnerProducts, OwnerQuickEdit } from '../../api/store-owner';
import { useAuth } from '../../auth/AuthProvider';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppNavRow } from '../../components/AppNavRow';
import { AppSwitch } from '../../components/AppSwitch';
import { AppSegmented } from '../../components/AppSegmented';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { marketMoney } from './presentation';
import { MarketImage } from './Cards';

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
  return <AppScreen compact>
    <AppText variant="title" accessibilityRole="header">إدارة النشاط</AppText>
    <AppSegmented label="إدارة النشاط" value={type} onChange={setType} options={[
      { value: 'store', label: 'متجري' }, { value: 'family-production', label: 'مشروع الأسرة' },
    ]} />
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
    {store.active && isPublicSlug(store.slug) && <View style={styles.actions}>
      <AppButton layout="compact" label={'عرض ' + storeText} icon="storefront-outline" tone="secondary"
        onPress={() => router.push({ pathname: '/market/store/[slug]', params: { slug: store.slug } })} />
      <AppButton layout="icon" label="مشاركة" icon="share-social-outline" tone="secondary"
        onPress={() => void Share.share({ message: store.name + '\nhttps://souqak-yem.com/store/' + encodeURIComponent(store.slug) })
          .catch(() => Alert.alert('تعذّرت المشاركة'))} />
    </View>}
    <AppSegmented label="مساحة العمل" value={showProducts ? 'products' : 'overview'}
      options={[{ value: 'overview', label: 'ملخص النشاط' }, { value: 'products', label: 'المنتجات' }]}
      onChange={(value) => { if (value === 'products') openProducts(); else setShowProducts(false); }} />
    {showProducts ? <>
      <View style={styles.actions}>
        <AppInput hideLabel label="بحث بالاسم أو القسم" placeholder="ابحث بالاسم أو القسم" icon="search-outline"
          fieldStyle={styles.grow} value={draft} onChangeText={setDraft} maxLength={100} editable={!archiving}
          returnKeyType="search" onSubmitEditing={() => { setSearch(draft.trim()); setPage(1); setSelected([]); }} />
        <AppButton layout="icon" label="بحث" icon="search-outline" tone="secondary" disabled={archiving}
          onPress={() => { setSearch(draft.trim()); setPage(1); setSelected([]); }} />
      </View>
      <AppOptionPicker inline label="كل الحالات" options={statusOptions} value={status}
        disabled={archiving} change={(id) => { setStatus(id); setPage(1); setSelected([]); }} />
      {store.active && <AppButton layout="compact" label="إضافة منتج" icon="add-outline"
        onPress={() => router.push({ pathname: '/market/store-product', params: { type } })} />}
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
            return <View key={item.id} style={[styles.product, { borderColor: colors.border }]}>
              <View style={styles.actions}>
              <View style={styles.thumbnail}><MarketImage image={item.images[0]} /></View>
              <View style={styles.grow}>
              <AppText variant="label">{item.title}</AppText>
              <AppText variant="caption" color={state === 'available' ? colors.success : colors.muted}>{statuses[state] ?? 'حالة المنتج غير متاحة'}{item.category ? ' · ' + item.category : ''}</AppText>
              <AppText variant="label">{item.onContact ? 'السعر عند التواصل' : marketMoney(item.price, item.currency)}</AppText>
              {store.inventory && item.stock !== null && <AppText variant="caption">المخزون · {item.stock.toLocaleString('ar')}</AppText>}
              </View>
              </View>
              <View style={styles.actions}>
              {store.active && canArchive && !item.archived && <AppButton layout="icon"
                icon={selected.includes(item.id) ? 'checkbox-outline' : 'square-outline'}
                label={selected.includes(item.id) ? 'إلغاء التحديد' : 'تحديد للأرشفة'} tone="secondary" disabled={archiving}
                onPress={() => setSelected((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])} />}
              {store.active && !item.archived && !!item.updatedAt &&
                <AppButton layout="compact" label="تعديل سريع" icon="options-outline" tone="secondary" disabled={archiving} onPress={() => setEditing(item)} />}
              {store.active && !item.archived && !item.sold && <AppButton layout="icon" icon="create-outline" label="تحرير المنتج" tone="secondary" disabled={archiving}
                onPress={() => router.push({ pathname: '/market/store-product', params: { type, id: item.id } })} />}
              {state === 'available' && store.active && <AppButton layout="icon" icon="eye-outline" label="عرض المنتج" tone="secondary"
                onPress={() => router.push({ pathname: '/market/ad/[id]', params: { id: item.id } })} />}
              </View>
            </View>;
          })}
          {products.data && products.data.pages > 1 && <View style={styles.actions}>
            <AppButton label="السابق" tone="secondary" disabled={page <= 1 || archiving}
              onPress={() => { setPage(page - 1); setSelected([]); }} />
            <AppText>{page} / {products.data.pages}</AppText>
            <AppButton label="التالي" tone="secondary" disabled={page >= products.data.pages || archiving}
              onPress={() => { setPage(page + 1); setSelected([]); }} />
          </View>}
        </>}
    </> : <>
      {summary.isError ? <ErrorState title="تعذّر تحميل الملخص" description="أعد المحاولة."
      onRetry={() => void summary.refetch()} /> : summary.isPending ? <LoadingState /> : summary.data && <>
        <View style={styles.actions}>
        <BusinessMetric label="المنتجات المتاحة" icon="cube-outline" value={`${displayNumber(summary.data.available)} من ${displayNumber(summary.data.products)}`}
          onPress={() => openProducts()} />
        {summary.data.lowStock !== null && summary.data.lowStock > 0 && <BusinessMetric label="مخزون منخفض" icon="alert-circle-outline"
          value={displayNumber(summary.data.lowStock)} onPress={() => openProducts('low')} />}
        {summary.data.needsAction !== null && store.orders && <BusinessMetric label="طلبات تحتاج إجراءً" icon="receipt-outline"
          value={displayNumber(summary.data.needsAction)}
          onPress={() => router.push({ pathname: '/market/store-orders', params: { type, status: 'new' } })} />}
        </View>
        {summary.data.sales && <AppCard>
          <AppText variant="label">المبيعات المكتملة خلال ٣٠ يومًا</AppText>
          {summary.data.sales.length ? summary.data.sales.map((row) => <AppText key={row.currency}>
            {displayMoney(row.total, row.currency)}
          </AppText>) : <AppText>لا توجد مبيعات مكتملة في هذه الفترة.</AppText>}
        </AppCard>}
      </>}
      <View>
        <AppText variant="subtitle" accessibilityRole="header">إدارة {storeText}</AppText>
        {store.orders && <AppNavRow label="الطلبات" icon="receipt-outline"
          onPress={() => router.push({ pathname: '/market/store-orders', params: { type } })} />}
        <AppNavRow label="الاشتراك" icon="card-outline" onPress={() => router.push({ pathname: '/market/store-subscription', params: { type } })} />
        {store.capabilities.customization && <AppNavRow label="إعدادات النشاط" icon="settings-outline"
          onPress={() => router.push({ pathname: '/market/store-settings', params: { type } })} />}
        {store.studio && store.id && <AppNavRow label="استوديو المتجر" icon="color-palette-outline"
          onPress={() => router.push({ pathname: '/market/store-studio', params: { id: store.id!, slug: store.slug, type } })} />}
      </View>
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
  const basePrice = Number(price);
  const reduction = Number(discountValue);
  const validDiscount = Number.isFinite(basePrice) && basePrice > 0 && Number.isFinite(reduction) && reduction > 0 &&
    (discountType === 'fixed' ? reduction <= basePrice : Number.isInteger(reduction) && reduction <= 99);
  const finalPrice = discountType === 'fixed' ? basePrice - reduction : Math.round(basePrice * (100 - reduction) / 100);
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
        if (!validDiscount) { setError('أدخل قيمة خصم صحيحة.'); return; }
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
  return <AppModal open sheet title="تعديل سريع" onClose={() => { if (!inFlight.current) close(); }}
    footer={<AppButton label="حفظ" loading={working} disabled={online === false} onPress={() => void save()} />}>
    <AppText variant="label">{item.title}</AppText>
    {!item.onContact && <AppInput label="السعر" value={price} onChangeText={setPrice} editable={!working} keyboardType="decimal-pad" />}
    <AppSwitch label="متاح للبيع" value={available} disabled={working} onChange={setAvailable} />
    {canStock && <AppInput label="الكمية في المخزون" value={stock} onChangeText={setStock} editable={!working} keyboardType="number-pad" />}
    {canDiscount && <>
      <AppSwitch label="تفعيل الخصم" value={discount} disabled={working} onChange={setDiscount} />
      {discount && <>
        <AppOptionPicker label="نوع الخصم" value={discountType} allowEmpty={false} disabled={working}
          options={[{ id: 'percentage', name: 'نسبة' }, { id: 'fixed', name: 'مبلغ' }]}
          change={(value) => setDiscountType(value === 'fixed' ? 'fixed' : 'percentage')} />
        <AppInput label={discountType === 'fixed' ? 'مبلغ الخصم' : 'نسبة الخصم (%)'} value={discountValue} onChangeText={setDiscountValue} editable={!working} keyboardType="decimal-pad" />
        {validDiscount && <AppCard>
          <AppText variant="caption">السعر بعد الخصم</AppText>
          <AppText variant="subtitle">{displayMoney(finalPrice, item.currency ?? '')}</AppText>
        </AppCard>}
      </>}
    </>}
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
  </AppModal>;
}

function BusinessMetric({ label, value, icon, onPress }: { label: string; value: string; icon: IconName; onPress: () => void }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ' · ' + value} onPress={onPress} style={styles.metric}>
    <AppCard><AppIcon name={icon} size={18} color={colors.selected} />
      <AppText variant="subtitle">{value}</AppText>
      <AppText variant="caption" color={colors.muted}>{label}</AppText>
    </AppCard>
  </Pressable>;
}

const styles = StyleSheet.create({
  actions: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  grow: { flex: 1, minWidth: 0 },
  metric: { flexGrow: 1, minWidth: 105 },
  product: { gap: space.sm, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  thumbnail: { width: 68, height: 68, borderRadius: 9, overflow: 'hidden' },
});
