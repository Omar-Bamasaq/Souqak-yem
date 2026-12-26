module.exports = ({ config }) => {
  const local = process.env.EXPO_PUBLIC_SOUQAK_BUILD;
  if (local !== 'local-performance' && local !== 'local-qualification') {
    const host = process.env.SOUQAK_APP_LINK_HOST;
    const packageName = process.env.SOUQAK_APP_LINK_PACKAGE;
    if (!host && !packageName) return config;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host ?? '') ||
        !/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(packageName ?? '')) {
      throw new Error('Configure SOUQAK_APP_LINK_HOST and SOUQAK_APP_LINK_PACKAGE together.');
    }
    return { ...config, android: {
      ...config.android,
      package: packageName,
      intentFilters: [...(config.android?.intentFilters ?? []), {
        action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
        data: [{ scheme: 'https', host, pathPrefix: '/r/' }],
      }],
    } };
  }
  return {
    ...config,
    name: local === 'local-qualification' ? 'سوقك · اختبار محلي' : 'سوقك · قياس الأداء',
    scheme: local === 'local-qualification' ? 'souqak-local-test' : 'souqak-local-perf',
    jsEngine: 'hermes',
    android: { ...config.android, package: local === 'local-qualification' ? 'com.souqak.yem.qual' : 'com.souqak.yem.perf' },
    updates: { ...config.updates, enabled: false },
    plugins: [
      ...config.plugins.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== 'expo-dev-client')
        .map((plugin) => plugin === './plugins/with-android-object-path-limit'
          ? [plugin, { applicationObjectPathMax: 245, localPerformance: true }] : plugin),
      './plugins/with-local-performance-network',
    ],
  };
};
