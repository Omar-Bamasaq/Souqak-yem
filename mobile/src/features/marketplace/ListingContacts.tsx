import { Alert, Linking } from 'react-native';
import { api } from '../../api/api';
import type { decodeAdDetail } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';

export function ListingContacts({ ad }: { ad: ReturnType<typeof decodeAdDetail> }) {
  const { state, session } = useAuth();
  const { phones, whatsapp, whatsappOrdering, email } = ad.contact;
  if (ad.adType === 'order' || (state.kind === 'authenticated' && state.user.id === ad.sellerId)) return null;

  function open(url: string, type?: 'phone' | 'whatsapp') {
    void Linking.openURL(url).then(() => {
      if (!type) return;
      if (state.kind === 'authenticated') void session.mutate((token, signal) => api.trackAdContact(ad.id, type, token, signal)).catch(() => {});
      if (state.kind === 'guest') void api.trackAdContact(ad.id, type).catch(() => {});
    }).catch(() => Alert.alert('تعذّر فتح وسيلة التواصل'));
  }

  return <>
    {whatsappOrdering &&
      whatsapp.map((phone, index) => {
        const message = [
          'السلام عليكم، أريد طلب:',
          'المتجر: ' + ad.sellerName,
          'المنتج: ' + ad.title,
          'الكمية: 1',
          'السعر: ' + (ad.price ?? 0).toLocaleString('ar-EG') + ' ' + (ad.currency ?? 'ر.ي'),
          'رابط المنتج: https://souqak-yem.com/ad/' + encodeURIComponent(ad.id),
        ].join('\n');
        return <AppButton key={'order' + phone} label={whatsapp.length > 1 ? `اطلب عبر واتساب ${index + 1}` : 'اطلب عبر واتساب'}
          icon="logo-whatsapp" tone="secondary" onPress={() => open('https://wa.me/' + phone + '?text=' + encodeURIComponent(message), 'whatsapp')} />;
      })}
    {phones.map((phone, index) => <AppButton key={phone} label={phones.length > 1 ? `اتصال ${index + 1}` : 'اتصال'}
      icon="call-outline" tone="secondary" onPress={() => open('tel:' + phone, 'phone')} />)}
    {whatsapp.map((phone, index) => <AppButton key={phone} label={whatsapp.length > 1 ? `واتساب ${index + 1}` : 'واتساب'}
      icon="logo-whatsapp" tone="secondary" onPress={() => open('https://wa.me/' + phone, 'whatsapp')} />)}
    {!!email && <AppButton label={ad.sellerStore === 'أسرة منتجة' ? 'مراسلة الأسرة' : 'مراسلة المتجر'}
      icon="mail-outline" tone="secondary" onPress={() => open('mailto:' + email)} />}
  </>;
}
