import type { Tabs } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { Image, Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { useAppTheme } from '../design/theme';
import { radius, shadow, size, space } from '../design/tokens';
import { getTabs } from './model';
import { useViewer } from './viewer';
import { homeGradients } from '../features/marketplace/service-content';
import { tabIcons } from '../features/marketplace/site-icons';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const { colors, scheme } = useAppTheme();
  const viewer = useViewer();
  const { width } = useWindowDimensions();
  const items = getTabs(viewer);
  const compact = Math.min(width, size.page) / items.length < 58;
  const [keyboard, setKeyboard] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (keyboard) return null;
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View accessibilityRole="tablist" style={styles.row}>
        {items.map((item) => {
          const route = state.routes.find((route) => route.name === item.name);
          if (!route) return null;
          const selected = state.routes[state.index]?.key === route.key;
          const add = item.name === 'add';
          const foreground = selected ? (scheme === 'light' ? '#1d4ed8' : '#93c5fd') : colors.muted;
          return (
            <Pressable
              key={route.key}
              testID={`tab-${item.name}`}
              accessibilityLabel={item.label}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={({ pressed }) => [styles.item, { backgroundColor: pressed ? colors.pressed : 'transparent' }]}
            >
              <View style={[
                styles.icon,
                { backgroundColor: add ? '#2563eb' : 'transparent' },
                add && styles.add,
              ]}>
                {add && <Image source={homeGradients.add} accessible={false} resizeMode="stretch" style={styles.addBackground} />}
                {item.name === 'account' && viewer.kind === 'member'
                  ? <Image source={require('../../assets/souqak.png')} accessible={false} style={styles.account} />
                  : <Image source={tabIcons[item.name]} accessible={false}
                    style={[styles.tabImage, add && styles.addImage, { tintColor: add ? '#fff' : foreground }]} />}
              </View>
              {!add && <AppText
                variant="caption"
                color={foreground}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[styles.label, compact && styles.compactLabel]}
              >
                {item.name === 'search' ? 'بحث' : item.label}
              </AppText>}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: 1, alignItems: 'center' },
  row: { width: '100%', maxWidth: size.page, flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: space.xs, paddingVertical: space.xs },
  item: { flex: 1, minWidth: 0, minHeight: 58, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, paddingVertical: space.xs, gap: 2 },
  icon: { width: 36, height: 36, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  add: { width: 44, height: 44, marginTop: -6, overflow: 'hidden', ...shadow.floating },
  addBackground: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', borderRadius: radius.round },
  account: { width: 26, height: 26, borderRadius: 10 },
  tabImage: { width: 23, height: 23 },
  addImage: { width: 29, height: 29 },
  label: { width: '100%', textAlign: 'center', paddingHorizontal: 1 },
  compactLabel: { fontSize: 11 },
});
