import { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Linking, Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { api } from '../../api/api';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthProvider';
import type { Login } from '../../auth/session';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { space } from '../../design/tokens';
import { localPerformance } from '../../performance/local-profile';

type Page = 'register' | 'personal-recovery' | 'email-recovery' | 'email-recovery/reset' |
  'required-password' | 'profile' | 'change-password' | 'delete-account' | 'phone';
type Fields = Record<string, string>;
const fields = {
  name: 'اسم المستخدم', phone: 'رقم الهاتف', username: 'اسم المستخدم',
  password: 'كلمة المرور', confirmation: 'تأكيد كلمة المرور', email: 'البريد الإلكتروني',
  code: 'رمز التحقق', currentPassword: 'كلمة المرور الحالية', newPassword: 'كلمة المرور الجديدة',
  repeat: 'تأكيد كلمة المرور الجديدة',
};
type Field = keyof typeof fields;
const forms: Record<Page, { title: string; fields: Field[]; label: string }> = {
  register: { title: 'إنشاء حساب بالهاتف', fields: ['name', 'phone', 'password', 'confirmation'], label: 'إنشاء الحساب' },
  'personal-recovery': { title: 'استعادة الحساب الشخصي', fields: ['username', 'phone'], label: 'إرسال طلب المراجعة' },
  'email-recovery': { title: 'استعادة حساب مؤهل بالبريد', fields: ['email'], label: 'طلب رمز التحقق' },
  'email-recovery/reset': { title: 'إعادة تعيين كلمة المرور', fields: ['code', 'newPassword', 'repeat'], label: 'تعيين كلمة المرور' },
  'required-password': { title: 'تغيير كلمة المرور الإجباري', fields: ['password', 'newPassword', 'repeat'], label: 'تغيير كلمة المرور' },
  profile: { title: 'تعديل الحساب', fields: ['name', 'phone'], label: 'حفظ البيانات' },
  'change-password': { title: 'تغيير كلمة المرور', fields: ['currentPassword', 'newPassword', 'repeat'], label: 'تغيير كلمة المرور' },
  'delete-account': { title: 'طلب حذف الحساب', fields: ['password'], label: 'تأكيد طلب الحذف' },
  phone: { title: 'توثيق رقم الهاتف', fields: ['code'], label: 'تحقق من الرمز' },
};
const protectedPages = new Set<Page>(['profile', 'change-password', 'delete-account', 'phone']);
const passwordFields = new Set<Field>(['password', 'confirmation', 'currentPassword', 'newPassword', 'repeat']);
const statuses: Record<string, string> = {
  pending_admin_review: 'قيد مراجعة الإدارة', code_issued: 'أصدرت الإدارة رمز التحقق',
  verified: 'موثّق', rejected: 'رفضت الإدارة الطلب', expired: 'انتهت صلاحية الطلب',
};

export function AccountPolicies() {
  const [error, setError] = useState(false);
  const open = (path: string) => {
    if (localPerformance) { setError(true); return; }
    setError(false);
    void Linking.openURL('https://souqak-yem.com/' + path).catch(() => setError(true));
  };
  return (
    <View style={{ gap: space.sm }}>
      <AppButton label="الشروط والأحكام" tone="secondary" onPress={() => open('terms')} />
      <AppButton label="سياسة الخصوصية" tone="secondary" onPress={() => open('privacy')} />
      {error && <AppText accessibilityRole="alert">{localPerformance ? 'الروابط الخارجية غير متاحة في نسخة قياس الأداء.' : 'تعذّر فتح الرابط.'}</AppText>}
    </View>
  );
}

export function AccountLifecycle({ page, login, close, initialReferralCode = '' }: {
  page: Page; login: Omit<Login, 'password'>; close: (message?: string) => void; initialReferralCode?: string;
}) {
  const { session, state } = useAuth();
  const { colors } = useAppTheme();
  const [current, setCurrent] = useState(page);
  const [values, setValues] = useState<Fields>((): Fields => page === 'profile' && state.kind === 'authenticated'
    ? { name: state.user.name, phone: state.user.phone ?? '' } : {});
  const [accepted, setAccepted] = useState(false);
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [showPasswords, setShowPasswords] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.nativePhoneStatus>>>();
  const active = useRef(true);
  const busy = useRef(false);
  const form = forms[current];
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy.current) close();
      return true;
    });
    return () => subscription.remove();
  }, [close]));
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const readPhone = async () => {
    const result = await session.read((token) => api.nativePhoneStatus(token));
    if (active.current) setStatus(result);
    return result;
  };

  const run = async (operation: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setWaiting(true);
    setError('');
    setNotice('');
    Keyboard.dismiss();
    try { await operation(); } catch (failure) {
      if (active.current) setError(failure instanceof ApiError
        ? failure.code === 'TOKEN_EXPIRED' ? 'جُددت الجلسة. أعد إرسال الطلب عند الاستعداد.'
          : failure.code === 'INVALID_CODE' ? 'رمز التحقق غير صالح أو منتهي الصلاحية.'
            : failure.code === 'PASSWORD_MUST_DIFFER' ? 'اختر كلمة مرور تختلف عن الحالية أو المؤقتة.'
              : failure.code === 'INVALID_CREDENTIALS' ? 'كلمة المرور الحالية غير صحيحة أو انتهت صلاحية الكلمة المؤقتة.'
                : failure.code === 'INVALID_INPUT' ? 'تحقق من الحقول المطلوبة وصيغة البيانات.' : failure.message
        : failure instanceof Error ? failure.message : 'تعذّر تنفيذ الطلب.');
    } finally {
      busy.current = false;
      if (active.current) setWaiting(false);
    }
  };
  useEffect(() => {
    if (page === 'phone') void readPhone().catch(() => {
      if (active.current) setError('تعذّر تحميل حالة توثيق الهاتف. أعد المحاولة.');
    });
    // This screen is remounted for each account and page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const submit = () => void run(async () => {
    const { repeat, ...input } = values;
    if (form.fields.some((key) => !values[key]?.trim())) throw new Error('أكمل الحقول المطلوبة.');
    if (input.newPassword && input.newPassword !== repeat ||
        current === 'register' && input.password !== input.confirmation) throw new Error('كلمتا المرور غير متطابقتين.');
    if (current === 'register' && !accepted) throw new Error('وافق على الشروط وسياسة الخصوصية.');
    const referral = referralCode.trim();
    if (current === 'register' && referral && !/^[1-9A-HJ-NP-Za-km-z]{10}$/.test(referral)) throw new Error('تحقق من رمز الدعوة.');
    if (current === 'delete-account' && !accepted) throw new Error('أكّد رغبتك في حذف الحساب.');
    const secret = input.newPassword ?? (current === 'register' ? input.password : undefined);
    if (secret && (secret.length < 8 || secret.length > 24 || /\s|\p{Script=Arabic}/u.test(secret))) {
      throw new Error('استخدم من 8 إلى 24 رمزًا دون مسافات أو حروف عربية.');
    }
    const operation = current === 'phone' ? 'phone-verification/verify' : current;
    const payload = current === 'required-password' ? { ...login, password: input.password, newPassword: input.newPassword }
      : current === 'register' ? { ...input, acceptedPolicies: accepted, ...(referral ? { referralCode: referral } : {}) }
        : current === 'delete-account' ? { password: input.password, confirmation: 'حذف' } : input;
    if (protectedPages.has(current)) {
      await session.mutate((token, signal) => api.nativeAccountAction(operation, payload, token, signal));
    } else await api.nativeAccountAction(operation, payload);
    if (!active.current) return;
    if (current === 'email-recovery') {
      setCurrent('email-recovery/reset');
      setNotice('إذا كان الحساب مؤهلًا فسيصل الرمز إلى بريده.');
    } else if (current === 'phone') {
      await readPhone();
      await session.restore();
      if (active.current) {
        setValues({});
        setNotice('تم توثيق رقم الهاتف.');
      }
    } else if (current === 'profile') {
      await session.restore();
      if (active.current) close('تم حفظ بيانات الحساب.');
    } else if (current === 'change-password' || current === 'delete-account') {
      close(current === 'delete-account' ? 'تم تقديم طلب الحذف وتعطيل الحساب.' : 'تم تغيير كلمة المرور. سجّل الدخول مجددًا.');
      await session.logout();
    } else {
      close(current === 'register' ? 'تم إنشاء الحساب. سجّل الدخول لتوثيق رقم هاتفك.'
        : current === 'personal-recovery' ? 'إذا تطابقت البيانات، سيُراجع الطلب الإداري وفق آلية التواصل المعتمدة.'
          : 'تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.');
    }
  });

  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">{form.title}</AppText>
      <AppCard style={{ gap: space.md }}>
        {current === 'delete-account' && <AppText>سيُعطّل حسابك فورًا ويُحذف نهائيًا خلال 30 يومًا عند استيفاء شروط الحذف. أدخل كلمة المرور وأكّد الطلب.</AppText>}
        {current === 'required-password' && <AppText>أدخل كلمة المرور الحالية أو المؤقتة، ثم اختر كلمة مرور جديدة.</AppText>}
        {current === 'phone' && (
          <>
            <AppText>{status?.verified ? 'رقم الهاتف موثّق' : statuses[status?.status ?? ''] ?? 'رقم الهاتف غير موثّق'}</AppText>
            {status?.reason && <AppText>{status.reason}</AppText>}
            <AppButton label="تحديث الحالة" tone="secondary" disabled={waiting} onPress={() => void run(async () => { await readPhone(); })} />
            {status && !status.verified && status.status !== 'pending_admin_review' && (
              <AppButton label="إرسال طلب التوثيق" disabled={waiting} onPress={() => void run(async () => {
                await session.mutate((token, signal) => api.nativeAccountAction('phone-verification/request', {}, token, signal));
                await readPhone();
              })} />
            )}
          </>
        )}
        {(current !== 'phone' || status?.status === 'code_issued' && !status.verified) && (
          <>
            {form.fields.map((key) => (
              <AppInput key={key} label={fields[key]}
                value={values[key] ?? ''} onChangeText={(value) => setValues((previous) => ({ ...previous, [key]: value }))}
                editable={!waiting} autoCorrect={false} autoCapitalize="none" maxLength={key === 'code' ? 6 : 254}
                keyboardType={key === 'phone' ? 'phone-pad' : key === 'code' ? 'number-pad' : key === 'email' ? 'email-address' : 'default'}
                secureTextEntry={!showPasswords && passwordFields.has(key)} />
            ))}
            {form.fields.some((key) => passwordFields.has(key)) &&
              <AppButton label={showPasswords ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'} tone="secondary"
                disabled={waiting} onPress={() => setShowPasswords(!showPasswords)} />}
            {current === 'register' && (
              <AppInput label="رمز الدعوة (اختياري)" value={referralCode} onChangeText={setReferralCode} maxLength={10} autoCapitalize="none" editable={!waiting} />
            )}
            {current === 'register' && (
              <>
                <AccountPolicies />
                <AppText>أوافق على الشروط وسياسة الخصوصية</AppText>
                <Switch testID="accept-account-policies" accessibilityLabel="أوافق على الشروط وسياسة الخصوصية"
                  value={accepted} onValueChange={setAccepted} disabled={waiting} />
              </>
            )}
            {current === 'delete-account' && (
              <>
                <AppText>أؤكد رغبتي في حذف حسابي</AppText>
                <Switch testID="confirm-account-deletion" accessibilityLabel="أؤكد رغبتي في حذف حسابي"
                  value={accepted} onValueChange={setAccepted} disabled={waiting} />
              </>
            )}
            <AppButton label={form.label} loading={waiting} onPress={submit} />
          </>
        )}
        {notice && <AppText accessibilityRole="alert">{notice}</AppText>}
        {error && <AppText accessibilityRole="alert" color={colors.danger}>{error}</AppText>}
        {current === 'email-recovery/reset' && (
          <AppButton label="طلب رمز جديد" tone="secondary" disabled={waiting} onPress={() => {
            setValues({ email: values.email ?? '' });
            setError('');
            setNotice('');
            setCurrent('email-recovery');
          }} />
        )}
      </AppCard>
      <AppButton label="رجوع" tone="secondary" disabled={waiting} onPress={() => close()} />
    </AppScreen>
  );
}
