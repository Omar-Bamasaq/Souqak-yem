import { currencyName } from '../../design/display-format';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { isPublicId } from '../../api/marketplace';
import { api } from '../../api/api';
import { amount, label, records } from '../../api/commerce';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { AppScreen } from '../../components/AppScreen';
import { AppSegmented } from '../../components/AppSegmented';
import { Badge } from '../../components/Badge';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { AdGallery } from './AdGallery';
import { DigitalOrderForm, DigitalPaymentActions } from './DigitalOrderActions';

const statuses: Record<string, string> = { CUSTOM_QUOTE_PENDING: 'بانتظار التسعير', QUOTE_OFFERED: 'تم عرض السعر',
  AWAITING_PAYMENT: 'بانتظار الدفع', PAYMENT_REVIEW: 'الدفع قيد المراجعة', PAYMENT_NEEDS_CORRECTION: 'يلزم تصحيح الدفع',
  IN_PROGRESS: 'قيد التنفيذ', COMPLETED: 'مكتمل', REJECTED: 'مرفوض' };
const status = (value: unknown) => statuses[label(value)] ?? label(value);
const rows = (value: unknown) => Array.isArray(value) ? records(value) : [];

export function DigitalServices() {
  const router = useRouter();
  const { order, view } = useLocalSearchParams<{ order?: string; view?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const [orders, setOrders] = useState(view === 'orders');
  const [category, setCategory] = useState('');
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(isPublicId(order) ? order : '');
  const [orderForm, setOrderForm] = useState(false);
  useEffect(() => {
    if (view !== 'orders') return;
    setOrders(true);
    setOrderForm(false);
    setSelected(isPublicId(order) ? order : '');
  }, [order, view]);
  const enabled = online !== false;
  const key = ['public', api.origin, 'digital-services'];
  const catalog = useQuery({ queryKey: [...key, 'catalog'], enabled, queryFn: ({ signal }) => api.digitalCatalog(signal) });
  const categories = useQuery({ queryKey: [...key, 'categories'], enabled, queryFn: ({ signal }) => api.digitalCategories(signal) });
  const history = useQuery({ queryKey: ['private', 'native', userId, 'digital-orders'], enabled: enabled && orders && !!userId,
    queryFn: ({ signal }) => session.read((token) => api.digitalOrders(token, signal)) });
  const query = orders ? history : catalog;
  const search = term.trim().toLocaleLowerCase('ar');
  const visible = orders ? (userId ? history.data ?? [] : []) : (catalog.data ?? []).filter((row) =>
    (!category || row.categoryId === category) && `${label(row.name)} ${label(row.description)}`.toLocaleLowerCase('ar').includes(search));
  const item = visible.find((row) => row._id === selected);
  return <AppScreen standalone header={<AppSubpageHeading title="الخدمات الرقمية" />}>
    <AppSegmented label="الخدمات والطلبات" value={orders ? 'orders' : 'catalog'} options={[
      { value: 'catalog', label: 'كتالوج الخدمات' }, { value: 'orders', label: 'طلباتي' },
    ]} onChange={(view) => { setSelected(''); setOrderForm(false); setOrders(view === 'orders'); }} />
    {!orders ? <>
      <AppButton label="طلب خدمة مخصصة" tone="secondary" onPress={() => { if (!userId) { router.push('/account'); return; } setSelected(''); setOrderForm(true); }} />
      <AppInput label="بحث في الخدمات" value={term} onChangeText={setTerm} />
      <AppOptionPicker label="التصنيف" options={(categories.data ?? []).map((row) => ({ id: label(row._id), name: label(row.name) }))} value={category} change={setCategory} />
      {categories.isError ? <AppButton label="إعادة تحميل التصنيفات" tone="secondary" onPress={() => void categories.refetch()} /> : null}
    </> : null}
    {!enabled ? <AppText>يلزم الاتصال لتحميل الخدمات والطلبات.</AppText> : orders && !userId ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> :
      query.isPending ? <LoadingState /> : query.isError ? <ErrorState title="تعذر التحميل" description="حاول مرة أخرى." onRetry={() => void query.refetch()} /> : visible.length === 0 ? <AppText>
        {orders ? 'لا توجد طلبات خدمات رقمية بعد.' : search || category ? 'لا توجد خدمات مطابقة للبحث والتصنيف.' : 'لا توجد خدمات متاحة حاليًا.'}
      </AppText> : null}
    {orders && userId && history.isSuccess && selected && !item && <AppText accessibilityRole="alert">
      الطلب المطلوب غير متاح في حسابك.
    </AppText>}
    {!orders && (category || term) ? <AppButton label="مسح الفلاتر" tone="secondary"
      onPress={() => { setCategory(''); setTerm(''); }} /> : null}
    {visible.map((row) => <AppCard key={label(row._id)}>
      <AppText variant="subtitle">{label(orders ? row.serviceName : row.name)}</AppText>
      {orders ? <>
        <Badge label={status(row.status) || 'حالة غير متاحة'} />
        {typeof row.totalAmount === 'number' && <AppText variant="subtitle">{amount(row.totalAmount)} {currencyName(label(row.currency))}</AppText>}
        {!!label(row.createdAt) && <AppText variant="caption">{label(row.createdAt).slice(0, 10)}</AppText>}
      </> : label(row.description).trim() ? <AppText>{label(row.description)}</AppText> : null}
      <AppButton label="عرض التفاصيل" tone="secondary" onPress={() => setSelected(label(row._id))} />
    </AppCard>)}
    <AppModal open={enabled && (!!item || orderForm)} title={label(orders ? item?.serviceName : item?.name) || 'طلب خدمة مخصصة'} onClose={() => { setOrderForm(false); setSelected(''); }}>
      {item && orders ? <>
        <AppCard>
          <Badge label={status(item.status) || 'حالة غير متاحة'} />
          {!!label(item.createdAt) && <AppText variant="caption">{label(item.createdAt).slice(0, 10)}</AppText>}
          {typeof item.totalAmount === 'number' ? <AppText variant="subtitle">الإجمالي {amount(item.totalAmount)} {currencyName(label(item.currency))}</AppText> : null}
        </AppCard>
        {['quoteNote', 'paymentCorrectionReason', 'completionNote', 'rejectionReason'].map((key) => label(item[key]) ? <AppText key={key}>{label(item[key])}</AppText> : null)}
        <DigitalPaymentActions key={label(item._id)} item={item} completed={history.refetch} />
        {rows(item.statusHistory).length > 0 && <AppCard>
          <AppText variant="label" accessibilityRole="header">سجل حالة الطلب</AppText>
          {rows(item.statusHistory).map((entry, index) => <AppText key={index}>{status(entry.status)} · {label(entry.createdAt).slice(0, 10)} {label(entry.note)}</AppText>)}
        </AppCard>}
      </> : item ? <>
        {label(item.image) ? <AdGallery images={[label(item.image)]} title={label(item.name)} /> : null}
        <AppText>{label(item.description)}</AppText>
        {typeof item.unitPrice === 'number' ? <AppText>{amount(item.unitPrice)} {currencyName(label(item.currency))} {item.pricingType === 'UNIT' ? `لكل ${label(item.unitLabel)}` : ''}</AppText> : null}
        {rows(item.sections).map((row) => <AppText key={label(row._id)}>{label(row.name)} · {amount(row.unitPrice)} {currencyName(label(item.currency))}</AppText>)}
        {rows(item.packages).filter((row) => row.isActive !== false).map((row) => <AppCard key={label(row.id)}>
          <AppText>{label(row.name)} · {amount(row.price)} {currencyName(label(row.currency))}</AppText>
          <AppText>{label(row.description)}</AppText>
        </AppCard>)}
        {!orderForm ? <AppButton label="طلب الخدمة" onPress={() => { if (userId) setOrderForm(true); else { setSelected(''); router.push('/account'); } }} /> : null}
      </> : null}
      {orderForm && userId && !orders ? <DigitalOrderForm key={selected || 'custom'} service={item} userId={userId} completed={(id) => { setOrderForm(false); setOrders(true); setSelected(id); void history.refetch(); }} /> : null}
    </AppModal>
  </AppScreen>;
}
