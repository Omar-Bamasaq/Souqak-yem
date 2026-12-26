const packageName = process.env.SOUQAK_APP_LINK_PACKAGE ?? '';
const fingerprint = (process.env.SOUQAK_APP_LINK_SHA256 ?? '').trim().toUpperCase();
if (!/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(packageName) || !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) {
  throw new Error('Set SOUQAK_APP_LINK_PACKAGE and SOUQAK_APP_LINK_SHA256 to the APK package and signing certificate fingerprint.');
}

process.stdout.write(JSON.stringify([{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: packageName, sha256_cert_fingerprints: [fingerprint] },
}], null, 2) + '\n');
