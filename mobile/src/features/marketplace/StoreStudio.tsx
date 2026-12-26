import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import { isPublicId, isPublicSlug } from '../../api/marketplace';
import type { decodeStudioDraft, StudioDraft } from '../../api/store-design';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { StudioMedia, StudioPreview } from './StudioMedia';
import { designColor } from '../../api/store-design';

const labels = { intro: 'التعريف', banner: 'اللافتة', slideshow: 'عرض الشرائح', story: 'القصة', catalog: 'الكتالوج',
  productCollection: 'مجموعة منتجات', categories: 'الأقسام', text: 'النص', image: 'الصورة' };
const templates = [
  { id: 'market', name: 'أُفق', primaryColor: '#176b61', secondaryColor: '#172e2a', pageBackgroundColor: '#f1f6f3', spacing: 'default', cardStyle: 'default' },
  { id: 'editorial', name: 'دار', primaryColor: '#78532f', secondaryColor: '#382b22', pageBackgroundColor: '#f8f0e5', spacing: 'spacious', cardStyle: 'square' },
  { id: 'pulse', name: 'نبض', primaryColor: '#263b9b', secondaryColor: '#172348', pageBackgroundColor: '#edf1fb', spacing: 'compact', cardStyle: 'default' },
  { id: 'hearth', name: 'بيت', primaryColor: '#984d36', secondaryColor: '#452f28', pageBackgroundColor: '#f9eee5', spacing: 'default', cardStyle: 'soft' },
];

export function StoreStudioScreen() {
  const { id, slug } = useLocalSearchParams<{ id?: string; slug?: string }>();
  const router = useRouter();
  const { state } = useAuth();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/my-store')} />
    <AppText variant="title" accessibilityRole="header">استوديو المتجر</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && isPublicId(id)
      ? <DraftLoader key={state.user.id + ':' + id} userId={state.user.id} id={id} slug={isPublicSlug(slug) ? slug : ''} />
      : <AppText>سجّل الدخول بحساب صاحب النشاط.</AppText>}
  </AppScreen>;
}

function DraftLoader({ id, userId, slug }: { id: string; userId: string; slug: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'studio', id];
  const query = useQuery({ queryKey: key, enabled: online !== false,
    refetchOnWindowFocus: false, queryFn: ({ signal }) => session.read((token) => api.studioDraft(id, token, signal)) });
  if (query.data) return <DraftEditor id={id} slug={slug} initial={query.data}
    saved={(result) => client.setQueryData(key, (previous: typeof result | undefined) =>
      ({ ...result, releases: result.releases ?? previous?.releases }))}
    reload={async () => { const result = await query.refetch(); return result.isSuccess ? result.data : undefined; }} />;
  return query.isError || online === false ? <ErrorState title="تعذّر فتح الاستوديو"
    description="تحقق من الاتصال وأهلية الباقة."
    onRetry={online !== false ? () => void query.refetch() : undefined} /> : <LoadingState />;
}

