import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../design/theme';
import { radius, size, space } from '../design/tokens';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';

export function AppSubpageHeading({ title, fallback = '/' }: { title: string; fallback?: Href }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  return <View style={styles.row}>
    <Pressable accessibilityRole="button" accessibilityLabel="رجوع"
      style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.pressed : colors.tint }]}
      onPress={() => router.canGoBack() ? router.back() : router.replace(fallback)}>
      <AppIcon name="arrow-forward" color={colors.selected} />
    </Pressable>
    <AppText variant="title" accessibilityRole="header" style={styles.title}>{title}</AppText>
  </View>;
}

const styles = StyleSheet.create({
  row: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: size.touch, height: size.touch, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
});
