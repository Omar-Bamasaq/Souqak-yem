import { Alert, Linking } from 'react-native';
import { api } from '../../api/api';
import type { decodeAdDetail } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';

export function ListingContacts({ ad }: { ad: ReturnType<typeof decodeAdDetail> }) {
  const { state, session } = useAuth();
  const { phones, whatsapp, email } = ad.contact;
  if (ad.adType === 'order' || (state.kind === 'authenticated' && state.user.id === ad.sellerId)) return null;

  function open(url: string, type?: 'phone' | 'whatsapp') {
    if (type && state.kind === 'authenticated') {
      void session.mutate((token, signal) => api.trackAdContact(ad.id, type, token, signal)).catch(() => {});
    }
    void Linking.openURL(url).catch(() => Alert.alert('تعذّر فتح وسيلة التواصل'));
  }

  return <>
    {phones.map((phone, index) => <AppButton key={phone} label={phones.length > 1 ? `اتصال ${index + 1}` : 'اتصال'}
      icon="call-outline" tone="secondary" onPress={() => open('tel:' + phone, 'phone')} />)}
    {whatsapp.map((phone, index) => <AppButton key={phone} label={whatsapp.length > 1 ? `واتساب ${index + 1}` : 'واتساب'}
      icon="logo-whatsapp" tone="secondary" onPress={() => open('https://wa.me/' + phone, 'whatsapp')} />)}
    {!!email && <AppButton label={ad.sellerStore === 'أسرة منتجة' ? 'مراسلة الأسرة' : 'مراسلة المتجر'}
      icon="mail-outline" tone="secondary" onPress={() => open('mailto:' + email)} />}
  </>;
}
