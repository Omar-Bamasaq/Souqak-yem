import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthProvider';
import type { Login } from '../../auth/session';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppNavRow } from '../../components/AppNavRow';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useAppTheme } from '../../design/theme';
import { radius, size, space } from '../../design/tokens';
import { AccountLifecycle, AccountPolicies } from './AccountLifecycle';
import { NotificationEntry } from '../notifications/NotificationsScreen';

const messages: Record<string, string> = {
  INVALID_CREDENTIALS: 'بيانات الدخول غير صحيحة.',
  INVALID_INPUT: 'تحقق من بيانات الدخول وأعد المحاولة.',
  ACCOUNT_UNAVAILABLE: 'هذا الحساب محظور أو محذوف.',
  ACCOUNT_LOCKED: 'الحساب مقفل مؤقتًا بسبب محاولات متكررة.',
  USE_PHONE_OR_USERNAME: 'سجّل الدخول باستخدام اسم المستخدم أو رقم الهاتف.',
  PASSWORD_RESET_REQUIRED: 'يجب تغيير كلمة المرور قبل تسجيل الدخول.',
};

function DashboardLink({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [
    styles.dashboardLink, { backgroundColor: pressed ? colors.pressed : colors.tint },
  ]}>
    <AppIcon name={icon} color={colors.selected} />
    <AppText variant="label">{label}</AppText>
  </Pressable>;
}

