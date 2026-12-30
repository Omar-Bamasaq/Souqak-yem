import { useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { MarketImage } from './Cards';

function GalleryButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}>
    <AppIcon name={icon} color="#fff" />
  </Pressable>;
}

export function AdGallery({ images, title, edgeToEdge = false }: { images: string[]; title: string; edgeToEdge?: boolean }) {
  const { colors } = useAppTheme();
  const [index, setIndex] = useState<number | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const currentOffset = useRef(offset);
  const dragStart = useRef(offset);
  const activeIndex = index === null ? 0 : Math.min(index, images.length - 1);
  const drag = useMemo(() => {
    const limitX = viewport.width * (scale - 1) / 2;
    const limitY = viewport.height * (scale - 1) / 2;
    const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
    return PanResponder.create({
      onMoveShouldSetPanResponder: () => scale > 1,
      onPanResponderGrant: () => { dragStart.current = currentOffset.current; },
      onPanResponderMove: (_, { dx, dy }) => {
        currentOffset.current = {
          x: clamp(dragStart.current.x + dx, limitX), y: clamp(dragStart.current.y + dy, limitY),
        };
        setOffset(currentOffset.current);
      },
    });
  }, [scale, viewport]);
  const zoom = (next: number) => {
    currentOffset.current = { x: 0, y: 0 };
    setScale(next);
    setOffset(currentOffset.current);
  };
  const open = (next: number | null) => { setIndex(next); zoom(1); };
  const close = () => open(null);
  const step = (direction: number) => open((activeIndex + direction + images.length) % images.length);

  return <View style={[styles.gallery, edgeToEdge && styles.expanded, { borderColor: colors.border, backgroundColor: colors.surface }]}>
    {images.length ? <Pressable testID="ad-gallery-cover" accessibilityRole="button"
      accessibilityLabel={`عرض صور ${title}`} onPress={() => open(0)} style={[styles.cover, edgeToEdge && styles.expandedCover]}>
      <MarketImage image={images[0]} full contain />
      <View style={styles.count}>
        <AppIcon name="expand-outline" size={17} color="#fff" />
        <AppText variant="caption" color="#fff">{images.length.toLocaleString('ar')} صور</AppText>
      </View>
    </Pressable> : <View style={styles.empty}>
      <AppIcon name="image-outline" size={48} color={colors.muted} />
      <AppText variant="caption" color={colors.muted}>لا توجد صور</AppText>
    </View>}
    {images.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.thumbnails}>
      {images.map((image, position) => <Pressable key={`${position}:${image}`}
        testID={`ad-gallery-thumbnail-${position}`} accessibilityRole="button"
        accessibilityLabel={`عرض الصورة ${position + 1}`} onPress={() => open(position)} style={styles.thumbnail}>
        <MarketImage image={image} />
      </Pressable>)}
    </ScrollView>}
    {index !== null && images.length > 0 && <Modal visible onRequestClose={close}>
      <SafeAreaView style={styles.viewer}>
        <View accessibilityViewIsModal style={styles.viewerContent}>
          <View style={styles.toolbar}>
            <GalleryButton icon="close" label="إغلاق" onPress={close} />
            <AppText accessibilityLiveRegion="polite" color="#fff" style={styles.counter}>{activeIndex + 1} / {images.length}</AppText>
            <GalleryButton icon="add" label="تكبير" disabled={scale >= 5} onPress={() => zoom(Math.min(5, scale + 0.5))} />
            <GalleryButton icon="remove" label="تصغير" disabled={scale <= 1} onPress={() => zoom(Math.max(1, scale - 0.5))} />
            <GalleryButton icon="refresh" label="إعادة ضبط" disabled={scale === 1} onPress={() => zoom(1)} />
          </View>
          <View style={styles.photo} {...drag.panHandlers} onLayout={({ nativeEvent }) => {
            const { width, height } = nativeEvent.layout;
            setViewport((previous) => previous.width === width && previous.height === height ? previous : { width, height });
          }}>
            <View style={[StyleSheet.absoluteFill, { transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale }] }]}>
              <MarketImage key={images[activeIndex]} image={images[activeIndex]} full contain />
            </View>
          </View>
          {images.length > 1 && <View style={styles.navigation}>
            <GalleryButton icon="chevron-forward" label="الصورة التالية" onPress={() => step(1)} />
            <GalleryButton icon="chevron-back" label="الصورة السابقة" onPress={() => step(-1)} />
          </View>}
        </View>
      </SafeAreaView>
    </Modal>}
  </View>;
}

const styles = StyleSheet.create({
  gallery: { borderRadius: radius.card, borderWidth: 1, overflow: 'hidden' },
  expanded: { marginHorizontal: -space.lg, borderRadius: 0, borderLeftWidth: 0, borderRightWidth: 0 },
  cover: { aspectRatio: 1.35, minHeight: 220, maxHeight: 360 },
  expandedCover: { aspectRatio: 1.18 },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.xs, position: 'absolute', bottom: space.md, end: space.md, padding: space.sm,
    borderRadius: radius.card, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  empty: { height: 300, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  thumbnails: { direction: 'rtl', gap: space.sm, padding: space.md },
  thumbnail: { width: 112, height: 80, borderRadius: radius.card, overflow: 'hidden' },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerContent: { flex: 1, justifyContent: 'center' },
  photo: { flex: 1, overflow: 'hidden' },
  counter: { flex: 1 },
  disabled: { opacity: 0.4 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  navigation: { position: 'absolute', start: space.md, end: space.md, top: '50%',
    flexDirection: 'row', justifyContent: 'space-between' },
  button: { width: size.touch, height: size.touch, borderRadius: radius.round,
    backgroundColor: 'rgba(55, 55, 55, 0.8)', alignItems: 'center', justifyContent: 'center' },
});
