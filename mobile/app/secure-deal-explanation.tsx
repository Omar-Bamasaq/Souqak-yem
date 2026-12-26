import { useRouter } from 'expo-router';
import { Alert, Linking } from 'react-native';
import { AppButton } from '../src/components/AppButton';
import { AppCard } from '../src/components/AppCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppText } from '../src/components/AppText';
import { Badge } from '../src/components/Badge';

const steps = [
  ['تواصل مع البائع', 'تحقّق من تفاصيل المنتج والسعر والمواصفات خارج المنصة.'],
  ['يعرض البائع المنتج على سوقك', 'يضيف البائع المنتج إلى حسابه أو ينشره كإعلان جديد.'],
  ['راجع الإعلان', 'افحص الصور والوصف والمواصفات قبل الموافقة على الشراء.'],
  ['أنشئ طلب الشراء الآمن', 'اختر الشراء الآمن عبر أمانة وتابع تفاصيل طلبك من سوقك.'],
  ['أكّد الاستلام', 'بعد استلام المنتج والتحقق من مطابقته، أكّد الاستلام لتحرير المستحقات للبائع وفق مسار العملية.'],
];

export default function ExternalPurchaseGuide() {
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/search')} />
    <AppCard>
      <Badge label="الشراء الآمن عبر أمانة" tone="success" />
      <AppText variant="title" accessibilityRole="header">شراء منتج من خارج سوقك؟</AppText>
      <AppText>اتفق مع البائع أولًا، ثم اطلب منه عرض المنتج على سوقك. تستطيع متابعة الطلب والشحن من التطبيق.</AppText>
    </AppCard>
    {steps.map(([title, description], index) => <AppCard key={title}>
      <Badge label={(index + 1).toLocaleString('ar')} />
      <AppText variant="subtitle" accessibilityRole="header">{title}</AppText>
      <AppText>{description}</AppText>
    </AppCard>)}
    <AppCard>
      <AppText variant="subtitle" accessibilityRole="header">متابعة الطلب والنزاع</AppText>
      <AppText>يمكنك تتبع حالة الطلب وفتح نزاع إذا ظهرت مشكلة في المنتج. أمانة هي هوية خدمة الوساطة. تسري على المال إجراءات المسار المعتمد للعملية.</AppText>
      <AppButton label="سياسة الشراء الآمن والاسترداد" tone="secondary" onPress={() => router.push('/refund-escrow')} />
      <AppButton label="بدء الشراء الآمن" onPress={() => router.push('/market/wallet')} />
      <AppButton label="زيارة موقع أمانة" tone="secondary" onPress={() => {
        void Linking.openURL('https://amana-escrow.infinityfreeapp.com/').catch(() => Alert.alert('تعذّر فتح موقع أمانة'));
      }} />
      <AppButton label="العودة للرئيسية" tone="secondary" onPress={() => router.replace('/')} />
    </AppCard>
  </AppScreen>;
}
