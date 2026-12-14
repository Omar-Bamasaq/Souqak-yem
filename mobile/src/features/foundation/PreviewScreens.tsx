import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState } from '../../components/ScreenStates';
import type { IconName } from '../../components/AppIcon';
import { canShowStore } from '../../navigation/model';
import { useViewer } from '../../navigation/viewer';

type Preview = { title: string; state: string; description: string; icon: IconName };

function PreviewScreen({ title, state, description, icon }: Preview) {
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">{title}</AppText>
      <EmptyState title={state} description={description} icon={icon} />
    </AppScreen>
  );
}

export function AddScreen() {
  return <PreviewScreen title="الإضافة" state="إضافة الإعلانات قيد التجهيز" description="ستتمكن من إدخال تفاصيل إعلانك ونشره عند تفعيل هذه الميزة." icon="add-circle-outline" />;
}

export function MessagesScreen() {
  return <PreviewScreen title="رسائلي" state="الرسائل قيد التجهيز" description="ستظهر محادثاتك هنا عند تفعيل الرسائل." icon="chatbubble-outline" />;
}

export function AccountScreen() {
  const guest = useViewer().kind === 'guest';
  return <PreviewScreen title={guest ? 'دخول' : 'حسابي'} state={guest ? 'تسجيل الدخول قيد التجهيز' : 'الحساب قيد التجهيز'} description="ستُتاح ميزات الحساب بعد تفعيل المصادقة والجلسات." icon="person-outline" />;
}

export function StoreScreen() {
  const viewer = useViewer();
  if (!canShowStore(viewer)) {
    return (
      <AppScreen>
        <ErrorState title="صفحة المتجر غير متاحة" description="تظهر هذه الصفحة عند تأكيد أهلية المتجر." />
      </AppScreen>
    );
  }
  return <PreviewScreen title="متجري" state="إدارة المتجر قيد التجهيز" description="ستظهر أدوات إدارة المتجر بعد تفعيل ميزاته." icon="storefront-outline" />;
}
