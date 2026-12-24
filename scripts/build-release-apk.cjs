const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Gradle can reuse a Metro bundle built with a developer's local .env. Force
// only the release JS/package tasks and supply the production public origins.
// React Native adds this property to defaultConfig ABI filters. Build-type
// filters are additive, so pin the release command itself to the shipped ABIs.
const tasks = [':app:createBundleReleaseJsAndAssets', '--rerun', ':app:packageRelease', '--rerun', ':app:assembleRelease', '-PreactNativeArchitectures=armeabi-v7a,arm64-v8a', '--console=plain'];
const windows = process.platform === 'win32';
const fs = require('node:fs');
const packageName = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../app.json'), 'utf8')).expo.android.package;
// `npm run build:play` prebuilds android/ for Google Play and then back. Refuse a
// Google Play project here: the direct APK needs its updater and permissions.
if (!fs.existsSync(path.resolve(__dirname, '../android/app/src/main/java', ...packageName.split('.'), 'BinzoApkUpdaterModule.kt'))) {
  console.error('android/ is not the direct APK project (no APK updater). Run "npx expo prebuild --platform android --clean --no-install" first.');
  process.exit(1);
}
const env = { ...process.env, NODE_ENV: 'production', EXPO_PUBLIC_API_URL: 'https://api.binzolive.com/api/v1', EXPO_PUBLIC_SOCKET_URL: 'https://api.binzolive.com' };
delete env.EXPO_PUBLIC_DISTRIBUTION; // The direct APK, never the Google Play build.
delete env.CI; // In CI, Expo skips the release bundler's cache reset.
const result = spawnSync(windows ? 'cmd.exe' : './gradlew', windows ? ['/d', '/s', '/c', `.\\gradlew.bat ${tasks.join(' ')}`] : tasks, {
  cwd: path.resolve(__dirname, '../android'),
  env,
  stdio: 'inherit', windowsHide: true,
});
if (result.error) { console.error(result.error.message); process.exitCode = 1; }
else process.exitCode = result.status ?? 1;