function DraftEditor({ id, slug, initial, reload, saved }: { id: string; slug: string; initial: ReturnType<typeof decodeStudioDraft>;
  saved: (result: ReturnType<typeof decodeStudioDraft>) => void;
  reload: () => Promise<ReturnType<typeof decodeStudioDraft> | undefined> }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const [design, setDesign] = useState(initial.draft);
  const [revision, setRevision] = useState(initial.revision);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const [preview, setPreview] = useState(false);
  const [mediaSection, setMediaSection] = useState('');
  const [color, setColor] = useState(typeof initial.draft.theme?.primaryColor === 'string' ? initial.draft.theme.primaryColor : '');
  const saving = useRef(false);
  function change(sections: StudioDraft['sections']) {
    setDesign({ ...design, sections });
    setDirty(true);
  }
  function changeProps(id: string, props: Record<string, unknown>) {
    change(design.sections.map((item) => item.id === id ? { ...item, props: { ...item.props, ...props } } : item));
  }
  function move(index: number, delta: number) {
    const next = design.sections.slice();
    const target = index + delta;
    [next[index], next[target]] = [next[target], next[index]];
    change(next);
  }
  async function save() {
    if (saving.current || !dirty || online === false || conflict) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await session.mutate((token, signal) => api.saveStudioDraft(id, revision, design, token, signal));
      setRevision(result.revision);
      setDesign(result.draft);
      saved(result);
      setDirty(false);
      setMessage('حُفظت المسودة.');
    } catch (error) {
      const stale = !!error && typeof error === 'object' && 'status' in error && error.status === 409;
      setConflict(stale);
      setMessage(stale ? 'تغيّرت المسودة على الخادم. يمكنك تحميل النسخة المحفوظة.' : 'تعذّر حفظ المسودة.');
    } finally { saving.current = false; setBusy(false); }
  }
  async function publish(release?: string) {
    if (saving.current || dirty || conflict || online === false) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (release) await session.mutate((token, signal) => api.restoreStudioRelease(id, release, revision, token, signal));
      else {
        const next = await session.mutate((token, signal) => api.publishStudioDraft(id, revision, token, signal));
        setRevision(next);
        saved({ draft: design, revision: next, releases: initial.releases });
      }
      const updated = await reload();
      if (updated) { setRevision(updated.revision); setDesign(updated.draft); }
      else if (release) setConflict(true);
      setMessage(release ? 'استُعيد الإصدار ونُشر.' : 'نُشر تصميم المتجر.');
    } catch (error) {
      const stale = !!error && typeof error === 'object' && 'status' in error && error.status === 409;
      setConflict(stale);
      setMessage(stale ? 'تغيّرت المسودة على الخادم.' : 'تعذّر نشر التصميم.');
    } finally { saving.current = false; setBusy(false); }
  }
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    <AppOptionPicker label="القالب" options={templates} allowEmpty={false} value={design.templateId} disabled={busy}
      change={(value) => {
        const selected = templates.find((template) => template.id === value);
        if (!selected) return;
        const { id: templateId, name: _name, ...palette } = selected;
        setDesign({ ...design, templateId, theme: { ...design.theme, ...palette } });
        setColor(palette.primaryColor);
        setDirty(true);
      }} />
    <AppInput label="اللون الأساسي" value={color} editable={!busy} maxLength={7} onChangeText={(value) => {
      setColor(value);
      if (designColor(value)) {
        setDesign({ ...design, theme: { ...design.theme, primaryColor: value } });
        setDirty(true);
      }
    }} />
    <AppOptionPicker label="إضافة قسم" options={Object.entries(labels).filter(([type]) => type !== 'catalog')
      .map(([id, name]) => ({ id, name }))} allowEmpty={false} disabled={busy || design.sections.length >= 32}
      change={(value) => {
        if (!Object.hasOwn(labels, value) || value === 'catalog') return;
        const type = value as Exclude<keyof typeof labels, 'catalog'>;
        const props = type === 'image' ? { image: '' } : type === 'slideshow' ? { slides: [] }
          : type === 'productCollection' ? { productIds: [], source: 'recent' } : {};
        change([...design.sections, { id: 'section-' + Date.now().toString(36), type, enabled: true, props }]);
      }} />
    {!!slug && <AppButton label="معاينة التصميم" tone="secondary" disabled={busy || online === false}
      onPress={() => setPreview(true)} />}
    {conflict && <AppButton label="تحميل النسخة المحفوظة والتخلي عن تعديلاتي" tone="secondary"
      disabled={busy || online === false} onPress={() => {
        setBusy(true);
        void reload().then((result) => {
          if (!result) return;
          setDesign(result.draft); setRevision(result.revision); setDirty(false); setConflict(false); setMessage('');
        }).finally(() => setBusy(false));
      }} />}
    {design.sections.map((section, index) => <AppCard key={section.id}>
      <AppText variant="label">{labels[section.type]}</AppText>
      {section.type !== 'catalog' && <AppButton label={section.enabled ? 'إخفاء القسم' : 'إظهار القسم'}
        tone="secondary" disabled={busy} onPress={() => change(design.sections.map((item) =>
          item.id === section.id ? { ...item, enabled: !item.enabled } : item))} />}
      {(['banner', 'story', 'text', 'productCollection', 'categories'] as string[]).includes(section.type) &&
        <AppInput label="العنوان" value={typeof section.props.title === 'string' ? section.props.title : ''}
          editable={!busy} maxLength={100} onChangeText={(title) => change(design.sections.map((item) =>
            item.id === section.id ? { ...item, props: { ...item.props, title } } : item))} />}
      {['banner', 'story', 'text'].includes(section.type) && <AppInput label="النص" multiline
        value={typeof section.props.text === 'string' ? section.props.text : ''} editable={!busy}
        maxLength={section.type === 'banner' ? 300 : 1200} onChangeText={(text) => change(design.sections.map((item) =>
          item.id === section.id ? { ...item, props: { ...item.props, text } } : item))} />}
      {(section.type === 'banner' || section.type === 'image') && <AppButton label="اختيار صورة" tone="secondary"
        disabled={busy || online === false} onPress={() => setMediaSection(section.id)} />}
      {(section.type === 'banner' || section.type === 'image') && <>
        <AppInput label="وصف الصورة" value={typeof section.props.alt === 'string' ? section.props.alt : ''}
          editable={!busy} maxLength={160} onChangeText={(alt) => changeProps(section.id, { alt })} />
        {!!section.props.image && <AppButton label="إزالة الصورة من القسم" tone="secondary" disabled={busy}
          onPress={() => changeProps(section.id, { image: '' })} />}
      </>}
      {section.type === 'banner' && <>
        <AppInput label="عنوان الزر" value={typeof section.props.buttonLabel === 'string' ? section.props.buttonLabel : ''}
          editable={!busy} maxLength={30} onChangeText={(buttonLabel) => changeProps(section.id, { buttonLabel })} />
        <AppOptionPicker label="وجهة الزر" options={[{ id: 'products', name: 'المنتجات' },
          { id: 'story', name: 'القصة' }, { id: 'contact', name: 'التواصل' }]} allowEmpty={false} disabled={busy}
          value={typeof section.props.buttonTarget === 'string' ? section.props.buttonTarget : 'products'}
          change={(buttonTarget) => changeProps(section.id, { buttonTarget })} />
      </>}
      {section.type === 'productCollection' && <AppOptionPicker label="مصدر المنتجات" options={[
        { id: 'manual', name: 'اختيار يدوي' }, { id: 'featured', name: 'المميزة' },
        { id: 'recent', name: 'الأحدث' }, { id: 'discounts', name: 'التخفيضات' },
      ]} allowEmpty={false} disabled={busy} value={typeof section.props.source === 'string' ? section.props.source : 'manual'}
        change={(source) => changeProps(section.id, { source })} />}
      {section.type !== 'catalog' && <AppButton label="حذف القسم من المسودة" tone="secondary" disabled={busy}
        onPress={() => change(design.sections.filter((item) => item.id !== section.id))} />}
      <AppButton label="تحريك لأعلى" tone="secondary" disabled={busy || index === 0} onPress={() => move(index, -1)} />
      <AppButton label="تحريك لأسفل" tone="secondary" disabled={busy || index === design.sections.length - 1} onPress={() => move(index, 1)} />
    </AppCard>)}
    <AppButton label="حفظ المسودة" loading={busy} disabled={!dirty || conflict || online === false} onPress={() => void save()} />
    <AppButton label="نشر التصميم" tone="secondary" disabled={busy || dirty || conflict || online === false || revision === 0}
      onPress={() => Alert.alert('نشر التصميم', 'سيظهر التصميم المحفوظ في واجهة المتجر العامة.', [
        { text: 'رجوع', style: 'cancel' }, { text: 'نشر', onPress: () => void publish() },
      ])} />
    {!!initial.releases?.length && <AppCard>
      <AppText variant="subtitle">سجل الإصدارات</AppText>
      {initial.releases.map((release, index) => <AppCard key={release.id}>
        <AppText>{Number.isFinite(Date.parse(release.date)) ? new Date(release.date).toLocaleString('ar') : release.id}</AppText>
        {index === 0 ? <AppText>الإصدار المنشور</AppText> : <AppButton label="استعادة ونشر" tone="secondary"
          disabled={busy || dirty || conflict || online === false} onPress={() => Alert.alert('استعادة الإصدار',
            'سيُنشر هذا الإصدار ويحل محل التصميم المنشور.', [
              { text: 'رجوع', style: 'cancel' }, { text: 'استعادة', onPress: () => void publish(release.id) },
            ])} />}
      </AppCard>)}
    </AppCard>}
    {preview && <StudioPreview id={id} slug={slug} design={design} close={() => setPreview(false)} />}
    {!!mediaSection && <StudioMedia id={id} close={() => setMediaSection('')} select={(image) => {
      change(design.sections.map((item) => item.id === mediaSection ? { ...item, props: { ...item.props, image } } : item));
      setMediaSection('');
    }} />}
  </>;
}
