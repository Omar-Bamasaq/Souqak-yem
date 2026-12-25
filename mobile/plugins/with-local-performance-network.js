const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

module.exports = (config) => withAndroidManifest(config, async (mod) => {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
  application.$['android:allowBackup'] = 'false';
  application.$['android:networkSecurityConfig'] = '@xml/local_performance_network';
  const xmlDir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
  await fs.mkdir(xmlDir, { recursive: true });
  await fs.writeFile(path.join(xmlDir, 'local_performance_network.xml'), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false"><trust-anchors /></base-config>
  <domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config>
</network-security-config>
`);
  return mod;
});
