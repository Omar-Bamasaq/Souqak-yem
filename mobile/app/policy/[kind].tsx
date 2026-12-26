import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppScreen } from '../../src/components/AppScreen';
import { AppText } from '../../src/components/AppText';
import policies from '../../src/features/account/legal-content.json';

export default function PolicyScreen() {
  const { kind } = useLocalSearchParams();
  const router = useRouter();
  if (kind !== 'terms' && kind !== 'privacy') return <Redirect href="/account" />;

  return (
    <AppScreen>
      <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
      <AppText variant="title" accessibilityRole="header">{kind === 'terms' ? 'الشروط والأحكام لمنصة سوقك' : 'سياسة الخصوصية لمنصة سوقك'}</AppText>
      {policies[kind].map((section) => (
        <AppCard key={section.title}>
          <AppText variant="subtitle" accessibilityRole="header">{section.title}</AppText>
          {section.paragraphs.map(({ text }) => <AppText key={text}>{text}</AppText>)}
        </AppCard>
      ))}
      <AppButton label={kind === 'terms' ? 'اقرأ سياسة الخصوصية' : 'اقرأ الشروط والأحكام'} tone="secondary"
        onPress={() => router.replace(kind === 'terms' ? '/policy/privacy' : '/policy/terms')} />
      <AppButton label="طريقة استخدام سوقك" tone="secondary" onPress={() => router.push('/how-it-works')} />
    </AppScreen>
  );
}
