import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import { isPublicId } from '../../api/marketplace';
import type { decodeStudioDraft, StudioDraft } from '../../api/store-design';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const labels = { intro: 'التعريف', banner: 'اللافتة', slideshow: 'عرض الشرائح', story: 'القصة', catalog: 'الكتالوج',
  productCollection: 'مجموعة منتجات', categories: 'الأقسام', text: 'النص', image: 'الصورة' };

export function StoreStudioScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { state } = useAuth();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/my-store')} />
    <AppText variant="title" accessibilityRole="header">استوديو المتجر</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && isPublicId(id)
      ? <DraftLoader key={state.user.id + ':' + id} userId={state.user.id} id={id} />
      : <AppText>سجّل الدخول بحساب صاحب النشاط.</AppText>}
  </AppScreen>;
}

function DraftLoader({ id, userId }: { id: string; userId: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'studio', id];
  const query = useQuery({ queryKey: key, enabled: online !== false,
    refetchOnWindowFocus: false, queryFn: ({ signal }) => session.read((token) => api.studioDraft(id, token, signal)) });
  if (query.data) return <DraftEditor id={id} initial={query.data}
    saved={(result) => client.setQueryData(key, result)}
    reload={async () => { const result = await query.refetch(); return result.isSuccess ? result.data : undefined; }} />;
  return query.isError || online === false ? <ErrorState title="تعذّر فتح الاستوديو"
    description="تحقق من الاتصال وأهلية الباقة."
    onRetry={online !== false ? () => void query.refetch() : undefined} /> : <LoadingState />;
}

function DraftEditor({ id, initial, reload, saved }: { id: string; initial: ReturnType<typeof decodeStudioDraft>;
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
  const saving = useRef(false);
  function change(sections: StudioDraft['sections']) {
    setDesign({ ...design, sections });
    setDirty(true);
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
  async function publish() {
    if (saving.current || dirty || conflict || online === false) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const next = await session.mutate((token, signal) => api.publishStudioDraft(id, revision, token, signal));
      setRevision(next);
      saved({ draft: design, revision: next });
      setMessage('نُشر تصميم المتجر.');
    } catch (error) {
      const stale = !!error && typeof error === 'object' && 'status' in error && error.status === 409;
      setConflict(stale);
      setMessage(stale ? 'تغيّرت المسودة على الخادم.' : 'تعذّر نشر التصميم.');
    } finally { saving.current = false; setBusy(false); }
  }
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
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
      <AppButton label="تحريك لأعلى" tone="secondary" disabled={busy || index === 0} onPress={() => move(index, -1)} />
      <AppButton label="تحريك لأسفل" tone="secondary" disabled={busy || index === design.sections.length - 1} onPress={() => move(index, 1)} />
    </AppCard>)}
    <AppButton label="حفظ المسودة" loading={busy} disabled={!dirty || conflict || online === false} onPress={() => void save()} />
    <AppButton label="نشر التصميم" tone="secondary" disabled={busy || dirty || conflict || online === false || revision === 0}
      onPress={() => Alert.alert('نشر التصميم', 'سيظهر التصميم المحفوظ في واجهة المتجر العامة.', [
        { text: 'رجوع', style: 'cancel' }, { text: 'نشر', onPress: () => void publish() },
      ])} />
  </>;
}
