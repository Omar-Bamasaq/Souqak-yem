import { AppCard } from '../src/components/AppCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppSubpageHeading } from '../src/components/AppSubpageHeading';
import { AppText } from '../src/components/AppText';
import { Image, StyleSheet } from 'react-native';
import { useAppTheme } from '../src/design/theme';

export default function RefundEscrow() {
  const { colors } = useAppTheme();
  return (
    <AppScreen standalone header={<AppSubpageHeading title="الشراء الآمن عبر أمانة" />}>
      <AppCard style={{ backgroundColor: colors.tint }}>
        <Image source={require('../assets/amana-logo.png')} accessibilityLabel="شعار أمانة" resizeMode="contain" style={styles.logo} />
        <AppText variant="subtitle" accessibilityRole="header">عن الخدمة</AppText>
        <AppText>سوقك منصة للإعلانات والطلبات ومتابعة الشحن. أمانة هي هوية خدمة الوساطة المرتبطة بالشراء الآمن. تمام باي شريك مستقل لخدمات الدفع الإلكتروني، وقد يختلف توفر تكامل الدفع حسب المسار.</AppText>
      </AppCard>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">المسؤولية ومتابعة الطلبات</AppText>
        <AppText>منصة سوقك لا تتحمل مسؤولية جودة أو سلامة المنتجات أو الخدمات. تتم متابعة الطلبات من صفحة العملية وفق الإجراءات الحالية.</AppText>
      </AppCard>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">النزاعات والاسترداد</AppText>
        <AppText>يمكن رفع نزاع أو شكوى عبر مسارات الطلب المتاحة. تراجعها الإدارة وفق الإجراء الحالي. عند احتيال مستخدم موثق، تساعد المنصة المتضرر بما تتيحه الأدلة المتوفرة.</AppText>
        <AppText>افحص المنتج قبل إتمام الصفقة. استخدام هوية أمانة لا يعني حفظ الأموال في حساب مستقل لديها أو اكتمال تكامل مالي خارجي. تسري آلية الاسترداد وقرارات النزاع المعمول بها.</AppText>
      </AppCard>
    </AppScreen>
  );
}

const styles = StyleSheet.create({ logo: { width: 56, height: 56 } });
