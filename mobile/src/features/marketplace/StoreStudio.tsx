import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { displayDate } from '../../design/display-format';
import { Badge } from '../../components/Badge';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicId, isPublicSlug, type DirectoryType } from '../../api/marketplace';
import type { decodeStudioDraft, StudioDraft } from '../../api/store-design';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppIcon } from '../../components/AppIcon';
import { AppModal } from '../../components/AppModal';
import { AppNavRow } from '../../components/AppNavRow';
import { AppSwitch } from '../../components/AppSwitch';
import { AppSegmented } from '../../components/AppSegmented';
import { space } from '../../design/tokens';
import { useAppTheme } from '../../design/theme';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { StudioMedia, StudioPreview } from './StudioMedia';
import { StudioAppearance } from './StudioAppearance';

const labels = { intro: 'التعريف', banner: 'اللافتة', slideshow: 'عرض الشرائح', story: 'القصة', catalog: 'الكتالوج',
  productCollection: 'مجموعة منتجات', categories: 'الأقسام', text: 'النص', image: 'الصورة' };
const templates = [
  { id: 'market', name: 'أُفق', primaryColor: '#176b61', secondaryColor: '#172e2a', pageBackgroundColor: '#f1f6f3', spacing: 'default', cardStyle: 'default' },
  { id: 'editorial', name: 'دار', primaryColor: '#78532f', secondaryColor: '#382b22', pageBackgroundColor: '#f8f0e5', spacing: 'spacious', cardStyle: 'square' },
  { id: 'pulse', name: 'نبض', primaryColor: '#263b9b', secondaryColor: '#172348', pageBackgroundColor: '#edf1fb', spacing: 'compact', cardStyle: 'default' },
  { id: 'hearth', name: 'بيت', primaryColor: '#984d36', secondaryColor: '#452f28', pageBackgroundColor: '#f9eee5', spacing: 'default', cardStyle: 'soft' },
];

export function StoreStudioScreen() {
  const { id, slug, type } = useLocalSearchParams<{ id?: string; slug?: string; type?: DirectoryType }>();
  const router = useRouter();
  const { state } = useAuth();
  return <AppScreen standalone compact header={<AppSubpageHeading fallback="/market/my-store" title="استوديو التصميم" />}>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && isPublicId(id)
      ? <DraftLoader key={state.user.id + ':' + id} userId={state.user.id} id={id} slug={isPublicSlug(slug) ? slug : ''} type={type === 'family-production' ? type : 'store'} />
      : <AppText>سجّل الدخول بحساب صاحب النشاط.</AppText>}
  </AppScreen>;
}

function DraftLoader({ id, userId, slug, type }: { id: string; userId: string; slug: string; type: DirectoryType }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'studio', id];
  const query = useQuery({ queryKey: key, enabled: online !== false,
    refetchOnWindowFocus: false, queryFn: ({ signal }) => session.read((token) => api.studioDraft(id, token, signal)) });
  if (query.data) return <DraftEditor id={id} slug={slug} userId={userId} type={type} initial={query.data}
    saved={(result) => client.setQueryData(key, (previous: typeof result | undefined) =>
      ({ ...result, releases: result.releases ?? previous?.releases }))}
    reload={async () => { const result = await query.refetch(); return result.isSuccess ? result.data : undefined; }} />;
  return query.isError || online === false ? <ErrorState title="تعذّر فتح الاستوديو"
    description="تحقق من الاتصال وأهلية الباقة."
    onRetry={online !== false ? () => void query.refetch() : undefined} /> : <LoadingState />;
}

