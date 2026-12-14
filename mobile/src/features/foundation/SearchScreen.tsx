import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';

export function SearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  function submit() {
    if (!query.trim()) return;
    Keyboard.dismiss();
    router.push({ pathname: '/market/results', params: { search: query.trim() } });
  }
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">البحث في السوق</AppText>
      <AppInput label="عبارة البحث" placeholder="ابحث عن إعلان" icon="search-outline"
        value={query} onChangeText={setQuery} returnKeyType="search" maxLength={50}
        onSubmitEditing={submit} autoCapitalize="none" />
      <AppButton label="بحث" onPress={submit} disabled={!query.trim()} />
    </AppScreen>
  );
}