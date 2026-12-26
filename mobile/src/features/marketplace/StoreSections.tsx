import { createContext, useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthProvider';
import { AccessibilityInfo, AppState, Image, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { asRecord } from '../../api/contracts';
import { isPublicId, type decodeStoreDetail } from '../../api/marketplace';
import { designText, type StoreSection } from '../../api/store-design';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { SurfaceTheme, useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { useScreenFocused } from '../../navigation/focus';
import { AdCard } from './Cards';
import { publicImage } from './presentation';

type Store = ReturnType<typeof decodeStoreDetail>;
type Target = 'products' | 'story' | 'contact';
export const StudioPreviewContext = createContext(false);
type Props = {
  root: Store; sections: StoreSection[]; fresh: boolean; now: number; discounts: boolean;
  chooseCategory: (id: string) => void; navigate: (target: Target) => void;
  measure: (id: string, y: number) => void;
};

function DesignImage({ storeId, image, label }: { storeId: string; image: unknown; label?: unknown }) {
  const candidate = designText(image, 600);
  const preview = useContext(StudioPreviewContext);
  const privateAsset = /^store-design-preview\/([a-f\d]{24})\/([a-f\d]{24})\/(thumb|med|full)$/i.exec(candidate);
  if (preview && privateAsset?.[1] === storeId) {
    return <StudioPrivateImage storeId={storeId} asset={privateAsset[2]} variant={privateAsset[3]} label={label} />;
  }
  const match = /^\/?(?:uploads\/)?store-design-media\/([a-f\d]{24})\/([a-f\d]{24})\/(thumb|med|full)$/i.exec(candidate);
  const uri = match && api.origin && match[1] === storeId
    ? `${api.origin}/uploads/store-design-media/${match[1]}/${match[2]}/${match[3]}`
    : publicImage(api.origin, candidate, 'full');
  return uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover"
    accessible={!!designText(label, 160)} accessibilityLabel={designText(label, 160)} /> : null;
}

export function StudioPrivateImage({ storeId, asset, variant, label }: {
  storeId: string; asset: string; variant: string; label?: unknown;
}) {
  const { state, session } = useAuth();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const image = useQuery({ queryKey: ['private', 'native', user, 'studio-media', storeId, asset, variant],
    enabled: !!user, gcTime: 0, retry: false,
    queryFn: ({ signal }) => session.read((token) => api.studioImage(storeId, asset, variant, token, signal)) });
  return image.data ? <Image source={{ uri: image.data }} style={styles.image} resizeMode="cover"
    accessible={!!label} accessibilityLabel={designText(label, 160)} /> : null;
}

function Banner({ storeId, slide, navigate }: {
  storeId: string; slide: Record<string, unknown>; navigate: Props['navigate'];
}) {
  const title = designText(slide.title, 100);
  const text = designText(slide.text, 300);
  const button = designText(slide.buttonLabel, 30);
  const target = slide.buttonTarget === 'story' || slide.buttonTarget === 'contact' ? slide.buttonTarget : 'products';
  return <>
    <DesignImage storeId={storeId} image={slide.image} label={slide.alt} />
    {title ? <AppText variant="subtitle">{title}</AppText> : null}
    {text ? <AppText>{text}</AppText> : null}
    {button ? <AppButton label={button} tone="secondary" onPress={() => navigate(target)} /> : null}
  </>;
}

function Slideshow({ storeId, section, navigate }: { storeId: string; section: StoreSection; navigate: Props['navigate'] }) {
  const slides = Array.isArray(section.props.slides)
    ? section.props.slides.slice(0, 6).flatMap((item) => { const slide = asRecord(item); return slide ? [slide] : []; }) : [];
  const [index, setIndex] = useState(0);
  const [reduce, setReduce] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useScreenFocused();
  const count = slides.length;
  const interval = typeof section.props.intervalMs === 'number'
    ? Math.min(15_000, Math.max(5000, section.props.intervalMs)) : 7000;
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduce(value); }).catch(() => undefined);
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    const appState = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => { mounted = false; motion.remove(); appState.remove(); };
  }, []);
  useEffect(() => {
    if (!active || !focused || reduce || count < 2 || section.props.autoplay !== true) return;
    const timer = setInterval(() => setIndex((position) => (position + 1) % count), interval);
    return () => clearInterval(timer);
  }, [active, count, focused, interval, reduce, section.props.autoplay]);
  if (!count) return null;
  return <>
    <Banner storeId={storeId} slide={slides[index % count]} navigate={navigate} />
    {count > 1 && <View style={styles.actions}>
      <AppButton label="السابق" tone="secondary" onPress={() => setIndex((position) => (position - 1 + count) % count)} />
      <AppButton label="التالي" tone="secondary" onPress={() => setIndex((position) => (position + 1) % count)} />
    </View>}
  </>;
}

