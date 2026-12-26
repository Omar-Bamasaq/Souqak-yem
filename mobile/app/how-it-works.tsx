import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { api } from '../src/api/api';
import { AppButton } from '../src/components/AppButton';
import { AppCard } from '../src/components/AppCard';
import { AppScreen } from '../src/components/AppScreen';
import { AppText } from '../src/components/AppText';
import content from '../src/features/account/guide-content.json';

const labels = { buyer: 'أنا مشترٍ', seller: 'أنا بائع', reseller: 'أنا مسوق' };
const audiences = ['buyer', 'seller', 'reseller'] as const;

export default function HowItWorks() {
  const router = useRouter();
  const [active, setActive] = useState<keyof typeof content>('buyer');
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    api.brokerageEnabled(request.signal).then((available) => {
      if (!request.signal.aborted) setEnabled(available);
    }).catch(() => {});
    return () => request.abort();
  }, []);
  const guide = content[enabled ? active : active === 'reseller' ? 'buyer' : active];

  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">كيف يعمل سوقك؟</AppText>
      {audiences.filter((audience) => audience !== 'reseller' || enabled).map((audience) => (
        <AppButton key={audience} label={labels[audience]} tone={active === audience ? 'primary' : 'secondary'} onPress={() => setActive(audience)} />
      ))}
      <AppText variant="subtitle" accessibilityRole="header">{guide.title}</AppText>
      {guide.steps.map(({ title, desc }) => <AppCard key={title}><AppText variant="subtitle">{title}</AppText><AppText>{desc}</AppText></AppCard>)}
      {guide.faq.map(({ q, a }) => <AppCard key={q}><AppText variant="subtitle">{q}</AppText><AppText>{a}</AppText></AppCard>)}
      {enabled && active === 'reseller' && <AppButton label="الوساطة" tone="secondary" onPress={() => router.push('/market/brokerage')} />}
      <AppButton label="دليل الشراء الآمن والاسترداد" tone="secondary" onPress={() => router.push('/refund-escrow')} />
      <AppButton label="شركاؤنا" tone="secondary" onPress={() => router.push('/partners')} />
      <AppButton label="حسابي" tone="secondary" onPress={() => router.push('/account')} />
      <AppButton label="تصفح الإعلانات" onPress={() => router.push('/search')} />
    </AppScreen>
  );
}
