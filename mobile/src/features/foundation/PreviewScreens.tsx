import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState } from '../../components/ScreenStates';
import type { IconName } from '../../components/AppIcon';
import { canShowStore } from '../../navigation/model';
import { useViewer } from '../../navigation/viewer';
import { useAuth } from '../../auth/AuthProvider';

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

export function StoreScreen() {
  const viewer = useViewer();
  const { stores } = useAuth();
  if (!canShowStore(viewer)) {
    return (
      <AppScreen>
        <ErrorState title="صفحة المتجر غير متاحة" description="تظهر هذه الصفحة عند تأكيد أهلية المتجر." />
      </AppScreen>
    );
  }
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">متجري</AppText>
      {stores.map((store) => <AppText key={store}>{store === 'store' ? 'متجر' : 'أسرة منتجة'}</AppText>)}
      <EmptyState title="إدارة المتجر قيد التجهيز" description="ستظهر أدوات إدارة النشاط بعد تفعيلها." icon="storefront-outline" />
    </AppScreen>
  );
}
