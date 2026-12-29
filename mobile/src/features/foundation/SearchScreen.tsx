import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import { searchFilters } from '../../api/search';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker as Picker, type Option } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { useDataState } from '../../data/DataProvider';
import { useScreenFocused } from '../../navigation/focus';

const choices = (items: [string, string][]): Option[] => items.map(([id, name]) => ({ id, name }));
export const searchSorts = choices([['new', 'الأحدث'], ['old', 'الأقدم'], ['views', 'الأكثر مشاهدة'],
  ['price_asc', 'الأقل سعرًا'], ['price_desc', 'الأعلى سعرًا'], ['featured', 'المميزة'], ['rating', 'الأعلى تقييمًا']]);
export const searchTypes = choices([['sell', 'بيع'], ['order', 'طلب شراء']]);
const currencies = choices([['YER_ADEN', 'ريال (عدن)'], ['YER_SANAA', 'ريال (صنعاء)'], ['SAR', 'ريال سعودي'], ['USD', 'دولار']]);
const conditions = choices([['new', 'جديد'], ['used', 'مستعمل'], ['like_new', 'كالجديد']]);


export function SearchScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [advanced, setAdvanced] = useState(false);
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
    const search = term.trim().slice(0, 50);
    const mode = !search && params.mode === 'browse' ? 'browse' : 'search';
    const route = { pathname: '/market/results' as const, params: { mode, search,
      category: form.category ?? '', title: form.category === params.category && typeof params.title === 'string' ? params.title : '', featured: form.featured ?? '', ...searchFilters({ ...form, ...attributeValues }) } };
    if (params.edit === '1') router.dismissTo(route);
    else router.push(route);
  }

  const showFilters = params.edit === '1' || advanced;
  const activeCount = Object.keys(searchFilters({ ...form, ...attributeValues })).length
    + Number(Boolean(form.category)) + Number(Boolean(form.featured));

  return <AppScreen standalone={params.edit === '1'}>
    <AppText variant="title" accessibilityRole="header">{params.edit === '1' ? 'تعديل البحث والفلاتر' : 'البحث في السوق'}</AppText>
    <View style={[layout.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText color={colors.muted}>ابحث بكلمة أو تصفّح إعلانات السوق حسب القسم والموقع.</AppText>
      <AppInput label="عبارة البحث" placeholder="ابحث عن إعلان" icon="search-outline"
        value={query} onChangeText={setQuery} returnKeyType="search" maxLength={50}
        onSubmitEditing={() => submit()} autoCapitalize="none" />
      {query.trim() === suggestionTerm && suggestions.data?.filter((value) => value !== suggestionTerm)
        .map((value) => <AppButton key={value} label={value} tone="secondary" icon="search-outline"
          disabled={invalidRange} onPress={() => { setQuery(value.slice(0, 50)); submit(value); }} />)}
      <View style={layout.row}>
        <View style={layout.action}><AppButton label="عرض النتائج" icon="search-outline"
          onPress={() => submit()} disabled={invalidRange} /></View>
        {params.edit !== '1' && <View style={layout.action}><AppButton
          label={showFilters ? 'إخفاء الفلاتر' : activeCount ? `الفلاتر (${activeCount})` : 'الفلاتر'}
          tone="secondary" icon="options-outline" onPress={() => setAdvanced((value) => !value)} /></View>}
      </View>
    </View>
    {!showFilters && <View style={layout.row}>
      {[{ id: '', name: 'الكل' }, ...searchTypes].map(({ id, name }) => <View key={id} style={layout.action}>
        <AppButton label={name} tone={(form.adType ?? '') === id ? 'primary' : 'secondary'}
          onPress={() => set('adType', id)} />
      </View>)}
    </View>}
    {!showFilters && <View style={layout.row}>
      <View style={layout.action}><Picker label="الترتيب" options={searchSorts} value={form.sort} change={(value) => set('sort', value)} /></View>
      <View style={layout.action}><AppButton label="الأقسام" tone="secondary" icon="grid-outline"
        onPress={() => router.push('/market/categories')} /></View>
    </View>}
    {showFilters && <View style={[layout.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="subtitle" accessibilityRole="header">القسم والموقع</AppText>
      {[
        { resource: categories, label: 'الفئات الرئيسية' },
        { resource: children, label: 'الفئات الفرعية' },
        { resource: governorates, label: 'المحافظات' },
        { resource: cities, label: 'المدن' },
        { resource: attributes, label: 'خصائص الفئة' },
      ].filter(({ resource }) => resource.isError).map(({ resource, label }) => <View key={label} style={layout.problem}>
        <AppText accessibilityRole="alert" color={colors.danger}>تعذّر تحميل {label}.</AppText>
        <AppButton label={'إعادة تحميل ' + label} tone="secondary" onPress={() => void resource.refetch()} />
      </View>)}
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
      <AppText variant="subtitle" accessibilityRole="header">نوع الإعلان والسعر</AppText>
      <Picker label="نوع الإعلان" options={searchTypes} value={form.adType} change={(value) => set('adType', value)} />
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
      {!!categoryId && attributes.isFetching && <AppText color={colors.muted}>جارٍ تحميل خصائص الفئة…</AppText>}
      {Boolean(attributes.data?.length) && <AppText variant="label">خصائص إضافية</AppText>}
      {attributes.data?.map((attribute) => attribute.type === 'select'
        ? <Picker key={attribute.id} label={attribute.name} options={attribute.options.map((name) => ({ id: name, name }))}
          value={attributeValues['attr_' + attribute.id]} change={(value) => setAttribute(attribute.id, value)} />
        : <AppInput key={attribute.id} label={attribute.name} placeholder={attribute.placeholder} maxLength={200}
          keyboardType={attribute.type === 'number' ? 'decimal-pad' : 'default'}
          value={attributeValues['attr_' + attribute.id] ?? ''} onChangeText={(value) => setAttribute(attribute.id, value)} />)}
      <Picker label="الترتيب" options={searchSorts} value={form.sort} change={(value) => set('sort', value)} />
      <AppButton label="الموثقون فقط" tone={form.verifiedOnly ? 'primary' : 'secondary'}
        onPress={() => set('verifiedOnly', form.verifiedOnly ? '' : 'true')} />
      <AppButton label="المميزة فقط" tone={form.featured ? 'primary' : 'secondary'}
        onPress={() => set('featured', form.featured ? '' : '1')} />
      <AppButton label="تطبيق الفلاتر وعرض النتائج" onPress={() => submit()} disabled={invalidRange} />
      <AppButton label="مسح الفلاتر" tone="secondary" onPress={() => { setForm({}); setAttributeValues({}); }} />
    </View>}
  </AppScreen>;
}

const layout = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 12 },
  row: { direction: 'rtl', flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  problem: { gap: 8 },
  action: { flex: 1, minWidth: 0 },
});
