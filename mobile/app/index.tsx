import { Image, ScrollView, StatusBar, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const colors = {
  light: {
    background: '#f7f8fb',
    surface: '#ffffff',
    border: '#dbe4f0',
    title: '#0526a3',
    text: '#3c4b60',
  },
  dark: {
    background: '#101724',
    surface: '#192436',
    border: '#34445d',
    title: '#a8d6ff',
    text: '#c4d1e3',
  },
};

export default function FoundationScreen() {
  const dark = useColorScheme() === 'dark';
  const palette = dark ? colors.dark : colors.light;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Image source={require('../assets/souqak.png')} style={styles.logo} resizeMode="contain" />
          <Text accessibilityRole="header" style={[styles.title, { color: palette.title }]}>
            سوقك
          </Text>
          <Text style={[styles.description, { color: palette.text }]}>
            شاشة التحقق من تشغيل تطبيق سوقك على أندرويد.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    alignItems: 'stretch',
    padding: 24,
    gap: 16,
    borderWidth: 1,
    borderRadius: 18,
  },
  logo: { width: 72, height: 72, alignSelf: 'flex-start' },
  title: { fontSize: 34, fontWeight: '800', textAlign: 'auto' },
  description: { fontSize: 16, textAlign: 'auto' },
});
