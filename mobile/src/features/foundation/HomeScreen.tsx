import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { Badge } from '../../components/Badge';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { CategoriesPanel } from './CategoriesPanel';

type Shortcut = { title: string; description: string; icon: IconName; route: '/search' | '/add' };

const shortcuts: Shortcut[] = [
  { title: 'البحث', description: 'جرّب كتابة ما تبحث عنه', icon: 'search-outline', route: '/search' },
  { title: 'إضافة إعلان', description: 'اطّلع على مسار إضافة الإعلان', icon: 'add-circle-outline', route: '/add' },
];

export function HomeScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <AppScreen>
      <View style={[styles.hero, { backgroundColor: colors.hero }]}>
        <AppText variant="label" color={colors.heroAccent}>أهلًا بك في سوقك</AppText>
        <AppText variant="hero" accessibilityRole="header" color={colors.heroText}>الرئيسية</AppText>
        <AppText color={colors.heroMuted}>تصفّح أقسام التطبيق وجرّب التنقّل بينها.</AppText>
      </View>
      <CategoriesPanel />
      <View style={styles.section}>
        <AppText variant="subtitle" accessibilityRole="header">ابدأ من هنا</AppText>
        {shortcuts.map((item) => (
          <Pressable
            key={item.route}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityHint={item.description}
            onPress={() => router.navigate(item.route)}
            style={({ pressed }) => [styles.shortcut, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}
          >
            <View style={[styles.shortcutIcon, { backgroundColor: colors.tint }]}>
              <AppIcon name={item.icon} color={colors.selected} />
            </View>
            <View style={styles.copy}>
              <AppText variant="label">{item.title}</AppText>
              <AppText variant="caption" color={colors.muted}>{item.description}</AppText>
            </View>
            <AppIcon name="chevron-back" color={colors.muted} size={17} />
          </Pressable>
        ))}
      </View>
      <Badge label="نسخة تطوير" />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.hero, padding: space.xl, gap: space.sm, minHeight: 176, justifyContent: 'center' },
  section: { gap: space.md },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.card, padding: space.md, borderWidth: 1, minHeight: 72 },
  shortcutIcon: { width: 42, height: 42, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
});
