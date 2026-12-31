import { useEffect, useRef, type ComponentRef, type PropsWithChildren, type ReactNode } from 'react';
import { usePathname } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useAppTheme } from '../design/theme';
import { size, space } from '../design/tokens';
import { AppHeader } from './AppHeader';
import { AdministrativePlacement } from '../features/marketplace/HomePromotions';

const serviceRoutes = new Set([
  '/refund-escrow', '/market/digital-services', '/market/seller-verification', '/market/subscriptions',
  '/market/wallet', '/market/referrals', '/market/auctions', '/market/bookings', '/market/quotes',
  '/market/stores', '/market/register-store', '/market/secure-orders', '/market/promotions', '/market/brokerage',
]);
const serviceDetailRoute = /^\/market\/(?:auction|store)\/[^/]+$/;

const tabEdges: Edge[] = ['top', 'left', 'right'];
const allEdges: Edge[] = [...tabEdges, 'bottom'];

export function AppScreen({ children, standalone = false, scrollSection, header, footer, compact }: PropsWithChildren<{
  standalone?: boolean; scrollSection?: string | number; header?: ReactNode; footer?: ReactNode; compact?: boolean;
}>) {
  const { colors } = useAppTheme();
  const pathname = usePathname();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (scrollSection !== undefined) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [scrollSection]);
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={standalone ? allEdges : tabEdges}>
      <KeyboardAvoidingView style={styles.screen} enabled={Boolean(footer)} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView ref={scroll} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={[styles.content, compact && styles.compact]}>
          {header ?? <AppHeader />}
          <AdministrativePlacement key={`notice:${pathname}`} placement="global.notice" />
          {(serviceRoutes.has(pathname) || serviceDetailRoute.test(pathname)) &&
            <AdministrativePlacement key={pathname} placement="service.detail" />}
          {children}
        </View>
      </ScrollView>
      {footer && <View style={[styles.footer, { backgroundColor: colors.surface, borderColor: colors.border }]}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  content: { width: '100%', maxWidth: size.page, padding: space.lg, gap: space.lg },
  compact: { gap: space.md },
  footer: { alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.xs, borderTopWidth: StyleSheet.hairlineWidth },
});
