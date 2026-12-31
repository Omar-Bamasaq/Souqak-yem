import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import type { StudioDraft } from '../../api/store-design';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppModal } from '../../components/AppModal';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { prepareImage } from '../../storage/upload-images';
import { StoreSections, StudioPreviewContext, StudioPrivateImage } from './StoreSections';
import { AdCard } from './Cards';
import { AppText } from '../../components/AppText';
import { SurfaceTheme } from '../../design/theme';
import { StoreTypography } from './StoreTypography';

export function StudioMedia({ id, select, close }: { id: string; select: (asset: string) => void; close: () => void }) {
  const { state, session } = useAuth();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const media = useInfiniteQuery({ queryKey: ['private', 'native', user, 'studio-assets', id], initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => session.read((token) => api.studioMedia(id, pageParam, token, signal)),
    getNextPageParam: (page) => page.next ?? undefined, enabled: !!user });
  async function upload() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (selection.canceled) return;
      const image = await prepareImage(selection.assets[0]);
      const body = new FormData();
      body.append('image', { uri: image.uri, name: 'studio.jpg', type: 'image/jpeg' } as unknown as Blob);
      select(await session.mutate((token, signal) => api.uploadStudioMedia(id, body, token, signal)));
      void media.refetch();
    } catch { setError('تعذّر رفع الصورة.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <AppModal open title="وسائط الاستوديو" onClose={() => { if (!active.current) close(); }}>
    <AppButton label="رفع صورة" loading={busy} onPress={() => void upload()} />
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
    {media.isPending ? <LoadingState /> : media.isError ? <ErrorState title="تعذّر تحميل الوسائط"
      description="تحقق من الاتصال." onRetry={() => void media.refetch()} /> : media.data.pages.flatMap((page) => page.items)
      .map((asset) => <StudioAsset key={asset.id} id={id} asset={asset} select={select} disabled={busy} />)}
    {media.hasNextPage && <AppButton label="تحميل المزيد" disabled={busy || media.isFetching}
      onPress={() => void media.fetchNextPage()} />}
  </AppModal>;
}

function StudioAsset({ id, asset, select, disabled }: {
  id: string; asset: { id: string; name: string }; select: (id: string) => void; disabled: boolean;
}) {
  return <>
    <StudioPrivateImage storeId={id} asset={asset.id} variant="thumb" label={asset.name} />
    <AppButton label={asset.name ? 'اختيار ' + asset.name : 'اختيار الصورة'} disabled={disabled} onPress={() => select(asset.id)} />
  </>;
}

export function StudioPreview({ id, slug, design, close }: { id: string; slug: string; design: StudioDraft; close?: () => void }) {
  const { state, session } = useAuth();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({ queryKey: ['private', 'native', user, 'studio-preview', id, design], enabled: !!user,
    gcTime: 0, retry: false, queryFn: async ({ signal }) => {
      const [store, preview] = await Promise.all([
        api.store(slug, signal),
        session.read((token) => api.previewStudio(id, design, token, signal)),
      ]);
      if (store.store.id !== id) throw new Error('Store mismatch');
      return { ...store, design: preview.view, designProducts: preview.products, designCollections: preview.collections };
    } });
  const content = query.isPending ? <LoadingState /> : query.isError ? <ErrorState title="تعذّرت المعاينة"
      description="تحقق من الاتصال ومحتوى المسودة." onRetry={() => void query.refetch()} /> :
      <StudioPreviewContent root={query.data} />;
  return close ? <AppModal open title="معاينة التصميم" onClose={close}>{content}</AppModal> : content;
}

function StudioPreviewContent({ root }: { root: Awaited<ReturnType<typeof api.store>> }) {
  const [category, setCategory] = useState('');
  const [target, setTarget] = useState<'products' | 'story' | 'contact' | null>(null);
  const sections = root.design?.sections ?? [];
  const catalog = useQuery({ queryKey: ['public', api.origin, 'studio-catalog', root.store.slug, category],
    enabled: !!category, queryFn: ({ signal }) => api.storeCatalog(root.store.slug, { page: 1, category }, signal) });
  const items = category ? catalog.data?.items ?? [] : root.items;
  return <StudioPreviewContext.Provider value><StoreTypography font={root.design?.font}><SurfaceTheme background={root.design?.pageBackgroundColor}>
    <SurfaceTheme background={root.design?.storeInfoBackgroundColor}>
      <AppText variant="title" style={{ backgroundColor: root.design?.storeInfoBackgroundColor }}>{root.store.name}</AppText>
    </SurfaceTheme>
    {target && <AppText>{target === 'products' ? 'المنتجات' : target === 'story' ? 'قصة المتجر' : root.phone ?? 'التواصل'}</AppText>}
    {sections.map((section) => section.type === 'catalog' ? <AppCard key={section.id}>
      <AppText variant="subtitle">{category ? root.categories.find((item) => item.id === category)?.name ?? 'المنتجات' : 'المنتجات'}</AppText>
      {!!category && <AppButton label="كل المنتجات" tone="secondary" onPress={() => setCategory('')} />}
      {category && catalog.isPending ? <LoadingState /> : category && catalog.isError
        ? <ErrorState title="تعذّر تحميل منتجات الفئة" description="تحقق من الاتصال ثم أعد المحاولة."
          onRetry={() => void catalog.refetch()} /> : items.map((item) => <SurfaceTheme key={item.id} background={root.design?.productCardBackgroundColor}>
        <AdCard ad={item} fresh horizontalTheme={!!root.design?.productCardBackgroundColor} />
      </SurfaceTheme>)}
    </AppCard> : <StoreSections key={section.id} root={root} sections={[section]} fresh now={Date.now()} discounts={false}
      chooseCategory={setCategory} navigate={setTarget} measure={() => {}} />)}
  </SurfaceTheme></StoreTypography></StudioPreviewContext.Provider>;
}
