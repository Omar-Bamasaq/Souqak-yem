module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_SOUQAK_BUILD !== 'local-performance') return config;
  return {
    ...config,
    name: 'سوقك · قياس الأداء',
    scheme: 'souqak-local-perf',
    jsEngine: 'hermes',
    android: { ...config.android, package: 'com.souqak.yem.perf' },
    updates: { ...config.updates, enabled: false },
    plugins: [
      ...config.plugins.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== 'expo-dev-client')
        .map((plugin) => plugin === './plugins/with-android-object-path-limit'
          ? [plugin, { applicationObjectPathMax: 245, localPerformance: true }] : plugin),
      './plugins/with-local-performance-network',
    ],
  };
};
