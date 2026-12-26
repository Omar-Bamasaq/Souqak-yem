import { AppCard } from '../src/components/AppCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppText } from '../src/components/AppText';

export default function RefundEscrow() {
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">الشراء الآمن عبر أمانة</AppText>
      <AppCard>
        <AppText variant="subtitle">عن الخدمة</AppText>
        <AppText>سوقك منصة للإعلانات والطلبات ومتابعة الشحن. أمانة هي هوية خدمة الوساطة المرتبطة بالشراء الآمن. تمام باي شريك مستقل لخدمات الدفع الإلكتروني، وقد يختلف توفر تكامل الدفع حسب المسار.</AppText>
      </AppCard>
      <AppCard>
        <AppText variant="subtitle">المسؤولية ومتابعة الطلبات</AppText>
        <AppText>منصة سوقك لا تتحمل مسؤولية جودة أو سلامة المنتجات أو الخدمات. تتم متابعة الطلبات من صفحة العملية وفق الإجراءات الحالية.</AppText>
      </AppCard>
      <AppCard>
        <AppText variant="subtitle">النزاعات والاسترداد</AppText>
        <AppText>يمكن رفع نزاع أو شكوى عبر مسارات الطلب المتاحة. تراجعها الإدارة وفق الإجراء الحالي. عند احتيال مستخدم موثق، تساعد المنصة المتضرر بما تتيحه الأدلة المتوفرة.</AppText>
        <AppText>افحص المنتج قبل إتمام الصفقة. استخدام هوية أمانة لا يعني حفظ الأموال في حساب مستقل لديها أو اكتمال تكامل مالي خارجي. تسري آلية الاسترداد وقرارات النزاع المعمول بها.</AppText>
      </AppCard>
    </AppScreen>
  );
}
