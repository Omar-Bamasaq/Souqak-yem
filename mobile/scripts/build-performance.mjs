import { spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, readdir, symlink, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const qualification = process.argv.includes('--qualification');
const label = process.argv[2] ?? 'local';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Provide a lowercase build label, such as before or after.');
const stageRoot = path.join(mobile, qualification ? '.qual-build' : '.perf-build');
const stage = process.argv.includes('--isolated-stage') ? path.join(stageRoot, label) : stageRoot;
await mkdir(stage, { recursive: true });
const content = ['app', 'src', 'assets'];
const config = ['plugins', 'package.json', 'package-lock.json', 'app.json', 'app.config.js', 'tsconfig.json'];
if (process.argv.includes('--reuse-sources')) {
  await Promise.all(content.map((entry) => stat(path.join(stage, entry))));
} else {
  config.push(...content);
}
for (const entry of config) {
  await cp(path.join(mobile, entry), path.join(stage, entry), { recursive: true, force: true });
}
await cp(path.join(mobile, 'modules'), path.join(stage, 'modules'), {
  recursive: true, force: true, filter: (entry) => !['.gradle', 'build', '.cxx'].includes(path.basename(entry)),
});
const packagePath = path.join(stage, 'package.json');
const project = JSON.parse(await readFile(packagePath, 'utf8'));
project.main = './isolated-entry.js';
await writeFile(path.join(stage, 'isolated-entry.js'), `
import '@expo/metro-runtime';
import { createElement } from 'react';
import { ExpoRoot } from 'expo-router';
import { renderRootComponent } from 'expo-router/build/renderRootComponent';

const routes = require.context('./app', true, /\\.[jt]sx?$/);
renderRootComponent(() => createElement(ExpoRoot, { context: routes }));
`);
delete project.dependencies['expo-dev-client'];
const expo = project.expo ??= {};
const autolinking = expo.autolinking ??= {};
const androidLinking = autolinking.android ??= {};
androidLinking.exclude = [...new Set([...(androidLinking.exclude ?? []),
  'expo-dev-client', 'expo-dev-launcher', 'expo-dev-menu'])];
await writeFile(packagePath, JSON.stringify(project, null, 2) + '\n');
const dependencies = path.join(stage, 'node_modules');
try {
  await stat(dependencies);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  await symlink(path.join(mobile, 'node_modules'), dependencies, process.platform === 'win32' ? 'junction' : 'dir');
}

const env = { ...process.env, EXPO_PUBLIC_SOUQAK_BUILD: qualification ? 'local-qualification' : 'local-performance',
  EXPO_PUBLIC_API_ORIGIN: 'http://127.0.0.1:5000', EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', CI: '1' };
const run = (command, args, cwd) => {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};
const android = path.join(stage, 'android');
const manifestPath = path.join(android, 'app/src/main/AndroidManifest.xml');
const nativeInputs = ['app.json', 'app.config.js', 'package-lock.json', 'assets/souqak.png',
  ...(await readdir(path.join(mobile, 'plugins'))).map((file) => path.join('plugins', file))];
const nativeInputTimes = await Promise.all(nativeInputs.map(async (file) => (await stat(path.join(mobile, file))).mtimeMs));
const generatedAt = await stat(manifestPath).then((file) => file.mtimeMs, () => 0);
if (generatedAt <= Math.max(...nativeInputTimes)) {
  const expoArgs = [path.join(dependencies, 'expo/bin/cli'), 'prebuild', '--no-install', '--platform', 'android'];
  if (process.platform === 'win32') expoArgs.unshift('--require', path.join(mobile, 'scripts/expo-windows-prebuild.cjs'));
  run(process.execPath, expoArgs, stage);
}
const gradleConfig = await readFile(path.join(android, 'app/build.gradle'), 'utf8');
const manifest = await readFile(manifestPath, 'utf8');
const expectedPackage = qualification ? 'com.souqak.yem.qual' : 'com.souqak.yem.perf';
if (!gradleConfig.includes(`applicationId '${expectedPackage}'`) || !manifest.includes('@xml/local_performance_network')) {
  throw new Error('Expo did not generate the isolated Android application.');
}
const gradle = [':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--max-workers=3', '-Pkotlin.compiler.execution.strategy=in-process'];
if (!process.argv.includes('--download')) gradle.push('--offline');
if (process.platform === 'win32') run('cmd.exe', ['/d', '/c', 'gradlew.bat', ...gradle], android);
else run('./gradlew', gradle, android);
const sourceMap = JSON.parse(await readFile(path.join(android, 'app/build/intermediates/sourcemaps/react/release/index.android.bundle.packager.map'), 'utf8'));
function routeSources(map) {
  return [...(map.sources ?? []), ...(map.sections ?? []).flatMap(({ map: nested }) => routeSources(nested))];
}
const sources = routeSources(sourceMap).map((source) => source.replaceAll('\\', '/'));
if (!sources.some((source) => /^(?:\.\/|\/)?app\/_layout\.[jt]sx?$/.test(source) || source.endsWith(`/${path.basename(stage)}/app/_layout.tsx`)) ||
    sources.some((source) => source.includes(qualification ? '/.perf-build/' : '/.qual-build/'))) {
  throw new Error('Metro bundled routes from outside the selected build.');
}
const apk = path.join(stage, label + '.apk');
await copyFile(path.join(android, 'app/build/outputs/apk/release/app-release.apk'), apk);
console.log(apk);
