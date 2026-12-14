import { useState } from 'react';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { EmptyState } from '../../components/ScreenStates';

export function SearchScreen() {
  const [query, setQuery] = useState('');
  return (
    <AppScreen>
      <AppText variant="title" accessibilityRole="header">البحث</AppText>
      <AppInput
        label="عبارة البحث"
        placeholder="اكتب ما تبحث عنه"
        icon="search-outline"
        value={query}
        onChangeText={setQuery}
        returnKeyType="done"
        autoCapitalize="none"
      />
      <EmptyState title="البحث قيد التجهيز" description="ستظهر نتائج الإعلانات هنا عند ربط التطبيق بالخادم." icon="search-outline" />
    </AppScreen>
  );
}