export function StoreSections({ root, sections, chooseCategory, navigate, fresh, now, discounts, measure }: Props) {
  const { colors } = useAppTheme();
  const storeId = root.store.id;
  const products = new Map(root.designProducts.map((ad) => [ad.id, ad]));
  const byCategory = new Map(root.categories.map((item) => [item.id, item]));
  return sections.map((section) => {
    const { props, id, type } = section;
    const title = designText(props.title, 100);
    const text = designText(props.text);
    let body;
    switch (type) {
      case 'intro':
        if (!root.store.activity || root.store.activity === root.store.name) return null;
        body = <AppText variant="subtitle">{root.store.activity}</AppText>;
        break;
      case 'banner':
        body = <Banner storeId={storeId} slide={props} navigate={navigate} />;
        break;
      case 'slideshow':
        body = <Slideshow storeId={storeId} section={section} navigate={navigate} />;
        break;
      case 'image':
        body = <DesignImage storeId={storeId} image={props.image} label={props.alt} />;
        break;
      case 'story':
      case 'text': {
        const images = type === 'story' && Array.isArray(props.images) ? props.images.slice(0, 3) : [];
        if (!title && !text && !images.length) return null;
        body = <>
          {(title || type === 'story') && <AppText variant="subtitle">{title || 'قصتنا'}</AppText>}
          {text && <AppText>{text}</AppText>}
          {images.map((image, index) => <DesignImage key={index} storeId={storeId} image={image} />)}
        </>;
        break;
      }
      case 'categories': {
        if (!root.categories.length) return null;
        const selected = Array.isArray(props.items) ? props.items.map(asRecord).flatMap((item) => {
          const category = isPublicId(item?.categoryId) ? byCategory.get(item.categoryId) : undefined;
          return category ? [{ ...category, image: item?.image, alt: item?.alt }] : [];
        }) : [];
        const options = selected.length ? selected : root.categories.map((category) => ({ ...category, image: null, alt: null }));
        body = <><AppText variant="subtitle">{title || 'أقسام المتجر'}</AppText>
          <ScrollView horizontal contentContainerStyle={styles.actions} showsHorizontalScrollIndicator={false}>
            {options.map((item) => <View key={item.id} style={styles.category}>
              <DesignImage storeId={storeId} image={item.image} label={item.alt} />
              <AppButton label={item.name} tone="secondary" onPress={() => { chooseCategory(item.id); navigate('products'); }} />
            </View>)}
          </ScrollView></>;
        break;
      }
      case 'productCollection': {
        if (discounts) return null;
        const ordered = root.designCollections[id] ?? props.productIds;
        const ads = Array.isArray(ordered) ? ordered.flatMap((item) => {
          const ad = isPublicId(item) ? products.get(item) : undefined;
          return ad && (ad.expiresAt === null || ad.expiresAt > now) ? [ad] : [];
        }) : [];
        if (!ads.length) return null;
        body = <><AppText variant="subtitle">{title || 'مختارات المتجر'}</AppText>
          <ScrollView horizontal contentContainerStyle={styles.actions} showsHorizontalScrollIndicator={false}>
            {ads.map((ad) => <View key={ad.id} style={styles.product}><SurfaceTheme background={root.design?.productCardBackgroundColor}>
              <AdCard ad={ad} fresh={fresh} horizontalTheme={!!root.design?.productCardBackgroundColor} />
            </SurfaceTheme></View>)}
          </ScrollView></>;
        break;
      }
      default: return null;
    }
    return <SurfaceTheme key={id} background={root.design?.sectionBackgroundColor}><View onLayout={({ nativeEvent }) => measure(id, nativeEvent.layout.y)}
      style={[styles.block, { backgroundColor: root.design?.sectionBackgroundColor ?? colors.surface,
        borderStartColor: root.design?.primaryColor ?? colors.border, borderEndColor: root.design?.secondaryColor,
        borderEndWidth: root.design?.secondaryColor ? 2 : 0,
        borderRadius: root.design?.cardStyle === 'square' ? 0 : root.design?.cardStyle === 'soft' ? radius.hero : radius.card,
        padding: root.design?.spacing === 'compact' ? space.sm : root.design?.spacing === 'spacious' ? space.xl : space.md }]}>
      {body}
    </View></SurfaceTheme>;
  });
}

const styles = StyleSheet.create({
  block: { gap: space.sm, borderStartWidth: 2 }, image: { width: '100%', aspectRatio: 2, borderRadius: radius.card },
  actions: { flexDirection: 'row', gap: space.sm }, category: { width: 144, gap: space.sm }, product: { width: 172 },
});
