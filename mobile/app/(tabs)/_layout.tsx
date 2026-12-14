import { Tabs } from 'expo-router';
import { TabBar } from '../../src/navigation/TabBar';

export default function MainTabs() {
  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="add" />
      <Tabs.Screen name="messages" />
      <Tabs.Screen name="store" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
