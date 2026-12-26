import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthProvider';
import { AppScreen } from '../../src/components/AppScreen';
import { LoadingState } from '../../src/components/ScreenStates';
import { AccountLifecycle } from '../../src/features/account/AccountLifecycle';

export default function ReferralEntry() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { state } = useAuth();
  const router = useRouter();

  if (state.kind === 'checking') return <AppScreen><LoadingState label="جارٍ التحقق من الجلسة" /></AppScreen>;
  if (state.kind === 'authenticated') return <Redirect href="/market/referrals" />;
  if (state.kind === 'unavailable' || typeof code !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{10}$/.test(code)) {
    return <Redirect href="/account" />;
  }

  return <AccountLifecycle key={code} page="register" login={{ mode: 'identifier', identifier: '' }}
    initialReferralCode={code} close={() => router.replace('/account')} />;
}
