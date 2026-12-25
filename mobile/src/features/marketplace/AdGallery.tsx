import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { MarketImage } from './Cards';

function GalleryButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.button}>
    <AppIcon name={icon} color="#fff" />
  </Pressable>;
}

export function AdGallery({ images, title }: { images: string[]; title: string }) {
  const { colors } = useAppTheme();
  const [index, setIndex] = useState<number | null>(null);
  const activeIndex = index === null ? 0 : Math.min(index, images.length - 1);
  const close = () => setIndex(null);
  const step = (direction: number) => setIndex((activeIndex + direction + images.length) % images.length);

  return <View style={[styles.gallery, { borderColor: colors.border, backgroundColor: colors.surface }]}>
    {images.length ? <Pressable testID="ad-gallery-cover" accessibilityRole="button"
      accessibilityLabel={`عرض صور ${title}`} onPress={() => setIndex(0)} style={styles.cover}>
      <MarketImage image={images[0]} full contain />
      {images.length > 1 && <AppText variant="caption" color="#fff" style={styles.count}>{images.length} صور</AppText>}
    </Pressable> : <View style={styles.empty}>
      <AppIcon name="image-outline" size={48} color={colors.muted} />
      <AppText variant="caption" color={colors.muted}>لا توجد صور</AppText>
    </View>}
    {images.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.thumbnails}>
      {images.map((image, position) => <Pressable key={`${position}:${image}`}
        testID={`ad-gallery-thumbnail-${position}`} accessibilityRole="button"
        accessibilityLabel={`عرض الصورة ${position + 1}`} onPress={() => setIndex(position)} style={styles.thumbnail}>
        <MarketImage image={image} />
      </Pressable>)}
    </ScrollView>}
    {index !== null && images.length > 0 && <Modal visible onRequestClose={close}>
      <SafeAreaView style={styles.viewer}>
        <View accessibilityViewIsModal style={styles.viewerContent}>
          <View style={styles.toolbar}>
            <GalleryButton icon="close" label="إغلاق" onPress={close} />
            <AppText accessibilityLiveRegion="polite" color="#fff">{activeIndex + 1} / {images.length}</AppText>
          </View>
          <View style={styles.photo}>
            <MarketImage key={images[activeIndex]} image={images[activeIndex]} full contain />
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
  cover: { height: 300 },
  count: { position: 'absolute', bottom: space.md, end: space.md, padding: space.sm,
    borderRadius: radius.card, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  empty: { height: 300, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  thumbnails: { gap: space.sm, padding: space.md },
  thumbnail: { width: 112, height: 80, borderRadius: radius.card, overflow: 'hidden' },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerContent: { flex: 1, justifyContent: 'center' },
  photo: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  navigation: { position: 'absolute', start: space.md, end: space.md, top: '50%',
    flexDirection: 'row', justifyContent: 'space-between' },
  button: { width: size.touch, height: size.touch, borderRadius: radius.round,
    backgroundColor: 'rgba(55, 55, 55, 0.8)', alignItems: 'center', justifyContent: 'center' },
});