export function AccountScreen() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { colors } = useAppTheme();
  const [mode, setMode] = useState<Login['mode']>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState<'register' | 'personal-recovery' | 'email-recovery' | 'required-password' |
    'profile' | 'change-password' | 'delete-account' | 'phone'>();
  const [pageOwner, setPageOwner] = useState<string | null>(null);
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const open = (target: NonNullable<typeof page>) => {
    setPageOwner(userId);
    setPage(target);
    setError('');
    setNotice('');
  };

  const signIn = async () => {
    if (waiting || !identifier.trim() || !password) return;
    setWaiting(true);
    setError('');
    Keyboard.dismiss();
    try {
      await session.login({ mode, identifier: identifier.trim(), password });
      setIdentifier('');
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'PASSWORD_RESET_REQUIRED') {
        open('required-password');
        return;
      }
      setError(failure instanceof ApiError ? (messages[failure.code ?? ''] ?? failure.message) : 'تعذّر بدء الجلسة. حاول مرة أخرى.');
    } finally {
      setPassword('');
      setVisible(false);
      setWaiting(false);
    }
  };
  const signOut = () => {
    setIdentifier('');
    setError('');
    setPage(undefined);
    void session.logout().catch(() => setError('أُغلق الحساب على الشاشة، وتعذّر تحديث التخزين الآمن.'));
  };
  const verify = async () => {
    setWaiting(true);
    await session.restore();
    setWaiting(false);
  };

  if (state.kind === 'checking') return <AppScreen><LoadingState label="جارٍ التحقق من الجلسة" /></AppScreen>;
  if (page && pageOwner === userId && state.kind !== 'unavailable') return (
    <AccountLifecycle key={`${userId ?? 'guest'}:${page}`} page={page} login={{ mode, identifier: identifier.trim() }}
      close={(message) => {
        if (message) setIdentifier('');
        setPage(undefined);
        setNotice(message ?? '');
      }} />
  );
  if (state.kind === 'authenticated') return (
    <AppScreen compact>
      <AppText variant="title" accessibilityRole="header">حسابي</AppText>
      {notice && <AppText accessibilityRole="alert">{notice}</AppText>}
      <AppCard style={styles.profile}>
        <View style={[styles.profileIcon, { backgroundColor: colors.tint }]}>
          <AppIcon name="person-outline" color={colors.selected} />
        </View>
        <View style={styles.identity}>
          <AppText variant="subtitle">{state.user.name}</AppText>
          {state.user.email && <AppText color={colors.muted}>{state.user.email}</AppText>}
          {state.user.phone && <AppText color={colors.muted}>{state.user.phone}</AppText>}
          <AppText variant="caption" color={state.user.phoneVerifiedAt ? colors.success : colors.muted}>
            {state.user.phoneVerifiedAt ? 'رقم الهاتف موثّق' : 'رقم الهاتف غير موثّق'}
          </AppText>
        </View>
        <AppButton layout="icon" label="تعديل البيانات الشخصية" icon="create-outline"
          tone="secondary" onPress={() => open('profile')} />
      </AppCard>
      <View style={styles.dashboardRow}>
        <DashboardLink label="إعلاناتي" onPress={() => router.push('/market/my-listings')} icon="pricetags-outline" />
        <DashboardLink label="المفضلة" onPress={() => router.push('/market/favorites')} icon="heart-outline" />
      </View>
      <View style={styles.dashboardRow}>
        <DashboardLink label="إدارة النشاط" onPress={() => router.push('/market/my-store')} icon="storefront-outline" />
        <DashboardLink label="المحفظة" onPress={() => router.push('/market/wallet')} icon="wallet-outline" />
      </View>
      <View style={styles.section}>
        <AppText variant="subtitle" accessibilityRole="header">نشاطي في السوق</AppText>
        <AppNavRow label="الإحصائيات" onPress={() => router.push('/market/account-statistics')} icon="stats-chart-outline" />
        <AppNavRow label="مزاداتي" onPress={() => router.push('/market/my-auctions')} icon="time-outline" />
        <AppNavRow label="سفراء سوقك" onPress={() => router.push('/market/referrals')} icon="people-outline" />
        <AppNavRow label="تقييمات سوقك" onPress={() => router.push('/market/platform-reviews')} icon="star-outline" />
      </View>
      <View style={styles.section}>
        <AppText variant="subtitle" accessibilityRole="header">الطلبات والخدمات</AppText>
        <AppNavRow label="طلبات الشراء الآمن" onPress={() => router.push('/market/secure-orders')} icon="shield-checkmark-outline" />
        <AppNavRow label="سلة المتجر" onPress={() => router.push('/market/store-cart')} icon="cart-outline" />
        <AppNavRow label="الخدمات الرقمية" onPress={() => router.push('/market/digital-services')} icon="card-outline" />
        <AppNavRow label="التسعيرة" onPress={() => router.push('/market/quotes')} icon="pricetag-outline" />
        <AppNavRow label="توثيق البائع" onPress={() => router.push('/market/seller-verification')} icon="ribbon-outline" />
        <AppNavRow label="الاشتراكات والطلبات" onPress={() => router.push('/market/subscriptions')} icon="receipt-outline" />
        <AppNavRow label="الترويج المدفوع" onPress={() => router.push('/market/promotions')} icon="megaphone-outline" />
      </View>
      <View style={styles.section}>
        <AppText variant="subtitle" accessibilityRole="header">الرسائل والمساعدة</AppText>
        <NotificationEntry row />
        <AppNavRow label="الرسائل" onPress={() => router.push('/messages')} icon="chatbubble-outline" />
        <AppNavRow label="الدعم الفني" onPress={() => router.push('/support')} icon="headset-outline" />
        <AppNavRow label="دليل الشراء الآمن والاسترداد" onPress={() => router.push('/refund-escrow')} icon="help-circle-outline" />
        <AppNavRow label="المستخدمون المحظورون" onPress={() => router.push('/market/blocked-users')} icon="ban-outline" />
      </View>
      <View style={styles.section}>
        <AppText variant="subtitle" accessibilityRole="header">الملف والأمان</AppText>
        <AppNavRow label="توثيق رقم الهاتف" onPress={() => open('phone')} icon="call-outline" />
        <AppNavRow label="تغيير كلمة المرور" onPress={() => open('change-password')} icon="lock-closed-outline" />
        <AccountPolicies />
        <AppNavRow action icon="log-out-outline" label="تسجيل الخروج" onPress={signOut} />
        <AppNavRow action danger icon="trash-outline" label="طلب حذف الحساب" onPress={() => open('delete-account')} />
      </View>
    </AppScreen>
  );
  if (state.kind === 'unavailable') return (
    <AppScreen>
      <ErrorState title="تعذّر التحقق من الجلسة" description="تحقق من الاتصال ثم أعد المحاولة." />
      <AppButton label="إعادة المحاولة" onPress={() => void verify()} loading={waiting} />
      <AppButton label="تسجيل الخروج من هذا الجهاز" onPress={signOut} tone="secondary" />
    </AppScreen>
  );
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">تسجيل الدخول</AppText>
      {notice && <AppText accessibilityRole="alert">{notice}</AppText>}
      {state.kind === 'expired' && <AppText accessibilityRole="alert">انتهت الجلسة. سجّل الدخول من جديد.</AppText>}
      <AppCard style={styles.form}>
        <View style={styles.choices}>
          <AppButton label="البريد الإلكتروني" tone={mode === 'email' ? 'primary' : 'secondary'} disabled={waiting} onPress={() => { setMode('email'); setIdentifier(''); setError(''); }} />
          <AppButton label="الهاتف أو اسم المستخدم" tone={mode === 'identifier' ? 'primary' : 'secondary'} disabled={waiting} onPress={() => { setMode('identifier'); setIdentifier(''); setError(''); }} />
        </View>
        <AppInput label={mode === 'email' ? 'عنوان البريد الإلكتروني' : 'رقم الهاتف أو اسم المستخدم'}
          value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false}
          keyboardType={mode === 'email' ? 'email-address' : 'default'} maxLength={254} editable={!waiting} />
        <AppInput label="كلمة المرور" value={password} onChangeText={setPassword} secureTextEntry={!visible}
          autoCapitalize="none" maxLength={256} editable={!waiting} returnKeyType="done" onSubmitEditing={() => void signIn()} />
        <AppButton label={visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} tone="secondary" disabled={waiting} onPress={() => setVisible(!visible)} />
        {error ? <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText> : null}
        <AppButton label="دخول" onPress={() => void signIn()} loading={waiting} disabled={!identifier.trim() || !password} />
      </AppCard>
      <AppButton label="إنشاء حساب بالهاتف" onPress={() => open('register')} tone="secondary" disabled={waiting} />
      <AppButton label="استعادة حساب شخصي" onPress={() => open('personal-recovery')} tone="secondary" disabled={waiting} />
      <AppButton label="استعادة حساب مؤهل بالبريد" onPress={() => open('email-recovery')} tone="secondary" disabled={waiting} />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  profile: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  profileIcon: { width: size.touch, height: size.touch, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, gap: space.xs },
  section: { paddingVertical: space.sm },
  dashboardRow: { direction: 'rtl', flexDirection: 'row', gap: space.sm },
  dashboardLink: { flex: 1, minHeight: size.touch, borderRadius: radius.card, padding: space.md,
    flexDirection: 'row', alignItems: 'center', gap: space.sm },
  form: { gap: space.md },
  choices: { gap: space.sm },
});