function DraftEditor({ id, slug, userId, type, initial, reload, saved }: { id: string; slug: string; userId: string; type: DirectoryType; initial: ReturnType<typeof decodeStudioDraft>;
  saved: (result: ReturnType<typeof decodeStudioDraft>) => void;
  reload: () => Promise<ReturnType<typeof decodeStudioDraft> | undefined> }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const { colors } = useAppTheme();
  const [design, setDesign] = useState(initial.draft);
  const [undoStack, setUndoStack] = useState<StudioDraft[]>([]);
  const [redoStack, setRedoStack] = useState<StudioDraft[]>([]);
  const committed = useRef(initial.draft);
  const [revision, setRevision] = useState(initial.revision);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const [panel, setPanel] = useState<'preview' | 'appearance' | 'sections' | 'history'>(slug ? 'preview' : 'appearance');
  const [sectionEditor, setSectionEditor] = useState<string | null>(null);
  const [mediaTarget, setMediaTarget] = useState<{ section: string; slide?: number; category?: string } | null>(null);
  const [productPage, setProductPage] = useState(1);
  const owner = useQuery({ queryKey: ['private', 'native', userId, 'studio-owner', id, type], enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const products = useQuery({ queryKey: ['private', 'native', userId, 'studio-products', id, type, productPage],
    enabled: online !== false && owner.data?.id === id && design.sections.some((section) => section.type === 'productCollection' && (section.props.source ?? 'manual') === 'manual'),
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProducts(type, productPage, 'approved', '', token, signal)) });
  const categories = owner.data?.id === id ? owner.data.categories : [];
  const saving = useRef(false);
  function edit(next: StudioDraft) {
    setUndoStack((history) => [...history.slice(-39), design]);
    setRedoStack([]);
    setDesign(next);
    setDirty(next !== committed.current);
  }
  function change(sections: StudioDraft['sections']) { edit({ ...design, sections }); }
  function acceptSaved(next: StudioDraft) {
    committed.current = next;
    setDesign(next);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
  }
  function historyStep(redo: boolean) {
    const source = redo ? redoStack : undoStack;
    const next = source.at(-1);
    if (!next) return;
    if (redo) {
      setRedoStack(source.slice(0, -1));
      setUndoStack((history) => [...history, design]);
    } else {
      setUndoStack(source.slice(0, -1));
      setRedoStack((history) => [...history, design]);
    }
    setDesign(next);
    setDirty(next !== committed.current);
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
      acceptSaved(result.draft);
      saved(result);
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
      if (updated) { setRevision(updated.revision); acceptSaved(updated.draft); }
      else if (release) setConflict(true);
      setMessage(release ? 'استُعيد الإصدار ونُشر.' : 'نُشر تصميم المتجر.');
    } catch (error) {
      const stale = !!error && typeof error === 'object' && 'status' in error && error.status === 409;
      setConflict(stale);
      setMessage(stale ? 'تغيّرت المسودة على الخادم.' : 'تعذّر نشر التصميم.');
    } finally { saving.current = false; setBusy(false); }
  }
  return <>
    {owner.isError && <ErrorState title="تعذّر تحميل بيانات النشاط"
      description="أعد المحاولة لاسترجاع فئات النشاط وخيارات اختيار المنتجات."
      onRetry={online === false ? undefined : () => void owner.refetch()} />}
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    <View style={styles.workspace}>
      {!!owner.data?.name && <AppText variant="label">{owner.data.name}</AppText>}
      <AppText variant="caption">{conflict ? 'توجد نسخة أحدث على الخادم' : dirty ? 'تغييرات تنتظر الحفظ' : revision > 0 ? 'المسودة محفوظة' : 'المسودة لم تُحفظ بعد'}</AppText>
      <View style={styles.releaseActions}>
        <AppButton layout="icon" label="تراجع عن التعديل" icon="arrow-undo-outline" tone="secondary"
          disabled={busy || !undoStack.length} onPress={() => historyStep(false)} />
        <AppButton layout="icon" label="إعادة التعديل" icon="arrow-redo-outline" tone="secondary"
          disabled={busy || !redoStack.length} onPress={() => historyStep(true)} />
        <View style={styles.releaseAction}><AppButton label="حفظ المسودة" tone={dirty ? 'primary' : 'secondary'} loading={busy}
          disabled={!dirty || conflict || online === false} onPress={() => void save()} /></View>
        <View style={styles.releaseAction}><AppButton label="نشر التصميم" tone={dirty ? 'secondary' : 'primary'}
          disabled={busy || dirty || conflict || online === false || revision === 0}
          onPress={() => Alert.alert('نشر التصميم', 'سيظهر التصميم المحفوظ في واجهة المتجر العامة.', [
            { text: 'رجوع', style: 'cancel' }, { text: 'نشر', onPress: () => void publish() },
          ])} /></View>
      </View>
      {conflict && <AppButton label="تحميل النسخة المحفوظة والتخلي عن تعديلاتي" tone="secondary"
        disabled={busy || online === false} onPress={() => {
          setBusy(true);
          void reload().then((result) => {
            if (!result) return;
            acceptSaved(result.draft); setRevision(result.revision); setConflict(false); setMessage('');
          }).finally(() => setBusy(false));
        }} />}
    </View>
    <AppSegmented label="أقسام الاستوديو" value={panel} onChange={setPanel} options={[
      ...(slug ? [{ value: 'preview' as const, label: 'المعاينة' }] : []),
      { value: 'appearance', label: 'المظهر' }, { value: 'sections', label: 'الأقسام' }, { value: 'history', label: 'الإصدارات' },
    ]} />
    {panel === 'preview' && slug && (online === false ? <AppText>اتصل بالإنترنت لمعاينة المسودة.</AppText>
      : <StudioPreview id={id} slug={slug} design={design} />)}
    <View style={[styles.appearance, panel !== 'appearance' && styles.inactive]}>
    <AppText variant="subtitle" accessibilityRole="header">القوالب</AppText>
    <View style={styles.templateGrid}>
      {templates.map((selected) => {
        const { id: templateId, name: _name, ...palette } = selected;
        const selectedNow = design.templateId === templateId;
        return <Pressable key={templateId} accessibilityRole="button" accessibilityLabel={selected.name}
          accessibilityState={{ selected: selectedNow, disabled: busy }} disabled={busy}
          style={[styles.template, { borderColor: selectedNow ? colors.selected : colors.border, backgroundColor: colors.surface }]}
          onPress={() => {
            if (selectedNow) return;
            edit({ ...design, templateId, theme: { ...design.theme, ...palette } });
          }}>
          <View style={[styles.templatePreview, { backgroundColor: palette.pageBackgroundColor }]}>
            <View style={styles.templatePreview}>
              <AppText variant="caption" numberOfLines={1} color={palette.secondaryColor}>واجهة المتجر</AppText>
              <View style={[styles.templateHero, { backgroundColor: palette.primaryColor,
                borderRadius: palette.cardStyle === 'square' ? 2 : palette.cardStyle === 'soft' ? 14 : 7 }]} />
              <View style={styles.templateGrid}>
                {['منتج', 'منتج'].map((sample, index) => <View key={index} style={[styles.templateTile,
                  { backgroundColor: '#ffffff' }]}>
                  <AppText variant="caption" numberOfLines={1} color={palette.secondaryColor}>{sample}</AppText>
                </View>)}
              </View>
            </View>
          </View>
          <AppText variant="label">{selected.name}</AppText>
        </Pressable>;
      })}
    </View>
    <StudioAppearance theme={design.theme} disabled={busy} update={(key, value) => {
      if (design.theme?.[key] === value) return;
      const theme = { ...design.theme };
      if (value === undefined) delete theme[key];
      else theme[key] = value;
      edit({ ...design, theme });
    }} />
    </View>
    {panel === 'sections' && <>
    <AppOptionPicker label="إضافة قسم" options={Object.entries(labels).filter(([type]) => type !== 'catalog')
      .map(([id, name]) => ({ id, name }))} allowEmpty={false} disabled={busy || design.sections.length >= 32}
      change={(value) => {
        if (!Object.hasOwn(labels, value) || value === 'catalog') return;
        const type = value as Exclude<keyof typeof labels, 'catalog'>;
        const props = type === 'image' ? { image: '' } : type === 'slideshow' ? { slides: [] }
          : type === 'productCollection' ? { productIds: [], source: 'recent' } : {};
        const sectionId = 'section-' + Date.now().toString(36);
        change([...design.sections, { id: sectionId, type, enabled: true, props }]);
        setSectionEditor(sectionId);
      }} />
    {design.sections.map((section, index) => {
      const slides = Array.isArray(section.props.slides) ? section.props.slides as Record<string, unknown>[] : [];
      const storyImages = Array.isArray(section.props.images) ? section.props.images.filter((item): item is string => typeof item === 'string') : [];
      const categoryItems = Array.isArray(section.props.items) ? section.props.items as { categoryId: string; image: string; alt?: string }[] : [];
      const productIds = Array.isArray(section.props.productIds) ? section.props.productIds.filter(isPublicId) : [];
      const updateSlide = (slideIndex: number, fields: Record<string, unknown>) => changeProps(section.id, {
        slides: slides.map((slide, at) => at === slideIndex ? { ...slide, ...fields } : slide),
      });
      const moveSlide = (from: number, to: number) => {
        const reordered = slides.slice();
        [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
        changeProps(section.id, { slides: reordered });
      };
      return <View key={section.id}>
      <View style={styles.sectionRow}>
        <View style={styles.releaseAction}><AppNavRow action icon="layers-outline"
          label={labels[section.type] + (typeof section.props.title === 'string' && section.props.title.trim() ? ' · ' + section.props.title.trim() : '') + (section.enabled ? '' : ' · مخفي')} disabled={busy} onPress={() => setSectionEditor(section.id)} /></View>
        <AppButton layout="icon" icon="arrow-up-outline" label="تحريك لأعلى" tone="secondary" disabled={busy || index === 0} onPress={() => move(index, -1)} />
        <AppButton layout="icon" icon="arrow-down-outline" label="تحريك لأسفل" tone="secondary" disabled={busy || index === design.sections.length - 1} onPress={() => move(index, 1)} />
      </View>
      {sectionEditor === section.id && <AppModal sheet open title={labels[section.type]} onClose={() => setSectionEditor(null)}>
      {section.type !== 'catalog' && <AppSwitch label="إظهار القسم" value={section.enabled}
        disabled={busy} onChange={(enabled) => change(design.sections.map((item) =>
          item.id === section.id ? { ...item, enabled } : item))} />}
      {(['banner', 'story', 'text', 'productCollection', 'categories'] as string[]).includes(section.type) &&
        <AppInput label="العنوان" value={typeof section.props.title === 'string' ? section.props.title : ''}
          editable={!busy} maxLength={100} onChangeText={(title) => change(design.sections.map((item) =>
            item.id === section.id ? { ...item, props: { ...item.props, title } } : item))} />}
      {['banner', 'story', 'text'].includes(section.type) && <AppInput label="النص" multiline
        value={typeof section.props.text === 'string' ? section.props.text : ''} editable={!busy}
        maxLength={section.type === 'banner' ? 300 : 1200} onChangeText={(text) => change(design.sections.map((item) =>
          item.id === section.id ? { ...item, props: { ...item.props, text } } : item))} />}
      {(section.type === 'banner' || section.type === 'image') && <AppButton label="اختيار صورة" tone="secondary"
        disabled={busy || online === false} onPress={() => setMediaTarget({ section: section.id })} />}
      {section.type === 'story' && <>
        <AppButton label={`إضافة صورة للقصة (${storyImages.length}/3)`} tone="secondary" disabled={busy || online === false || storyImages.length >= 3}
          onPress={() => setMediaTarget({ section: section.id })} />
        {storyImages.map((image, index) => <AppButton key={`${image}:${index}`} label={`إزالة صورة القصة ${index + 1}`} tone="secondary" disabled={busy}
          onPress={() => changeProps(section.id, { images: storyImages.filter((_, at) => at !== index) })} />)}
      </>}
      {section.type === 'slideshow' && <>
        <AppButton label={section.props.autoplay === true ? 'إيقاف التشغيل التلقائي' : 'تشغيل الشرائح تلقائيًا'} tone="secondary" disabled={busy}
          onPress={() => changeProps(section.id, { autoplay: section.props.autoplay !== true })} />
        <AppOptionPicker label="مدة عرض الشريحة" value={String(section.props.intervalMs ?? 6000)} disabled={busy} allowEmpty={false}
          options={Array.from({ length: 11 }, (_, index) => ({ id: String((index + 5) * 1000), name: `${index + 5} ثوانٍ` }))}
          change={(value) => changeProps(section.id, { intervalMs: Number(value) })} />
        {slides.map((slide, slideIndex) => <AppCard key={slideIndex}>
          <AppText variant="label">الشريحة {slideIndex + 1}</AppText>
          {([['title', 'العنوان', 100], ['text', 'النص', 300], ['alt', 'وصف الصورة', 160], ['buttonLabel', 'عنوان الزر', 30]] as const).map(([key, caption, limit]) =>
            <AppInput key={key} label={caption} value={typeof slide[key] === 'string' ? slide[key] : ''} editable={!busy} maxLength={limit}
              onChangeText={(value) => updateSlide(slideIndex, { [key]: value })} />)}
          <AppOptionPicker label="وجهة الزر" value={typeof slide.buttonTarget === 'string' ? slide.buttonTarget : 'products'} disabled={busy} allowEmpty={false}
            options={[{ id: 'products', name: 'المنتجات' }, { id: 'story', name: 'القصة' }, { id: 'contact', name: 'التواصل' }]}
            change={(buttonTarget) => updateSlide(slideIndex, { buttonTarget })} />
          <AppButton label="اختيار صورة الشريحة" tone="secondary" disabled={busy || online === false} onPress={() => setMediaTarget({ section: section.id, slide: slideIndex })} />
          {slide.image ? <AppButton label="إزالة صورة الشريحة" tone="secondary" disabled={busy} onPress={() => updateSlide(slideIndex, { image: '' })} /> : null}
          <AppButton label="تحريك الشريحة لأعلى" tone="secondary" disabled={busy || slideIndex === 0} onPress={() => moveSlide(slideIndex, slideIndex - 1)} />
          <AppButton label="تحريك الشريحة لأسفل" tone="secondary" disabled={busy || slideIndex === slides.length - 1} onPress={() => moveSlide(slideIndex, slideIndex + 1)} />
          <AppButton label="حذف الشريحة" tone="secondary" disabled={busy} onPress={() => changeProps(section.id, { slides: slides.filter((_, at) => at !== slideIndex) })} />
        </AppCard>)}
        <AppButton label="إضافة شريحة" tone="secondary" disabled={busy || slides.length >= 6}
          onPress={() => changeProps(section.id, { slides: [...slides, { title: '' }] })} />
      </>}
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
      {section.type === 'productCollection' && (section.props.source ?? 'manual') === 'manual' && <>
        <AppOptionPicker label={`إضافة منتج (${productIds.length}/8)`} allowEmpty={false} disabled={busy || productIds.length >= 8}
          options={(products.data?.products ?? []).filter((product) => !product.archived && !product.sold && !productIds.includes(product.id))
            .map((product) => ({ id: product.id, name: product.title }))}
          change={(productId) => changeProps(section.id, { productIds: [...productIds, productId] })} />
        {products.isError && <AppButton label="إعادة تحميل المنتجات" tone="secondary" onPress={() => void products.refetch()} />}
        {productPage > 1 && <AppButton label="المنتجات السابقة" tone="secondary" disabled={busy} onPress={() => setProductPage(productPage - 1)} />}
        {(products.data?.pages ?? 0) > productPage && <AppButton label="المنتجات التالية" tone="secondary" disabled={busy} onPress={() => setProductPage(productPage + 1)} />}
        {productIds.map((productId, at) => <AppButton key={productId} label={`إزالة ${products.data?.products.find((product) => product.id === productId)?.title ?? `المنتج ${at + 1}`}`} tone="secondary" disabled={busy}
          onPress={() => changeProps(section.id, { productIds: productIds.filter((value) => value !== productId) })} />)}
      </>}
      {section.type === 'categories' && <>
        <AppOptionPicker label="إضافة فئة" options={categories.filter((row) => !categoryItems.some((item) => item.categoryId === row.id))} allowEmpty={false}
          disabled={busy || categoryItems.length >= 12} change={(categoryId) => changeProps(section.id, { items: [...categoryItems, { categoryId, image: '' }] })} />
        {categoryItems.map((item) => <AppCard key={item.categoryId}>
          <AppText>{categories.find((category) => category.id === item.categoryId)?.name ?? 'فئة المتجر'}</AppText>
          <AppButton label="اختيار صورة الفئة" tone="secondary" disabled={busy || online === false}
            onPress={() => setMediaTarget({ section: section.id, category: item.categoryId })} />
          <AppInput label="وصف صورة الفئة" maxLength={160} value={item.alt ?? ''} editable={!busy} onChangeText={(alt) => changeProps(section.id, {
            items: categoryItems.map((row) => row.categoryId === item.categoryId ? { ...row, alt } : row),
          })} />
          <AppButton label="إزالة الفئة" tone="secondary" disabled={busy} onPress={() => changeProps(section.id, { items: categoryItems.filter((row) => row.categoryId !== item.categoryId) })} />
        </AppCard>)}
      </>}
      {section.type !== 'catalog' && <AppNavRow action danger icon="trash-outline" label="حذف القسم من المسودة" disabled={busy}
        onPress={() => { change(design.sections.filter((item) => item.id !== section.id)); setSectionEditor(null); }} />}
      </AppModal>}
    </View>;
    })}
    </>}
    {panel === 'history' && <View style={styles.workspace}>
      <AppText variant="subtitle">سجل الإصدارات</AppText>
      {!initial.releases?.length && <AppText>لا توجد إصدارات منشورة بعد.</AppText>}
      {initial.releases?.map((release, index) => <AppCard key={release.id}>
        <AppText variant="label">{displayDate(release.date) || 'تاريخ النشر غير متاح'}</AppText>
        {index === 0 ? <Badge label="التصميم المعروض حاليًا" tone="success" /> : <AppButton label="استعادة ونشر" tone="secondary"
          disabled={busy || dirty || conflict || online === false} onPress={() => Alert.alert('استعادة الإصدار',
            'سيُنشر هذا الإصدار ويحل محل التصميم المنشور.', [
              { text: 'رجوع', style: 'cancel' }, { text: 'استعادة', onPress: () => void publish(release.id) },
            ])} />}
      </AppCard>)}
    </View>}
    {mediaTarget && <StudioMedia id={id} close={() => setMediaTarget(null)} select={(image) => {
      const section = design.sections.find((item) => item.id === mediaTarget.section);
      if (section?.type === 'slideshow' && Array.isArray(section.props.slides)) {
        changeProps(section.id, { slides: section.props.slides.map((slide, at) => at === mediaTarget.slide ? { ...slide, image } : slide) });
      } else if (section?.type === 'story') {
        const images = Array.isArray(section.props.images) ? section.props.images : [];
        if (images.length < 3) changeProps(section.id, { images: [...images, image] });
      } else if (section?.type === 'categories' && Array.isArray(section.props.items)) {
        changeProps(section.id, { items: section.props.items.map((item) => item.categoryId === mediaTarget.category ? { ...item, image } : item) });
      } else if (section) changeProps(section.id, { image });
      setMediaTarget(null);
    }} />}
  </>;
}

const styles = StyleSheet.create({
  workspace: { gap: space.xs },
  templateGrid: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  template: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: 12, padding: space.sm, gap: space.xs },
  templatePreview: { gap: space.xs, padding: space.sm, borderRadius: 8 },
  templateHero: { height: 30 },
  templateTile: { minHeight: 24, flex: 1, borderRadius: 3, paddingHorizontal: space.xs },
  sectionRow: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.xs },
  releaseActions: { flexDirection: 'row', gap: space.sm },
  releaseAction: { flex: 1, minWidth: 0 },
  appearance: { gap: space.md },
  inactive: { display: 'none' },
});
