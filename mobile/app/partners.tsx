import { useRouter } from 'expo-router';
import { Image } from 'react-native';
import { AppButton } from '../src/components/AppButton';
import { AppCard } from '../src/components/AppCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppSubpageHeading } from '../src/components/AppSubpageHeading';
import { AppText } from '../src/components/AppText';

const partners = [
  { name: 'أمانة', logo: require('../assets/amana-logo.png'), description: 'خدمة الوساطة المرتبطة بالشراء الآمن، مع متابعة الطلب والنزاع من خلال سوقك.', action: 'تعرّف على الشراء الآمن', to: '/refund-escrow' },
  { name: 'تمام باي Tmam Pay', logo: require('../assets/tmam-full-logo.png'), description: 'شريك مستقل لخدمات الدفع الإلكتروني. الدفع عبره غير مفعّل في مسارات طلبات الخدمات الحالية.', action: 'خدمات الدفع في سوقك', to: '/market/digital-services' },
] as const;

export default function PartnersScreen() {
  const router = useRouter();
  return (
    <AppScreen standalone header={<AppSubpageHeading title="شركاؤنا" />}>
      <AppText>نتعاون مع خدمات مستقلة في مجالات محددة، مع وضوح دور كل شريك عن دور سوقك.</AppText>
      {partners.map((partner) => (
        <AppCard key={partner.name}>
          <Image source={partner.logo} accessible accessibilityLabel={`شعار ${partner.name}`} resizeMode="contain" style={{ width: 140, height: 56 }} />
          <AppText variant="subtitle" accessibilityRole="header">{partner.name}</AppText>
          <AppText>{partner.description}</AppText>
          <AppButton label={partner.action} tone="secondary" onPress={() => router.push(partner.to)} />
        </AppCard>
      ))}
    </AppScreen>
  );
}
