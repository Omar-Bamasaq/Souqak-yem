import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { searchFilters } from '../../api/search';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { useDataState } from '../../data/DataProvider';
import { useScreenFocused } from '../../navigation/focus';

type Option = { id: string; name: string };
const choices = (items: [string, string][]): Option[] => items.map(([id, name]) => ({ id, name }));
const sorts = choices([['new', 'الأحدث'], ['old', 'الأقدم'], ['views', 'الأكثر مشاهدة'],
  ['price_asc', 'الأقل سعرًا'], ['price_desc', 'الأعلى سعرًا'], ['featured', 'المميزة']]);
const types = choices([['sell', 'بيع'], ['order', 'طلب شراء']]);
const currencies = choices([['YER_ADEN', 'ريال (عدن)'], ['YER_SANAA', 'ريال (صنعاء)'], ['SAR', 'ريال سعودي'], ['USD', 'دولار']]);
const conditions = choices([['new', 'جديد'], ['used', 'مستعمل'], ['like_new', 'كالجديد']]);

function Picker({ label, options, value, change, disabled }: {
  label: string; options: Option[]; value?: string; change: (value: string) => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <AppButton label={options.find(({ id }) => id === value)?.name ?? label}
      tone="secondary" icon="chevron-down" disabled={disabled} onPress={() => setOpen(true)} />
    {open && <AppModal open title={label} onClose={() => setOpen(false)}>
      {[{ id: '', name: 'الكل' }, ...options].map((item) => <AppButton key={item.id} label={item.name}
        tone={item.id === (value ?? '') ? 'primary' : 'secondary'} onPress={() => { change(item.id); setOpen(false); }} />)}
    </AppModal>}
  </>;
}

export function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
  const [query, setQuery] = useState(typeof params.search === 'string' ? params.search.slice(0, 50) : '');
  const [form, setForm] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(Object.entries(searchFilters(params)).filter(([name]) => !name.startsWith('attr_'))),
    category: isPublicId(params.category) ? params.category : '',
    featured: params.featured === '1' ? '1' : '',
  }));
  const [attributeValues, setAttributeValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(searchFilters(params)).filter(([name]) => name.startsWith('attr_'))));
  const [suggestionTerm, setSuggestionTerm] = useState('');
  const focused = useScreenFocused();
  const { online } = useDataState();
  useEffect(() => {
    const timer = setTimeout(() => setSuggestionTerm(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);
  const set = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const key = ['public', api.origin, 'search-options'];
  const suggestions = useQuery({ queryKey: [...key, 'suggestions', suggestionTerm], staleTime: 60_000, retry: false,
    enabled: focused && online !== false && suggestionTerm.length >= 2 && query.trim() === suggestionTerm,
    queryFn: ({ signal }) => api.searchSuggestions(suggestionTerm, signal) });
  const categories = useQuery({ queryKey: [...key, 'categories'], queryFn: ({ signal }) => api.categories(signal) });
  const children = useQuery({ queryKey: [...key, 'children', form.category], enabled: Boolean(form.category),
    queryFn: ({ signal }) => api.categoryChildren(form.category, signal) });
  const governorates = useQuery({ queryKey: [...key, 'governorates'], queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...key, 'cities', form.governorateId], enabled: Boolean(form.governorateId),
    queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const categoryId = form.subCategoryId || form.category;
  const attributes = useQuery({ queryKey: [...key, 'attributes', categoryId], enabled: Boolean(categoryId),
    queryFn: ({ signal }) => api.categoryAttributes(categoryId, signal) });
  const setAttribute = (id: string, value: string) => setAttributeValues((current) => ({ ...current, ['attr_' + id]: value }));
  const selectedConditions = form.conditions?.split(',').filter(Boolean) ?? [];
  const invalidRange = Boolean(form.minPrice && form.maxPrice && Number(form.minPrice) > Number(form.maxPrice));

  function submit(term = query) {
    if (invalidRange) return;
    Keyboard.dismiss();
    const route = { pathname: '/market/results' as const, params: { mode: 'search', search: term.trim().slice(0, 50),
      category: form.category ?? '', featured: form.featured ?? '', ...searchFilters({ ...form, ...attributeValues }) } };
    if (params.edit === '1') router.dismissTo(route);
    else router.push(route);
  }

  return <AppScreen standalone={params.edit === '1'}>
    <AppText variant="title" accessibilityRole="header">البحث في السوق</AppText>
    <AppInput label="عبارة البحث" placeholder="ابحث عن إعلان" icon="search-outline"
      value={query} onChangeText={setQuery} returnKeyType="search" maxLength={50}
      onSubmitEditing={() => submit()} autoCapitalize="none" />
    {query.trim() === suggestionTerm && suggestions.data?.filter((value) => value !== suggestionTerm)
      .map((value) => <AppButton key={value} label={value} tone="secondary" icon="search-outline"
        disabled={invalidRange} onPress={() => { setQuery(value.slice(0, 50)); submit(value); }} />)}
    {[categories, children, governorates, cities, attributes].some((entry) => entry.isError) &&
      <AppButton label="إعادة تحميل خيارات البحث" tone="secondary" onPress={() => {
        for (const entry of [categories, children, governorates, cities, attributes]) if (entry.isError) void entry.refetch();
      }} />}
    <Picker label="الفئة الرئيسية" options={categories.data ?? []} value={form.category}
      change={(category) => {
        if (category === form.category) return;
        setAttributeValues({});
        setForm((current) => ({ ...current, category, subCategoryId: '',
          adType: categories.data?.find(({ id }) => id === category)?.slug === 'purchase-orders' ? 'order' : current.adType }));
      }} />
    <Picker label="الفئة الفرعية" options={children.data ?? []} value={form.subCategoryId}
      disabled={!children.data?.length} change={(value) => {
        if (value === form.subCategoryId) return;
        setAttributeValues({});
        set('subCategoryId', value);
      }} />
    <Picker label="المحافظة" options={governorates.data ?? []} value={form.governorateId}
      change={(governorateId) => setForm((current) => ({ ...current, governorateId, cityId: '' }))} />
    <Picker label="المدينة" options={cities.data ?? []} value={form.cityId}
      disabled={!cities.data?.length} change={(value) => set('cityId', value)} />
    <Picker label="نوع الإعلان" options={types} value={form.adType} change={(value) => set('adType', value)} />
    <Picker label="العملة" options={currencies} value={form.currency} change={(value) => set('currency', value)} />
    <AppInput label="أقل سعر" keyboardType="number-pad" value={form.minPrice ?? ''}
      onChangeText={(value) => set('minPrice', value.replace(/\D/g, '').slice(0, 15))} />
    <AppInput label="أعلى سعر" keyboardType="number-pad" value={form.maxPrice ?? ''}
      error={invalidRange ? 'أعلى سعر يجب أن يساوي أقل سعر أو يزيد عليه' : undefined}
      onChangeText={(value) => set('maxPrice', value.replace(/\D/g, '').slice(0, 15))} />
    <AppText variant="label">الحالة</AppText>
    {conditions.map(({ id, name }) => <AppButton key={id} label={name}
      tone={selectedConditions.includes(id) ? 'primary' : 'secondary'} onPress={() => set('conditions',
        (selectedConditions.includes(id) ? selectedConditions.filter((value) => value !== id) : [...selectedConditions, id]).join(','))} />)}
    {Boolean(attributes.data?.length) && <AppText variant="label">خصائص إضافية</AppText>}
    {attributes.data?.map((attribute) => attribute.type === 'select'
      ? <Picker key={attribute.id} label={attribute.name} options={attribute.options.map((name) => ({ id: name, name }))}
        value={attributeValues['attr_' + attribute.id]} change={(value) => setAttribute(attribute.id, value)} />
      : <AppInput key={attribute.id} label={attribute.name} placeholder={attribute.placeholder} maxLength={200}
        keyboardType={attribute.type === 'number' ? 'decimal-pad' : 'default'}
        value={attributeValues['attr_' + attribute.id] ?? ''} onChangeText={(value) => setAttribute(attribute.id, value)} />)}
    <Picker label="الترتيب" options={sorts} value={form.sort} change={(value) => set('sort', value)} />
    <AppButton label="الموثقون فقط" tone={form.verifiedOnly ? 'primary' : 'secondary'}
      onPress={() => set('verifiedOnly', form.verifiedOnly ? '' : 'true')} />
    <AppButton label="المميزة فقط" tone={form.featured ? 'primary' : 'secondary'}
      onPress={() => set('featured', form.featured ? '' : '1')} />
    <AppButton label="بحث" onPress={() => submit()} disabled={invalidRange} />
    <AppButton label="مسح الفلاتر" tone="secondary" onPress={() => { setForm({}); setAttributeValues({}); }} />
  </AppScreen>;
}
