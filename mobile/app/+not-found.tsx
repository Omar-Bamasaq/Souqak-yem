import { useRouter } from 'expo-router';
import { AppButton } from '../src/components/AppButton';
import { AppScreen } from '../src/components/AppScreen';
import { ErrorState } from '../src/components/ScreenStates';

export default function NotFound() {
  const router = useRouter();
  return (
    <AppScreen standalone>
      <ErrorState title="الصفحة غير متاحة" description="تعذّر العثور على هذا المسار في التطبيق." />
      <AppButton label="عودة إلى الرئيسية" onPress={() => router.replace('/')} />
    </AppScreen>
  );
}
